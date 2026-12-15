// Deterministic orchestrator. No AI here: scheduling, status changes, retries, limits and the kill switch must be predictable.
import { makeDb } from './lib/db.mjs';
import { agents } from './registry.mjs';

const BACKOFF_MIN = [5, 30, 120]; // minutes between attempts

export async function killSwitch(db) {
  const rows = await db.select('settings', 'key=eq.kill_switch&select=value');
  return rows[0]?.value?.enabled === true;
}

// Make sure each enabled, scheduled agent has exactly one queued job.
export async function ensureScheduled(db, now = new Date()) {
  const open = await db.select('jobs', "status=in.(queued,running)&select=agent");
  const have = new Set(open.map(j => j.agent));
  const made = [];
  for (const a of Object.values(agents)) {
    if (!a.enabled || !a.everyMinutes || have.has(a.name)) continue;
    const last = await db.select('jobs', `agent=eq.${a.name}&order=created_at.desc&limit=1&select=scheduled_for`);
    const next = last[0] ? new Date(new Date(last[0].scheduled_for).getTime() + a.everyMinutes * 60000) : now;
    await db.insert('jobs', { agent: a.name, kind: 'scheduled', scheduled_for: (next > now ? next : now).toISOString(), max_attempts: 3 });
    made.push(a.name);
  }
  return made;
}

export async function tick({ db = makeDb(), env = process.env, f = fetch, now = new Date(), limit = 10 } = {}) {
  const report = { killSwitch: false, ran: [], skipped: [], scheduled: [] };
  report.killSwitch = await killSwitch(db);
  report.scheduled = await ensureScheduled(db, now);
  const due = await db.select('jobs', `status=eq.queued&scheduled_for=lte.${now.toISOString()}&order=scheduled_for.asc&limit=${limit}`);
  for (const job of due) {
    const agent = agents[job.agent];
    const log = (level, message, data) => db.insert('agent_logs', { job_id: job.id, agent: job.agent, level, message, data }).catch(() => {});
    if (!agent || !agent.enabled) { await db.update('jobs', `id=eq.${job.id}`, { status: 'dead', error: 'agent not enabled' }); report.skipped.push([job.agent, 'disabled']); continue; }
    // Kill switch stops everything except monitoring, so existing customers keep working and problems stay visible.
    if (report.killSwitch && agent.class !== 'monitor') { report.skipped.push([job.agent, 'kill switch']); continue; }
    // Claim: only succeeds if still queued, so two ticks can never run the same job.
    const claimed = await db.update('jobs', `id=eq.${job.id}&status=eq.queued`, { status: 'running', started_at: now.toISOString(), attempts: job.attempts + 1 });
    if (!claimed || !claimed.length) continue;
    let timer;
    try {
      const result = await Promise.race([
        agent.run({ db, env, f, job, now, log }),
        new Promise((_, rej) => { timer = setTimeout(() => rej(new Error('timeout')), agent.timeoutMs || 120000); }),
      ]).finally(() => clearTimeout(timer));
      await db.update('jobs', `id=eq.${job.id}`, { status: 'succeeded', result, finished_at: new Date().toISOString() });
      report.ran.push([job.agent, 'ok']);
    } catch (e) {
      const attempts = job.attempts + 1;
      const dead = attempts >= job.max_attempts;
      const retryAt = new Date(now.getTime() + (BACKOFF_MIN[Math.min(attempts - 1, 2)]) * 60000).toISOString();
      await db.update('jobs', `id=eq.${job.id}`, dead ? { status: 'dead', error: String(e.message), finished_at: new Date().toISOString() } : { status: 'queued', error: String(e.message), scheduled_for: retryAt });
      await log(dead ? 'error' : 'warn', dead ? 'job failed permanently' : 'job failed, will retry', { error: String(e.message), attempts });
      report.ran.push([job.agent, dead ? 'dead' : 'retry']);
    }
  }
  return report;
}

if (import.meta.url === `file://${process.argv[1].replace(/\\/g, '/')}` || process.argv[1]?.endsWith('orchestrator.mjs')) {
  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) { console.error('Missing SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY'); process.exit(2); }
  tick().then(r => { console.log(JSON.stringify(r)); }).catch(e => { console.error(e); process.exit(1); });
}
