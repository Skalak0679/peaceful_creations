export async function financeSnapshot({ db, log }) {
  const biz = (await db.select('settings', 'key=eq.business&select=value'))[0]?.value;
  const s = await db.rpc('dashboard_summary', { tz: biz?.timezone || 'America/Chicago' });
  await log('info', 'daily finance snapshot', s);
  return s;
}
