import test from 'node:test';
import assert from 'node:assert/strict';
import { tick, ensureScheduled, killSwitch } from '../agents/orchestrator.mjs';
import { agents } from '../agents/registry.mjs';
import { capCheck } from '../agents/lib/model.mjs';

// In-memory stand-in for the db client, understanding just the filters the orchestrator uses.
function memDb({ kill = false, jobs = [] } = {}) {
  const t = { jobs: jobs.map((j, i) => ({ id: 'j' + i, attempts: 0, max_attempts: 3, created_at: '2026-01-01', ...j })), agent_logs: [], expenses: [], settings: [{ key: 'kill_switch', value: { enabled: kill } }, { key: 'business', value: { timezone: 'America/Chicago' } }] };
  const parse = q => Object.fromEntries(q.split('&').filter(Boolean).map(p => { const i = p.indexOf('='); return [p.slice(0, i), p.slice(i + 1)]; }));
  const match = (row, q) => Object.entries(parse(q)).every(([k, v]) => {
    if (['select', 'order', 'limit'].includes(k)) return true;
    if (v.startsWith('eq.')) return String(row[k]) === v.slice(3);
    if (v.startsWith('in.(')) return v.slice(4, -1).split(',').includes(row[k]);
    if (v.startsWith('lte.')) return row[k] <= v.slice(4);
    if (v.startsWith('gte.')) return row[k] >= v.slice(4);
    return true;
  });
  return {
    t,
    select: async (table, q = '') => { let r = t[table].filter(x => match(x, q)); if (q.includes('order=scheduled_for.asc')) r.sort((a, b) => a.scheduled_for < b.scheduled_for ? -1 : 1); if (q.includes('order=created_at.desc')) r = r.slice().reverse(); const l = /limit=(\d+)/.exec(q); return l ? r.slice(0, +l[1]) : r; },
    insert: async (table, row) => { const r = { id: 'n' + Math.random(), attempts: 0, max_attempts: 3, status: 'queued', created_at: new Date().toISOString(), ...row }; t[table].push(r); return [r]; },
    update: async (table, q, patch) => { const r = t[table].filter(x => match(x, q)); r.forEach(x => Object.assign(x, patch)); return r; },
    rpc: async () => ({ orders_today: 0 }),
  };
}
const NOW = new Date('2026-12-16T12:00:00Z');
const job = (agent, extra = {}) => ({ agent, kind: 'scheduled', status: 'queued', scheduled_for: '2026-12-16T11:00:00.000Z', ...extra });

test('scheduler creates one job per enabled scheduled agent, and only once', async () => {
  const db = memDb();
  const made = await ensureScheduled(db, NOW);
  assert.deepEqual(made.sort(), ['finance-snapshot', 'uptime-monitor']);
  assert.deepEqual(await ensureScheduled(db, NOW), []);
});
test('a due job runs and succeeds', async () => {
  const db = memDb({ jobs: [job('finance-snapshot')] });
  const r = await tick({ db, now: NOW });
  assert.deepEqual(r.ran[0], ['finance-snapshot', 'ok']);
  assert.equal(db.t.jobs.find(j => j.agent === 'finance-snapshot' && j.status === 'succeeded').attempts, 1);
});
test('kill switch stops money agents but monitoring still runs', async () => {
  const db = memDb({ kill: true, jobs: [job('finance-snapshot'), job('uptime-monitor')] });
  const f = async () => new Response('', { status: 200 });
  const r = await tick({ db, now: NOW, f, env: { SITE_URL: 'https://x.test' } });
  assert.ok(r.killSwitch);
  assert.ok(r.skipped.some(s => s[0] === 'finance-snapshot' && s[1] === 'kill switch'));
  assert.ok(!r.ran.some(x => x[0] === 'finance-snapshot'));
  assert.ok(r.ran.some(x => x[0] === 'uptime-monitor'));
});
test('failure retries with backoff, then dies after max attempts and logs an error', async () => {
  const db = memDb({ jobs: [job('uptime-monitor', { attempts: 2 })] });
  const f = async () => new Response('', { status: 500 });
  const r = await tick({ db, now: NOW, f, env: { SITE_URL: 'https://x.test' } });
  assert.deepEqual(r.ran[0], ['uptime-monitor', 'dead']);
  assert.ok(db.t.agent_logs.some(l => l.level === 'error' && l.message === 'job failed permanently'));
  const db2 = memDb({ jobs: [job('uptime-monitor')] });
  await tick({ db: db2, now: NOW, f, env: { SITE_URL: 'https://x.test' } });
  const j = db2.t.jobs.find(x => x.agent === 'uptime-monitor' && x.attempts === 1);
  assert.equal(j.status, 'queued'); assert.ok(j.scheduled_for > NOW.toISOString());
});
test('disabled agents are marked dead, never run', async () => {
  const db = memDb({ jobs: [job('publishing')] });
  const r = await tick({ db, now: NOW });
  assert.deepEqual(r.skipped[0], ['publishing', 'disabled']);
  assert.equal(db.t.jobs.find(j => j.agent === 'publishing').status, 'dead');
});
test('a job already claimed elsewhere is not run twice', async () => {
  const db = memDb({ jobs: [job('finance-snapshot')] });
  const real = db.update; let first = true;
  db.update = async (t, q, p) => (q.includes('status=eq.queued') && first ? (first = false, []) : real(t, q, p));
  const r = await tick({ db, now: NOW });
  assert.ok(!r.ran.some(x => x[0] === 'finance-snapshot'));
});
test('AI spend cap blocks at the limit', async () => {
  const db = memDb();
  db.t.expenses.push({ category: 'ai_models', occurred_on: '2026-12-10', amount_cents: 4900 });
  assert.equal((await capCheck(db, 50, NOW)).ok, true);
  db.t.expenses.push({ category: 'ai_models', occurred_on: '2026-12-11', amount_cents: 200 });
  assert.equal((await capCheck(db, 50, NOW)).ok, false);
});
test('only monitor-class agents survive the kill switch', () => {
  const survivors = Object.values(agents).filter(a => a.enabled && a.class === 'monitor').map(a => a.name);
  assert.deepEqual(survivors, ['uptime-monitor']);
});

import { backup } from '../agents/backup.mjs';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
test('backup writes every table and refuses an empty products table', async () => {
  const dir = mkdtempSync(tmpdir() + '/bk-');
  const db = { select: async (t) => (t === 'settings' || t === 'products') ? [{ a: 1 }] : [] };
  const counts = await backup(db, dir, '2026-12-16');
  assert.equal(counts.products, 1); assert.equal(JSON.parse(readFileSync(`${dir}/2026-12-16-manifest.json`, 'utf8')).counts.orders, 0);
  await assert.rejects(() => backup({ select: async () => [] }, dir, 'x'), /empty/);
  rmSync(dir, { recursive: true, force: true });
});
