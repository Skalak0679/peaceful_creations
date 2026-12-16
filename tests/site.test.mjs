// Guards for the public site: SEO basics, structured data, honesty rules, editor in step with the pages.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const PUB = path.join(ROOT, 'public');
const SITE = 'https://peacefulcreations.store';
const pages = fs.readdirSync(PUB).filter(f => f.endsWith('.html'));
const html = Object.fromEntries(pages.map(f => [f, fs.readFileSync(path.join(PUB, f), 'utf8')]));
const noindex = f => /<meta name="robots" content="[^"]*noindex/i.test(html[f]);
const indexable = pages.filter(f => !noindex(f));
const one = (f, re) => (re.exec(html[f]) || [])[1];

test('there are indexable pages, and the private ones are noindex', () => {
  assert.ok(indexable.length >= 7);
  for (const f of ['dashboard.html', 'downloads.html', 'thanks.html', '404.html']) assert.ok(noindex(f), `${f} must be noindex`);
});

test('every indexable page has a unique title and description of sensible length, plus canonical and social tags', () => {
  const titles = new Set(), descs = new Set();
  for (const f of indexable) {
    const title = one(f, /<title>([^<]*)<\/title>/), desc = one(f, /<meta name="description" content="([^"]*)">/);
    assert.ok(title && title.length >= 25 && title.length <= 78, `${f} title length ${title?.length}`);
    assert.ok(desc && desc.length >= 90 && desc.length <= 165, `${f} description length ${desc?.length}`);
    assert.ok(!titles.has(title), `${f} duplicate title`); titles.add(title);
    assert.ok(!descs.has(desc), `${f} duplicate description`); descs.add(desc);
    const canon = one(f, /<link rel="canonical" href="([^"]*)">/);
    assert.ok(canon?.startsWith(SITE + '/'), `${f} canonical`);
    assert.equal(one(f, /<meta property="og:url" content="([^"]*)">/), canon, `${f} og:url matches canonical`);
    for (const t of ['og:title', 'og:description']) assert.ok(one(f, new RegExp(`<meta property="${t}" content="([^"]*)">`)), `${f} ${t}`);
    for (const t of ['twitter:title', 'twitter:description', 'twitter:image']) assert.ok(one(f, new RegExp(`<meta name="${t}" content="([^"]*)">`)), `${f} ${t}`);
  }
});

test('each indexable page has exactly one h1; hero pages may repeat it for the static fallback', () => {
  for (const f of indexable) {
    const n = (html[f].match(/<h1[ >]/g) || []).length;
    assert.ok(f === 'index.html' ? n === 2 : n === 1, `${f} has ${n} h1`);
  }
});

test('all JSON-LD parses; the home page has Organization and FAQPage; patterns has an ItemList of 10', () => {
  const ld = f => [...html[f].matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(m => JSON.parse(m[1]));
  for (const f of pages) ld(f);
  const home = JSON.stringify(ld('index.html'));
  assert.ok(home.includes('"Organization"') && home.includes('"FAQPage"') && home.includes('Missouri'));
  const list = JSON.stringify(ld('patterns.html'));
  assert.equal((list.match(/"ListItem","position"/g) || []).length >= 10, true);
  // Pages are not for sale yet: no Offer/price claims in structured data.
  for (const f of pages) assert.ok(!/"Offer"|"price"/.test(JSON.stringify(ld(f))), `${f} must not claim an Offer yet`);
});

test('the sitemap lists every indexable page and nothing private', () => {
  const sm = fs.readFileSync(path.join(PUB, 'sitemap.xml'), 'utf8');
  for (const f of indexable) assert.ok(sm.includes(`${SITE}/${f === 'index.html' ? '' : f}</loc>`), `sitemap missing ${f}`);
  for (const f of pages.filter(noindex)) assert.ok(!sm.includes(f), `sitemap must not list ${f}`);
});

test('no claim that patterns were tested, sewn-tested or guaranteed (none has been sewn)', () => {
  const kb = fs.readFileSync(path.join(PUB, 'ai-engage/pc-engage-kb.json'), 'utf8');
  const faq = fs.readFileSync(path.join(ROOT, 'content/faq.json'), 'utf8');
  for (const [name, text] of [...Object.entries(html), ['kb', kb], ['faq', faq]])
    assert.ok(!/\btested\b|sew-?tested|guarantee/i.test(text), `${name} makes a testing or guarantee claim`);
});

test('every internal page link points at a file that exists', () => {
  for (const f of pages) for (const m of html[f].matchAll(/href="([a-z0-9-]+\.html)(#[^"]*)?"/g))
    assert.ok(fs.existsSync(path.join(PUB, m[1])), `${f} links to missing ${m[1]}`);
});

test('every content image has alt text', () => {
  for (const f of pages) for (const m of html[f].matchAll(/<img\b[^>]*>/g)) assert.ok(/\balt="/.test(m[0]), `${f}: image without alt: ${m[0].slice(0, 60)}`);
});

test('the Ask AI widget is on every public page and its two data files agree', () => {
  for (const f of indexable) assert.ok(html[f].includes('ai-engage/pc-engage.js'), `${f} lacks the widget`);
  global.window = {}; (0, eval)(fs.readFileSync(path.join(PUB, 'ai-engage/pc-engage-kb.js'), 'utf8'));
  assert.deepEqual(global.window.PC_ENGAGE_KB, JSON.parse(fs.readFileSync(path.join(PUB, 'ai-engage/pc-engage-kb.json'), 'utf8')));
});

test('the site editor reproduces every page exactly from content/ (node build.mjs --check)', () => {
  const r = spawnSync(process.execPath, ['build.mjs', '--check'], { cwd: ROOT, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /All pages match the content files/);
});
