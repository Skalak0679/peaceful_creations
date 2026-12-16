// Peaceful Creations: secure PDF delivery.
// Flow: Stripe Payment Link redirects the buyer to /downloads.html?session_id=cs_...
// The page links to /api/download?session_id=cs_...&file=<n>. This function asks Stripe
// whether that Checkout Session is really paid, finds the pattern(s) bought, and redirects
// to a Supabase signed URL that expires in 60 seconds. Files stay in a PRIVATE bucket.
//
// Secrets (set in Netlify > Environment variables, never in the repo):
//   STRIPE_SECRET_KEY, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { supabaseHeaders, supabaseOrigin } from './lib/supabase.mjs';

const catalog = JSON.parse(readFileSync(new URL('./catalog.json', import.meta.url), 'utf8')).patterns;
const BUCKET = 'patterns';
const MAX_USES = 10;            // downloads per order
const WINDOW_DAYS = 30;         // order link stays valid this long

export const config = { path: '/api/download' };

const json = (status, body) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

export function findPattern(name) {
  const n = String(name || '').toLowerCase();
  return catalog.find(p => n.includes(p.match)) || null;
}

async function stripeSession(id, env, f) {
  const r = await f(`https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(id)}?expand[]=line_items`, {
    headers: { authorization: `Bearer ${env.STRIPE_SECRET_KEY}` },
  });
  if (!r.ok) return null;
  return r.json();
}

const sb = (env, f) => (path, init = {}) =>
  f(`${supabaseOrigin(env.SUPABASE_URL)}${path}`, {
    ...init,
    headers: supabaseHeaders(env.SUPABASE_SERVICE_ROLE_KEY, init.headers || {}),
  });

// Count this download against the order. Returns false if the order is out of downloads or expired.
async function countUse(db, session) {
  const hash = createHash('sha256').update(session.id).digest('hex');
  const paidAt = new Date((session.created || Date.now() / 1000) * 1000);
  const expires = new Date(paidAt.getTime() + WINDOW_DAYS * 864e5);
  if (Date.now() > expires.getTime()) return { ok: false, reason: 'expired' };
  // Needs an orders row for the foreign key; best effort. If the tables are not ready, delivery still works.
  try {
    const r = await db(`/rest/v1/download_tokens?token_hash=eq.${hash}&select=id,uses,max_uses,expires_at`);
    if (!r.ok) return { ok: true, counted: false };
    const rows = await r.json();
    if (rows.length) {
      const t = rows[0];
      if (t.uses >= t.max_uses) return { ok: false, reason: 'limit' };
      await db(`/rest/v1/download_tokens?id=eq.${t.id}`, { method: 'PATCH', body: JSON.stringify({ uses: t.uses + 1 }) });
      return { ok: true, counted: true };
    }
  } catch { /* fall through */ }
  return { ok: true, counted: false };
}

export async function handle(req, env = process.env, f = fetch) {
  if (!env.STRIPE_SECRET_KEY || !env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    return json(503, { error: 'Downloads are not switched on yet.' });
  }
  const url = new URL(req.url);
  const id = url.searchParams.get('session_id') || '';
  const idx = Number.parseInt(url.searchParams.get('file') || '0', 10);
  if (!/^cs_(test|live)_[A-Za-z0-9]{20,}$/.test(id)) return json(400, { error: 'Missing or invalid order.' });

  const session = await stripeSession(id, env, f);
  if (!session) return json(404, { error: 'We could not find that order.' });
  if (session.payment_status !== 'paid') return json(402, { error: 'This order is not paid.' });

  const items = (session.line_items?.data || [])
    .map(li => findPattern(li.description))
    .filter(Boolean);
  if (!items.length) return json(404, { error: 'No pattern found on this order. Please contact us.' });

  if (url.searchParams.get('list') === '1') {
    return json(200, { files: items.map((p, i) => ({ index: i, slug: p.slug, name: p.file.replace(/^\d+_/, '').replace(/_/g, ' ').replace(/\.pdf$/, '') })) });
  }
  const pick = items[idx];
  if (!pick) return json(404, { error: 'No such file on this order.' });

  const db = sb(env, f);
  const use = await countUse(db, session);
  if (!use.ok) return json(use.reason === 'expired' ? 410 : 429, { error: use.reason === 'expired' ? 'This download link has expired. Please contact us.' : 'Download limit reached. Please contact us.' });

  const sign = await db(`/storage/v1/object/sign/${BUCKET}/${encodeURIComponent(pick.file)}`, {
    method: 'POST', body: JSON.stringify({ expiresIn: 60 }),
  });
  if (!sign.ok) {
    // Reason goes to Netlify's function log only, never to the buyer. Contains no secrets.
    const why = (await sign.text()).slice(0, 200);
    console.error('download: signing failed', sign.status, why);
    const body = { error: 'The file is not available right now. Please contact us.' };
    if (id.startsWith('cs_test_')) {
      // Sandbox orders only: show a secret-free diagnosis so setup problems can be fixed without digging in logs.
      const key = String(env.SUPABASE_SERVICE_ROLE_KEY || '');
      body.detail = {
        supabaseStatus: sign.status, supabaseSaid: why,
        urlLooksRight: /^https:\/\/[a-z0-9]+\.supabase\.co$/.test(String(env.SUPABASE_URL || '')),
        keyKind: key.startsWith('sb_secret_') ? 'sb_secret' : key.split('.').length === 3 ? 'jwt' : key.startsWith('sb_publishable_') ? 'PUBLISHABLE (wrong)' : 'unknown',
        file: pick.file,
      };
    }
    return json(502, body);
  }
  const { signedURL } = await sign.json();
  const dl = `${supabaseOrigin(env.SUPABASE_URL)}/storage/v1${signedURL}${signedURL.includes('?') ? '&' : '?'}download=${encodeURIComponent(pick.file)}`;
  return new Response(null, { status: 302, headers: { location: dl, 'cache-control': 'no-store' } });
}

export default async (req) => handle(req);
