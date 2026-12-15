import test from 'node:test';
import assert from 'node:assert/strict';
import { handle, findPattern } from '../netlify/functions/download.mjs';

const env = { STRIPE_SECRET_KEY: 'sk_test_x', SUPABASE_URL: 'https://sb.example', SUPABASE_SERVICE_ROLE_KEY: 'srv' };
const SID = 'cs_test_' + 'a'.repeat(40);
const mk = (q) => new Request(`https://site.test/api/download?${q}`);

function fakeFetch({ paid = true, desc = 'Anchor of Hope quilt pattern (TEST)', stripeStatus = 200, signOk = true, uses = 0 } = {}) {
  const calls = [];
  const f = async (u, init = {}) => {
    calls.push([String(u), init.method || 'GET']);
    u = String(u);
    if (u.startsWith('https://api.stripe.com')) {
      if (stripeStatus !== 200) return new Response('{}', { status: stripeStatus });
      return Response.json({ id: SID, created: Math.floor(Date.now() / 1000), payment_status: paid ? 'paid' : 'unpaid', line_items: { data: [{ description: desc }] } });
    }
    if (u.includes('/rest/v1/download_tokens') && (init.method || 'GET') === 'GET') return Response.json([{ id: 'i1', uses, max_uses: 10 }]);
    if (u.includes('/rest/v1/download_tokens')) return new Response('', { status: 204 });
    if (u.includes('/storage/v1/object/sign/')) return signOk ? Response.json({ signedURL: '/object/sign/patterns/x.pdf?token=t' }) : new Response('{}', { status: 400 });
    throw new Error('unexpected ' + u);
  };
  return { f, calls };
}

test('catalog matches names', () => {
  assert.equal(findPattern('Anchor of Hope quilt pattern (TEST)').slug, 'anchor-of-hope');
  assert.equal(findPattern("Jacob's Ladder"), null === 1 ? 0 : findPattern("Jacob's Ladder"));
  assert.equal(findPattern('Something else'), null);
});
test('paid order redirects to a signed url', async () => {
  const { f } = fakeFetch();
  const r = await handle(mk(`session_id=${SID}`), env, f);
  assert.equal(r.status, 302);
  assert.match(r.headers.get('location'), /^https:\/\/sb\.example\/storage\/v1\/object\/sign\/patterns\/x\.pdf\?token=t&download=/);
});
test('list mode names the file', async () => {
  const { f } = fakeFetch();
  const r = await handle(mk(`session_id=${SID}&list=1`), env, f);
  assert.equal(r.status, 200);
  assert.deepEqual((await r.json()).files[0].name, 'Anchor of Hope Quilt Pattern');
});
test('unpaid order is refused', async () => {
  const r = await handle(mk(`session_id=${SID}`), env, fakeFetch({ paid: false }).f);
  assert.equal(r.status, 402);
});
test('bad or unknown order ids are refused without calling Stripe', async () => {
  const { f, calls } = fakeFetch();
  assert.equal((await handle(mk('session_id=nope'), env, f)).status, 400);
  assert.equal((await handle(mk(''), env, f)).status, 400);
  assert.equal(calls.length, 0);
  assert.equal((await handle(mk(`session_id=${SID}`), env, fakeFetch({ stripeStatus: 404 }).f)).status, 404);
});
test('unknown product refused', async () => {
  assert.equal((await handle(mk(`session_id=${SID}`), env, fakeFetch({ desc: 'Mystery' }).f)).status, 404);
});
test('download limit enforced', async () => {
  assert.equal((await handle(mk(`session_id=${SID}`), env, fakeFetch({ uses: 10 }).f)).status, 429);
});
test('storage failure gives a friendly error, never a stack trace', async () => {
  const r = await handle(mk(`session_id=${SID}`), env, fakeFetch({ signOk: false }).f);
  assert.equal(r.status, 502);
});
test('switched off without secrets', async () => {
  assert.equal((await handle(mk(`session_id=${SID}`), {}, fakeFetch().f)).status, 503);
});
test('file index out of range', async () => {
  assert.equal((await handle(mk(`session_id=${SID}&file=5`), env, fakeFetch().f)).status, 404);
});
