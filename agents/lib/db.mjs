// Tiny Supabase REST client. Uses the service-role key, which only ever lives in secrets.
export function makeDb(env = process.env, f = fetch) {
  const h = { apikey: env.SUPABASE_SERVICE_ROLE_KEY, authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`, 'content-type': 'application/json' };
  const call = async (path, init = {}) => {
    const r = await f(`${env.SUPABASE_URL}${path}`, { ...init, headers: { ...h, ...(init.headers || {}) } });
    if (!r.ok) throw new Error(`db ${init.method || 'GET'} ${path.split('?')[0]} -> ${r.status} ${(await r.text()).slice(0, 200)}`);
    const t = await r.text();
    return t ? JSON.parse(t) : null;
  };
  return {
    select: (table, query = '') => call(`/rest/v1/${table}?${query}`),
    insert: (table, rows) => call(`/rest/v1/${table}`, { method: 'POST', headers: { prefer: 'return=representation' }, body: JSON.stringify(rows) }),
    update: (table, query, patch) => call(`/rest/v1/${table}?${query}`, { method: 'PATCH', headers: { prefer: 'return=representation' }, body: JSON.stringify(patch) }),
    rpc: (fn, args = {}) => call(`/rest/v1/rpc/${fn}`, { method: 'POST', body: JSON.stringify(args) }),
  };
}
