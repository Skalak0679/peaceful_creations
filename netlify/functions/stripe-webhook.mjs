// Records paid orders. Stripe calls this after checkout.session.completed.
// Secrets: STRIPE_WEBHOOK_SECRET, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
// Idempotent: orders has unique (provider, provider_order_id), so a replayed webhook cannot double-count.
import { createHmac, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { supabaseHeaders, supabaseOrigin } from './lib/supabase.mjs';

const catalog = JSON.parse(readFileSync(new URL('./catalog.json', import.meta.url), 'utf8')).patterns;
export const config = { path: '/api/stripe-webhook' };
const find = (n) => catalog.find(p => String(n || '').toLowerCase().includes(p.match));

export function verifySignature(raw, header, secret, now = Date.now(), toleranceSec = 300) {
  const parts = Object.fromEntries(String(header || '').split(',').map(kv => kv.split('=')));
  if (!parts.t || !parts.v1) return false;
  if (Math.abs(now / 1000 - Number(parts.t)) > toleranceSec) return false;
  const expected = createHmac('sha256', secret).update(`${parts.t}.${raw}`).digest('hex');
  const a = Buffer.from(expected), b = Buffer.from(parts.v1);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function handle(req, env = process.env, f = fetch, now = Date.now()) {
  if (!env.STRIPE_WEBHOOK_SECRET || !env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return new Response('not configured', { status: 503 });
  const raw = await req.text();
  if (!verifySignature(raw, req.headers.get('stripe-signature'), env.STRIPE_WEBHOOK_SECRET, now)) return new Response('bad signature', { status: 400 });
  const evt = JSON.parse(raw);
  if (evt.type !== 'checkout.session.completed') return new Response('ignored', { status: 200 });
  const s = evt.data.object;
  if (s.payment_status !== 'paid') return new Response('not paid', { status: 200 });

  const db = (path, init = {}) => f(`${supabaseOrigin(env.SUPABASE_URL)}${path}`, { ...init, headers: supabaseHeaders(env.SUPABASE_SERVICE_ROLE_KEY, init.headers || {}) });
  // The session id is the provider order id. Product is resolved from the line item name through our catalog slug.
  // Webhook events do not carry line items, so ask Stripe for them (needs STRIPE_SECRET_KEY).
  let items = s.line_items?.data;
  if (!items && env.STRIPE_SECRET_KEY) {
    const r = await f(`https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(s.id)}/line_items`, { headers: { authorization: `Bearer ${env.STRIPE_SECRET_KEY}` } });
    if (r.ok) items = (await r.json()).data;
  }
  const name = s.metadata?.product_name || items?.[0]?.description || '';
  const pat = find(name);
  let productId = null;
  if (pat) {
    const r = await db(`/rest/v1/products?slug=eq.${pat.slug}&select=id`);
    if (!r.ok) return new Response('db error', { status: 500 }); // cannot tell if the product exists: let Stripe retry
    productId = (await r.json())[0]?.id ?? null;
  }
  if (!productId) { // never lose a paid order silently
    const log = await db('/rest/v1/agent_logs', { method: 'POST', body: JSON.stringify({ agent: 'order-service', level: 'error', message: 'Paid order with no matching product', data: { session: s.id, name } }) });
    // If even the log write failed, answer 500 so Stripe keeps retrying instead of treating the order as handled.
    return new Response('logged', { status: log.ok ? 200 : 500 });
  }
  const tax = s.total_details?.amount_tax ?? 0;
  const res = await db('/rest/v1/orders', {
    method: 'POST', headers: { prefer: 'resolution=ignore-duplicates,return=minimal' },
    body: JSON.stringify({ provider: 'stripe', provider_order_id: s.id, product_id: productId, customer_email: s.customer_details?.email || 'unknown', amount_cents: (s.amount_subtotal ?? s.amount_total ?? 0), tax_cents: tax, status: 'paid', paid_at: new Date((s.created || now / 1000) * 1000).toISOString() }),
  });
  return new Response(res.ok ? 'ok' : 'db error', { status: res.ok ? 200 : 500 }); // 500 makes Stripe retry
}
export default async (req) => handle(req);
