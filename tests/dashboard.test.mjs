import test from 'node:test';
import assert from 'node:assert/strict';
import { handle, roleFor } from '../netlify/functions/dashboard.mjs';

const env = { SUPABASE_URL: 'https://sb.example', SUPABASE_SERVICE_ROLE_KEY: 'srv', DASHBOARD_PASSPHRASE: 'mom-pass', ADMIN_PASSPHRASE: 'admin-pass' };
const calls = [];
const f = async (u, init = {}) => { u = String(u); calls.push([u, init.method || 'GET', init.body]);
  if (u.includes('/settings?key=eq.business')) return Response.json([{ value: { timezone: 'America/Chicago' } }]);
  if (u.includes('/rpc/dashboard_summary')) return Response.json({ orders_today: 2 });
  if (u.includes('/settings?key=eq.kill_switch') && (init.method || 'GET') === 'GET') return Response.json([{ value: { enabled: false } }]);
  if ((init.method || 'GET') === 'GET') return Response.json([]);
  return new Response('', { status: 201 }); };
const req = (pass, method = 'GET', body) => new Request('https://x/api/dashboard', { method, headers: pass ? { 'x-passphrase': pass } : {}, body: body && JSON.stringify(body) });

test('roles', () => { assert.equal(roleFor('mom-pass', env), 'viewer'); assert.equal(roleFor('admin-pass', env), 'admin'); assert.equal(roleFor('nope', env), null); assert.equal(roleFor('', env), null); assert.equal(roleFor(undefined, { ...env, DASHBOARD_PASSPHRASE: undefined }), null); });
test('no passphrase or wrong passphrase gets 401 and no data', async () => { calls.length = 0; assert.equal((await handle(req(null), env, f)).status, 401); assert.equal((await handle(req('bad'), env, f)).status, 401); assert.equal(calls.length, 0); });
test('viewer sees summary', async () => { const r = await handle(req('mom-pass'), env, f); assert.equal(r.status, 200); const j = await r.json(); assert.equal(j.role, 'viewer'); assert.equal(j.summary.orders_today, 2); });
test('viewer can share an idea but cannot flip the kill switch', async () => {
  assert.equal((await handle(req('mom-pass', 'POST', { action: 'idea', body: 'A lighthouse quilt' }), env, f)).status, 200);
  assert.equal((await handle(req('mom-pass', 'POST', { action: 'idea', body: 'x' }), env, f)).status, 400);
  assert.equal((await handle(req('mom-pass', 'POST', { action: 'kill', enabled: true }), env, f)).status, 403);
});
test('admin can flip the kill switch and it is logged', async () => { calls.length = 0; const r = await handle(req('admin-pass', 'POST', { action: 'kill', enabled: true }), env, f); assert.equal(r.status, 200); assert.ok(calls.some(c => c[0].includes('/agent_logs') && /kill switch ON/.test(c[2]))); });
test('not configured -> 503', async () => { assert.equal((await handle(req('x'), {}, f)).status, 503); });
