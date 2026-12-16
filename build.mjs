// Proofstack Site Editor: build step.
// Netlify runs this before publishing (see netlify.toml). It rewrites only the marked regions of the
// pages from content/*.json, using the same core the editor uses. Nothing to install.
//   node build.mjs          rebuild public/*.html from content/
//   node build.mjs --check  report pages that would change, and exit 1 if any would
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const core = await import(pathToFileURL(path.join(ROOT, 'public', 'admin', 'core.mjs')).href);
const check = process.argv.includes('--check');

const content = {};
for (const k of core.CONTENT_FILES) content[k] = JSON.parse(fs.readFileSync(path.join(ROOT, 'content', k + '.json'), 'utf8'));
const errs = core.validate(content);
if (errs.length) { console.error('Content problems:\n- ' + errs.join('\n- ')); process.exit(1); }

const files = {};
for (const f of core.PAGES) files[f] = fs.readFileSync(path.join(ROOT, 'public', f), 'utf8');
const out = core.renderSite(files, content);

let changed = 0;
for (const f of core.PAGES) {
  if (out[f] === files[f]) continue;
  changed++;
  if (check) console.log('would change:', f);
  else { fs.writeFileSync(path.join(ROOT, 'public', f), out[f]); console.log('rebuilt:', f); }
}
console.log(changed ? `${changed} page(s) ${check ? 'differ' : 'rebuilt'}` : 'All pages match the content files.');
if (check && changed) process.exit(1);
