// Dashboard API. Two passphrases (set as Netlify secrets, never in the repo):
//   DASHBOARD_PASSPHRASE  read-only view + "Share an Idea"  (for Mom)
//   ADMIN_PASSPHRASE      everything above + kill switch     (administrators)
// Both are compared in constant time. Responses are never cached.
import { createHash, timingSafeEqual } from 'node:crypto';
export const config = { path: '/api/dashboard' };

const h = s => createHash('sha256').update(String(s ?? '')).digest();
const same = (a, b) => !!b && timingSafeEqual(h(a), h(b));
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

export function roleFor(pass, env) {
  if (same(pass, env.ADMIN_PASSPHRASE)) return 'admin';
  if (same(pass, env.DASHBOARD_PASSPHRASE)) return 'viewer';
  return null;
}

export async function handle(req, env = process.env, f = fetch) {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY || (!env.DASHBOARD_PASSPHRASE && !env.ADMIN_PASSPHRASE)) return json(503, { error: 'The dashboard is not switched on yet.' });
  const role = roleFor(req.headers.get('x-passphrase'), env);
  if (!role) { await new Promise(r => setTimeout(r, 400)); return json(401, { error: 'That passphrase did not work.' }); }
  const db = (path, init = {}) => f(`${env.SUPABASE_URL}${path}`, { ...init, headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`, 'content-type': 'application/json', ...(init.headers || {}) } });

  if (req.method === 'POST') {
    let b; try { b = await req.json(); } catch { return json(400, { error: 'Bad request.' }); }
    if (b.action === 'idea') {
      const body = String(b.body || '').trim();
      if (body.length < 3 || body.length > 2000) return json(400, { error: 'Ideas need 3 to 2000 characters.' });
      const r = await db('/rest/v1/ideas', { method: 'POST', body: JSON.stringify({ body }) });
      return r.ok ? json(200, { ok: true }) : json(502, { error: 'Could not save the idea.' });
    }
    if (b.action === 'kill') {
      if (role !== 'admin') return json(403, { error: 'Administrators only.' });
      const value = { enabled: b.enabled === true, note: String(b.note || '').slice(0, 200) };
      const r = await db('/rest/v1/settings?key=eq.kill_switch', { method: 'PATCH', body: JSON.stringify({ value, updated_at: new Date().toISOString() }) });
      await db('/rest/v1/agent_logs', { method: 'POST', body: JSON.stringify({ agent: 'dashboard', level: 'warn', message: `kill switch ${value.enabled ? 'ON' : 'OFF'}`, data: value }) });
      return r.ok ? json(200, { ok: true, enabled: value.enabled }) : json(502, { error: 'Could not change the switch.' });
    }
    return json(400, { error: 'Unknown action.' });
  }

  const biz = await (await db('/rest/v1/settings?key=eq.business&select=value')).json();
  const [summary, products, jobs, errors, kill, ideas] = await Promise.all([
    db('/rest/v1/rpc/dashboard_summary', { method: 'POST', body: JSON.stringify({ tz: biz[0]?.value?.timezone || 'America/Chicago' }) }).then(r => r.json()),
    db('/rest/v1/products?select=number,title,status,price_cents,price_confirmed,sewn_tested&order=number.asc').then(r => r.json()),
    db('/rest/v1/jobs?select=agent,status,finished_at,error&order=created_at.desc&limit=8').then(r => r.json()),
    db('/rest/v1/agent_logs?level=eq.error&select=agent,message,created_at&order=created_at.desc&limit=5').then(r => r.json()),
    db('/rest/v1/settings?key=eq.kill_switch&select=value').then(r => r.json()),
    db('/rest/v1/ideas?select=body,status,created_at&order=created_at.desc&limit=5').then(r => r.json()),
  ]);
  return json(200, { role, summary, products, jobs, errors, kill: kill[0]?.value, ideas });
}
export default async (req) => handle(req);
