// Proofstack Site Editor: API.
// The same handler runs on Netlify (netlify/functions/editor.mjs, with Netlify Blobs + GitHub)
// and on this computer (editor-dev.mjs, with local folders). Only the adapters differ:
//   store: get(key) / set(key, value) / del(key) / getBytes(key) / setBytes(key, bytes) / list(prefix)
//   repo:  readText(path) / publish({ files, message }) / history() / readTextAt(path, sha)
import * as core from '../public/admin/core.mjs';

const enc = new TextEncoder();
const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers } });
const fail = (msg, status = 400, extra = {}) => json({ error: msg, ...extra }, status);
const MAX_UPLOAD = 2.5 * 1024 * 1024;

async function hmac(secret, text) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(text));
  return btoa(String.fromCharCode(...new Uint8Array(sig))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function sameText(a, b) { // constant-time compare
  const x = enc.encode(String(a)), y = enc.encode(String(b));
  let d = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) d |= (x[i] || 0) ^ (y[i] || 0);
  return d === 0;
}
async function hashOf(obj) {
  const h = await crypto.subtle.digest('SHA-256', enc.encode(JSON.stringify(obj)));
  return [...new Uint8Array(h)].slice(0, 8).map(b => b.toString(16).padStart(2, '0')).join('');
}
const cookieOf = (req, name) => (req.headers.get('cookie') || '').split(/;\s*/).map(c => c.split('=')).find(([k]) => k === name)?.[1];
const month = () => core.todayCentral().slice(0, 7);

export function makeHandler({ store, repo, env }) {
  const SITE = env.SITE_NAME || core.SITE.siteName || 'Your website';
  const SECURE = env.LOCAL ? '' : '; Secure';

  // Demo mode (showing the editor on a demo site): no sign-in, and Publish never reaches GitHub.
  // The Netlify wrapper only turns it on for a site with no password and no GitHub token, on a "demo" address.
  async function signedIn(req) {
    if (env.DEMO) return true;
    const c = cookieOf(req, 'ps_ed');
    if (!c || !env.SESSION_SECRET) return false;
    const [exp, sig] = c.split('.');
    return Number(exp) > Date.now() && sameText(sig, await hmac(env.SESSION_SECRET, 'ed:' + exp));
  }

  async function liveContent() {
    const c = {};
    for (const k of core.CONTENT_FILES) c[k] = JSON.parse(await repo.readText(`content/${k}.json`));
    return c;
  }
  async function pages() {
    const f = {};
    for (const p of core.PAGES) f[p] = await repo.readText(`public/${p}`);
    return f;
  }
  // Every editor photo the content points at (gallery, site photos, Spot rounds), by file name.
  const usedUploads = content => [...new Set([...JSON.stringify(content).matchAll(/assets\/uploads\/([a-z0-9-]+\.(?:webp|jpg))/g)].map(m => m[1]))];

  return async function handle(req) {
    const url = new URL(req.url);
    const route = url.pathname.replace(/^\/api\/editor\/?/, '');
    const m = req.method;
    try {
      // ---------- sign in / out ----------
      if (route === 'login' && m === 'POST') {
        if (!env.ADMIN_PASSWORD || !env.SESSION_SECRET) return fail('The editor is not set up yet. Ask Proofstack to finish setup.', 503);
        const lock = (await store.get('auth/lock')) || { fails: [], until: 0 };
        if (lock.until > Date.now()) return fail('Too many tries. Wait 15 minutes, then try again.', 429);
        const { password } = await req.json().catch(() => ({}));
        if (!sameText(password || '', env.ADMIN_PASSWORD)) {
          lock.fails = [...lock.fails.filter(t => t > Date.now() - 15 * 60e3), Date.now()];
          if (lock.fails.length >= 5) { lock.until = Date.now() + 15 * 60e3; lock.fails = []; }
          await store.set('auth/lock', lock);
          await new Promise(r => setTimeout(r, 600));
          return fail('That password didn\'t work.', 401);
        }
        await store.del('auth/lock');
        const exp = Date.now() + 30 * 864e5;
        const val = `${exp}.${await hmac(env.SESSION_SECRET, 'ed:' + exp)}`;
        return json({ ok: true }, 200, { 'Set-Cookie': `ps_ed=${val}; Path=/api/editor; HttpOnly; SameSite=Strict; Max-Age=${30 * 86400}${SECURE}` });
      }
      if (route === 'logout' && m === 'POST') return json({ ok: true }, 200, { 'Set-Cookie': `ps_ed=; Path=/api/editor; HttpOnly; SameSite=Strict; Max-Age=0${SECURE}` });

      if (!(await signedIn(req))) return fail('Please sign in.', 401);
      if (m !== 'GET' && req.headers.get('x-editor') !== '1') return fail('Blocked request.', 403);

      // ---------- state ----------
      if (route === 'state' && m === 'GET') {
        const live = await liveContent();
        const draft = await store.get('draft');
        return json({
          site: SITE, siteUrl: env.SITE_URL || '/', demo: !!env.DEMO, live, draft: draft?.content || null, draftSaved: draft?.saved || null,
          baseChanged: !!draft && draft.base !== await hashOf(live),
          publishesThisMonth: (await store.get(`stats/publishes-${month()}`)) || 0,
          today: core.todayCentral(), kinds: core.KINDS
        });
      }
      if (route === 'page' && m === 'GET') {
        const f = url.searchParams.get('f');
        if (!core.PAGES.includes(f)) return fail('Unknown page.', 404);
        return new Response(await repo.readText(`public/${f}`), { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
      }

      // ---------- drafts ----------
      if (route === 'draft' && m === 'PUT') {
        const { content } = await req.json();
        for (const k of core.CONTENT_FILES) if (!content?.[k]) return fail('Draft is incomplete.');
        const old = await store.get('draft');
        const base = old?.base || await hashOf(await liveContent());
        const saved = new Date().toISOString();
        await store.set('draft', { content, base, saved });
        return json({ ok: true, saved, problems: core.validate(content) });
      }
      if (route === 'draft' && m === 'DELETE') {
        await store.del('draft');
        for (const k of await store.list('upload/')) await store.del(k);
        return json({ ok: true });
      }

      // ---------- photos ----------
      if (route === 'upload' && m === 'POST') {
        const { name, data } = await req.json();
        const bytes = Uint8Array.from(atob(String(data || '')), c => c.charCodeAt(0));
        if (!bytes.length) return fail('The photo was empty.');
        if (bytes.length > MAX_UPLOAD) return fail('That photo is too big even after shrinking. Try a smaller one.');
        const isWebp = bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50;
        const isJpg = bytes[0] === 0xff && bytes[1] === 0xd8;
        if (!isWebp && !isJpg) return fail('Only photos can be uploaded.');
        const base = String(name || 'photo').toLowerCase().replace(/\.[a-z0-9]+$/, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'photo';
        const file = `${base}-${Date.now().toString(36)}.${isWebp ? 'webp' : 'jpg'}`;
        await store.setBytes(`upload/${file}`, bytes);
        return json({ ok: true, src: core.UPLOADS + file });
      }
      if (route.startsWith('upload/') && m === 'GET') {
        const file = route.slice(7);
        if (!/^[a-z0-9-]+\.(webp|jpg)$/.test(file)) return fail('Not found', 404);
        const bytes = await store.getBytes(`upload/${file}`);
        if (!bytes) return fail('Not found', 404);
        return new Response(bytes, { headers: { 'Content-Type': file.endsWith('webp') ? 'image/webp' : 'image/jpeg', 'Cache-Control': 'private, max-age=3600' } });
      }

      // ---------- publish ----------
      if (route === 'publish' && m === 'POST') {
        const { force } = await req.json().catch(() => ({}));
        const draft = await store.get('draft');
        if (!draft) return fail('There are no changes to publish.');
        const live = await liveContent();
        if (!force && draft.base !== await hashOf(live)) return fail('Proofstack updated the site after you started these changes. Look over your changes, then publish again.', 409, { conflict: true });
        const problems = core.validate(draft.content);
        if (problems.length) return fail('Fix these first:', 422, { problems });
        const content = core.applyPriceSwapToContent(draft.content, live);
        const before = await pages();
        const after = core.renderSite(before, content, live);
        const files = {}, what = [];
        for (const k of core.CONTENT_FILES) {
          if (JSON.stringify(content[k]) !== JSON.stringify(live[k])) { files[`content/${k}.json`] = JSON.stringify(content[k], null, 2) + '\n'; what.push(k); }
        }
        for (const p of core.PAGES) if (after[p] !== before[p]) files[`public/${p}`] = after[p];
        for (const f of usedUploads(content)) {
          const b = await store.getBytes(`upload/${f}`);
          if (b) files[`public/${core.UPLOADS}${f}`] = b;
        }
        if (!what.length) { await store.del('draft'); return json({ ok: true, nothing: true }); }
        const labels = { dates: 'dates', faq: 'FAQ', prices: 'prices', gallery: 'gallery', announcement: 'notice' };
        const result = await repo.publish({ files, message: `Site editor: updated ${what.map(w => labels[w]).join(', ')}` });
        await store.del('draft');
        if (!env.DEMO) for (const k of await store.list('upload/')) await store.del(k); // demo keeps photos: it serves them itself
        const key = `stats/publishes-${month()}`;
        await store.set(key, ((await store.get(key)) || 0) + 1);
        return json({ ok: true, ...result, changed: what });
      }

      // ---------- history ----------
      if (route === 'history' && m === 'GET') return json({ items: await repo.history() });
      if (route === 'restore' && m === 'POST') {
        const { sha } = await req.json();
        if (!/^[\w-]{4,64}$/.test(String(sha))) return fail('Unknown version.');
        const c = {};
        for (const k of core.CONTENT_FILES) c[k] = JSON.parse(await repo.readTextAt(`content/${k}.json`, sha));
        await store.set('draft', { content: c, base: await hashOf(await liveContent()), saved: new Date().toISOString() });
        return json({ ok: true });
      }

      return fail('Not found', 404);
    } catch (e) {
      console.error('[editor]', e);
      return fail('Something went wrong on our side. Your changes are still saved. If it keeps happening, contact Proofstack.', 500);
    }
  };
}
