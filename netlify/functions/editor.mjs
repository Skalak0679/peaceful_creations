// Proofstack Site Editor on Netlify: drafts and photos in Netlify Blobs, publishes as one GitHub commit.
// Settings (Netlify > Site configuration > Environment variables), never in the code:
//   ADMIN_PASSWORD   the owner's editor password
//   SESSION_SECRET   any long random text (signs the sign-in cookie)
//   GITHUB_TOKEN     fine-grained token for this one repo, "Contents: read and write". Expires: renew yearly.
//   GITHUB_REPO      owner/name, e.g. client-github/client-repo
//   GITHUB_BRANCH    usually main
//   EDITOR_SITE_NAME, SITE_URL  shown in the editor (optional; Netlify's own SITE_NAME is the site slug)
import { getStore } from '@netlify/blobs';
import { makeHandler } from '../../editor-server/api.mjs';

const env = k => (globalThis.Netlify?.env?.get(k)) ?? process.env[k];

function blobStore() {
  const s = getStore({ name: 'site-editor', consistency: 'strong' });
  return {
    get: k => s.get(k, { type: 'json' }),
    set: (k, v) => s.setJSON(k, v),
    del: k => s.delete(k),
    getBytes: async k => { const b = await s.get(k, { type: 'arrayBuffer' }); return b ? new Uint8Array(b) : null; },
    setBytes: (k, b) => s.set(k, b),
    list: async prefix => (await s.list({ prefix })).blobs.map(b => b.key)
  };
}

function githubRepo() {
  const repo = env('GITHUB_REPO'), branch = env('GITHUB_BRANCH') || 'main';
  const api = async (path, opts = {}) => {
    const r = await fetch(`https://api.github.com/repos/${repo}${path}`, {
      ...opts,
      headers: { Authorization: `Bearer ${env('GITHUB_TOKEN')}`, Accept: opts.raw ? 'application/vnd.github.raw' : 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'proofstack-site-editor', ...(opts.body ? { 'Content-Type': 'application/json' } : {}) }
    });
    if (!r.ok) { const t = await r.text(); const e = new Error(`GitHub ${r.status} on ${path}: ${t.slice(0, 200)}`); e.status = r.status; throw e; }
    return opts.raw ? r.text() : r.json();
  };
  const readTextAt = (path, ref) => api(`/contents/${path.split('/').map(encodeURIComponent).join('/')}?ref=${encodeURIComponent(ref)}`, { raw: true });
  const b64 = bytes => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s); };

  async function commitOnce({ files, message }) {
    const ref = await api(`/git/ref/heads/${branch}`);
    const head = ref.object.sha;
    const baseTree = (await api(`/git/commits/${head}`)).tree.sha;
    const tree = [];
    for (const [path, data] of Object.entries(files)) {
      const blob = typeof data === 'string'
        ? await api('/git/blobs', { method: 'POST', body: JSON.stringify({ content: data, encoding: 'utf-8' }) })
        : await api('/git/blobs', { method: 'POST', body: JSON.stringify({ content: b64(data), encoding: 'base64' }) });
      tree.push({ path, mode: '100644', type: 'blob', sha: blob.sha });
    }
    const newTree = await api('/git/trees', { method: 'POST', body: JSON.stringify({ base_tree: baseTree, tree }) });
    const commit = await api('/git/commits', { method: 'POST', body: JSON.stringify({ message, tree: newTree.sha, parents: [head]
      // No custom author: GitHub signs the commit as the key's owner (the client's account). Netlify's free plan only
      // deploys private-repo commits from that one account, so a custom author would stop publishes from going live.
    }) });
    await api(`/git/refs/heads/${branch}`, { method: 'PATCH', body: JSON.stringify({ sha: commit.sha, force: false }) });
    return { sha: commit.sha };
  }

  return {
    readText: path => readTextAt(path, branch),
    readTextAt,
    async publish(job) {
      try { return await commitOnce(job); }
      catch (e) { if (e.status === 422) return commitOnce(job); throw e; } // branch moved underneath us: try once more
    },
    async history() {
      const list = await api(`/commits?sha=${branch}&path=content&per_page=10`);
      return list.map(c => ({ sha: c.sha, date: c.commit.author.date, message: c.commit.message.split('\n')[0], by: c.commit.author.name }));
    }
  };
}

// Demo mode: for showing the editor on a demo copy of a site. It turns on only when the site has
// no ADMIN_PASSWORD and no GITHUB_TOKEN AND the address contains "demo". Pages are read from the
// demo site itself (content from /admin/_content/, copied there by the demo build), and "publish"
// is kept in Blobs, so nothing ever changes the real site or GitHub.
function demoRepo(store, origin) {
  const history = async () => (await store.get('demo/history')) || [];
  return {
    async readText(path) {
      const saved = await store.get('demo/file/' + path);
      if (saved != null) return saved.text;
      const url = path.startsWith('content/') ? `/admin/_content/${path.slice(8)}` : '/' + path.replace(/^public\//, '');
      const r = await fetch(new URL(url, origin), { headers: { 'Cache-Control': 'no-cache' } });
      if (!r.ok) throw new Error(`demo: ${url} returned ${r.status}`);
      return r.text();
    },
    async readTextAt(path, sha) {
      const snap = (await history()).find(h => h.sha === sha);
      if (!snap) throw new Error('demo: unknown version');
      return JSON.stringify(snap.content[path.replace(/^content\/|\.json$/g, '')]);
    },
    async publish({ files, message }) {
      const content = {};
      for (const [path, data] of Object.entries(files)) {
        if (typeof data !== 'string') continue; // photos stay in the draft store, which demo mode serves
        await store.set('demo/file/' + path, { text: data });
      }
      for (const k of ['dates', 'faq', 'prices', 'gallery', 'photos', 'spot', 'announcement']) {
        try { content[k] = JSON.parse(await this.readText(`content/${k}.json`)); } catch { /* section not used */ }
      }
      const sha = 'demo-' + Date.now().toString(36);
      const list = [{ sha, date: new Date().toISOString(), message, by: 'Proofstack Site Editor (demo)', content }, ...(await history())].slice(0, 10);
      await store.set('demo/history', list);
      return { sha };
    },
    async history() { return (await history()).map(({ sha, date, message, by }) => ({ sha, date, message, by })); }
  };
}

const handlers = {};
export default async req => {
  const origin = new URL(req.url).origin;
  const demo = !env('ADMIN_PASSWORD') && !env('GITHUB_TOKEN') && /demo/i.test(new URL(req.url).hostname);
  const key = demo ? 'demo:' + origin : 'live';
  if (!handlers[key]) {
    const store = blobStore();
    handlers[key] = makeHandler({
      store, repo: demo ? demoRepo(store, origin) : githubRepo(),
      env: { DEMO: demo, ADMIN_PASSWORD: env('ADMIN_PASSWORD'), SESSION_SECRET: env('SESSION_SECRET'), SITE_NAME: env('EDITOR_SITE_NAME'), SITE_URL: env('SITE_URL') || (demo ? origin + '/' : undefined) }
    });
  }
  return handlers[key](req);
};

export const config = { path: '/api/editor/*' };
