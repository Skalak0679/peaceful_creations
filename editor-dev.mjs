// Proofstack Site Editor, local test server. Nothing to install.
// Run:  node editor-dev.mjs   then open  http://localhost:4182/admin/
// Serves public/ like preview.mjs, plus the editor API. Drafts and photos go in .editor-local/ (not committed).
// "Publish" writes content/ and public/ in this folder and keeps a local history, instead of a GitHub commit.
// Local test password: local-test-only (or set ADMIN_PASSWORD). Never use it on a real site.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeHandler } from './editor-server/api.mjs';
import * as core from './public/admin/core.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUB = path.join(ROOT, 'public');
const LOCAL = path.join(ROOT, '.editor-local');
const PORT = Number(process.argv[2] || process.env.PORT) || 4182;
fs.mkdirSync(path.join(LOCAL, 'store'), { recursive: true });
fs.mkdirSync(path.join(LOCAL, 'history'), { recursive: true });

const keyFile = k => path.join(LOCAL, 'store', encodeURIComponent(k));
const store = {
  get: async k => { try { return JSON.parse(fs.readFileSync(keyFile(k), 'utf8')); } catch { return null; } },
  set: async (k, v) => fs.writeFileSync(keyFile(k), JSON.stringify(v)),
  del: async k => fs.rmSync(keyFile(k), { force: true }),
  getBytes: async k => { try { return new Uint8Array(fs.readFileSync(keyFile(k))); } catch { return null; } },
  setBytes: async (k, b) => fs.writeFileSync(keyFile(k), b),
  list: async p => fs.readdirSync(path.join(LOCAL, 'store')).map(decodeURIComponent).filter(k => k.startsWith(p))
};
const CONTENT = core.CONTENT_FILES;
const repo = {
  readText: async p => fs.readFileSync(path.join(ROOT, p), 'utf8'),
  readTextAt: async (p, sha) => {
    const snap = JSON.parse(fs.readFileSync(path.join(LOCAL, 'history', sha + '.json'), 'utf8'));
    return JSON.stringify(snap.content[path.basename(p, '.json')]);
  },
  publish: async ({ files, message }) => {
    for (const [p, data] of Object.entries(files)) {
      fs.mkdirSync(path.dirname(path.join(ROOT, p)), { recursive: true });
      fs.writeFileSync(path.join(ROOT, p), data);
    }
    const sha = 'local-' + Date.now().toString(36);
    const content = Object.fromEntries(CONTENT.map(k => [k, JSON.parse(fs.readFileSync(path.join(ROOT, 'content', k + '.json'), 'utf8'))]));
    fs.writeFileSync(path.join(LOCAL, 'history', sha + '.json'), JSON.stringify({ sha, date: new Date().toISOString(), message, by: 'Proofstack Site Editor', content }));
    console.log('[editor] published locally:', message, Object.keys(files).join(', '));
    return { sha };
  },
  history: async () => fs.readdirSync(path.join(LOCAL, 'history')).map(f => JSON.parse(fs.readFileSync(path.join(LOCAL, 'history', f), 'utf8')))
    .sort((a, b) => b.date.localeCompare(a.date)).slice(0, 10).map(({ sha, date, message, by }) => ({ sha, date, message, by }))
};
const handle = makeHandler({
  store, repo,
  env: { LOCAL: true, ADMIN_PASSWORD: process.env.ADMIN_PASSWORD || 'local-test-only', SESSION_SECRET: 'local-dev-secret-not-for-production', SITE_URL: `http://localhost:${PORT}/` }
});

const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.mp4': 'video/mp4', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };

http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  if (url.pathname.startsWith('/api/editor')) {
    const body = ['GET', 'HEAD'].includes(req.method) ? undefined : await new Promise(r => { const c = []; req.on('data', d => c.push(d)); req.on('end', () => r(Buffer.concat(c))); });
    const r = await handle(new Request(url, { method: req.method, headers: req.headers, body }));
    const h = Object.fromEntries(r.headers);
    res.writeHead(r.status, h).end(Buffer.from(await r.arrayBuffer()));
    return;
  }
  let file = path.join(PUB, path.normalize(decodeURIComponent(url.pathname)));
  if (!file.startsWith(PUB)) { res.writeHead(400).end(); return; }
  try { if (fs.statSync(file).isDirectory()) file = path.join(file, 'index.html'); fs.statSync(file); }
  catch { res.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found'); return; }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  fs.createReadStream(file).pipe(res);
}).listen(PORT, () => console.log(`Site editor (local): http://localhost:${PORT}/admin/`));
