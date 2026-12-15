// Checks the public site and that downloads are answering. A failure throws so the job retries and, if it persists, is logged as an error.
export async function uptimeMonitor({ env, f, log }) {
  const base = env.SITE_URL || 'https://peaceful-creations.netlify.app';
  const checks = [
    ['home', `${base}/`, r => r.status === 200],
    ['patterns', `${base}/patterns.html`, r => r.status === 200],
    // With no order id this must answer 400 (or 503 if secrets are not set yet); a 404/5xx means the function is not deployed.
    ['download-function', `${base}/api/download`, r => [400, 503].includes(r.status)],
  ];
  const results = [];
  for (const [name, url, ok] of checks) {
    try { const r = await f(url, { redirect: 'manual' }); results.push({ name, status: r.status, ok: ok(r) }); }
    catch (e) { results.push({ name, ok: false, error: String(e.message) }); }
  }
  const bad = results.filter(r => !r.ok);
  await log(bad.length ? 'error' : 'info', bad.length ? 'uptime check failed' : 'uptime ok', { results });
  if (bad.length) throw new Error('failed: ' + bad.map(b => b.name).join(', '));
  return { results };
}
