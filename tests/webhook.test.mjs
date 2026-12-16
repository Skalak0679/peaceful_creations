import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { handle, verifySignature } from '../netlify/functions/stripe-webhook.mjs';

const env = { STRIPE_SECRET_KEY: 'sk_test_x', STRIPE_WEBHOOK_SECRET: 'whsec_t', SUPABASE_URL: 'https://sb.example', SUPABASE_SERVICE_ROLE_KEY: 'srv' };
const NOW = 1_800_000_000_000;
const sign = (body, t = NOW / 1000, secret = env.STRIPE_WEBHOOK_SECRET) => `t=${t},v1=${createHmac('sha256', secret).update(`${t}.${body}`).digest('hex')}`;
const evt = (o = {}) => JSON.stringify({ type: 'checkout.session.completed', data: { object: { id: 'cs_test_x', payment_status: 'paid', created: NOW / 1000, amount_subtotal: 1600, total_details: { amount_tax: 0 }, customer_details: { email: 'a@b.c' }, ...o } } });
const req = (body, sig) => new Request('https://x/api/stripe-webhook', { method: 'POST', body, headers: { 'stripe-signature': sig } });
const fake = (prodRows = [{ id: 'uuid-1' }], insertOk = true) => { const calls = []; return { calls, f: async (u, init = {}) => { calls.push([String(u), init.method || 'GET', init.body]); u = String(u); if (u.startsWith('https://api.stripe.com')) return Response.json({ data: [{ description: 'Anchor of Hope quilt pattern' }] }); if (u.includes('/rest/v1/products')) return Response.json(prodRows); if (u.includes('/rest/v1/orders')) return new Response('', { status: insertOk ? 201 : 500 }); return new Response('', { status: 201 }); } }; };

test('signature check', () => {
  const b = evt();
  assert.ok(verifySignature(b, sign(b), env.STRIPE_WEBHOOK_SECRET, NOW));
  assert.ok(!verifySignature(b, sign(b, NOW / 1000, 'other'), env.STRIPE_WEBHOOK_SECRET, NOW));
  assert.ok(!verifySignature(b, sign(b, NOW / 1000 - 3600), env.STRIPE_WEBHOOK_SECRET, NOW));
  assert.ok(!verifySignature(b, '', env.STRIPE_WEBHOOK_SECRET, NOW));
});
test('bad signature rejected, nothing written', async () => {
  const { f, calls } = fake(); const b = evt();
  assert.equal((await handle(req(b, 'bogus'), env, f, NOW)).status, 400); assert.equal(calls.length, 0);
});
test('paid session creates one order with cents and no tax', async () => {
  const { f, calls } = fake(); const b = evt();
  const r = await handle(req(b, sign(b)), env, f, NOW);
  assert.equal(r.status, 200);
  const ins = calls.find(c => c[0].includes('/orders'));
  const row = JSON.parse(ins[2]);
  assert.equal(row.amount_cents, 1600); assert.equal(row.tax_cents, 0); assert.equal(row.provider_order_id, 'cs_test_x'); assert.equal(row.product_id, 'uuid-1');
});
test('unpaid and other events are ignored', async () => {
  const { f, calls } = fake(); const b = evt({ payment_status: 'unpaid' });
  assert.equal((await handle(req(b, sign(b)), env, f, NOW)).status, 200); assert.equal(calls.length, 0);
  const o = JSON.stringify({ type: 'charge.updated', data: { object: {} } });
  assert.equal((await handle(req(o, sign(o)), env, f, NOW)).status, 200);
});
test('unknown product is logged, not dropped silently', async () => {
  const { f, calls } = fake([]); const b = evt();
  assert.equal((await handle(req(b, sign(b)), env, f, NOW)).status, 200);
  assert.ok(calls.some(c => c[0].includes('/agent_logs')));
});
test('database failure returns 500 so Stripe retries', async () => {
  const { f } = fake([{ id: 'u' }], false); const b = evt();
  assert.equal((await handle(req(b, sign(b)), env, f, NOW)).status, 500);
});

test('product lookup failure returns 500 (never a silent 200 that loses the order)', async () => {
  const f = async (u) => String(u).startsWith('https://api.stripe.com') ? Response.json({ data: [{ description: 'Anchor of Hope quilt pattern' }] }) : new Response('', { status: 404 });
  const b = evt();
  assert.equal((await handle(req(b, sign(b)), env, f, NOW)).status, 500);
});
test('unknown product whose log write also fails returns 500', async () => {
  const f = async (u) => { u = String(u); if (u.startsWith('https://api.stripe.com')) return Response.json({ data: [{ description: 'Anchor of Hope quilt pattern' }] }); if (u.includes('/products')) return Response.json([]); return new Response('', { status: 500 }); };
  const b = evt();
  assert.equal((await handle(req(b, sign(b)), env, f, NOW)).status, 500);
});
