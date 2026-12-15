// Dumps every business table to JSON files in ./backups (uploaded by the workflow as a private artifact).
// Fails loudly if any table cannot be read or comes back empty when it should not, so a silent bad backup never exists.
import { mkdirSync, writeFileSync } from 'node:fs';
import { makeDb } from './lib/db.mjs';
const TABLES = ['settings', 'collections', 'products', 'product_events', 'qa_reports', 'orders', 'download_tokens', 'expenses', 'ideas', 'jobs', 'agent_logs'];
const MUST_HAVE_ROWS = ['settings', 'products'];

export async function backup(db = makeDb(), dir = 'backups', stamp = new Date().toISOString().slice(0, 10)) {
  mkdirSync(dir, { recursive: true });
  const counts = {};
  for (const t of TABLES) {
    const rows = await db.select(t, 'select=*&limit=100000');
    if (!Array.isArray(rows)) throw new Error(`backup of ${t} returned no list`);
    if (MUST_HAVE_ROWS.includes(t) && rows.length === 0) throw new Error(`backup of ${t} is empty`);
    writeFileSync(`${dir}/${stamp}-${t}.json`, JSON.stringify(rows));
    counts[t] = rows.length;
  }
  writeFileSync(`${dir}/${stamp}-manifest.json`, JSON.stringify({ stamp, counts }, null, 2));
  return counts;
}
if (process.argv[1]?.endsWith('backup.mjs')) backup().then(c => console.log(JSON.stringify(c))).catch(e => { console.error(e.message); process.exit(1); });
