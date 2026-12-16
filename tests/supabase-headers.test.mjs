import { test } from 'node:test';
import assert from 'node:assert/strict';
import { supabaseHeaders } from '../netlify/functions/lib/supabase.mjs';

test('legacy JWT service key goes in apikey and Authorization', () => {
  const k = 'aaa.bbb.ccc';
  const h = supabaseHeaders(k);
  assert.equal(h.apikey, k);
  assert.equal(h.authorization, `Bearer ${k}`);
});

test('new sb_secret_ key goes in apikey only (Storage rejects it as a bearer token)', () => {
  const h = supabaseHeaders('sb_secret_exampleexampleexample');
  assert.equal(h.apikey, 'sb_secret_exampleexampleexample');
  assert.equal(h.authorization, undefined);
});

test('extra headers are kept', () => {
  assert.equal(supabaseHeaders('sb_secret_x', { prefer: 'return=minimal' }).prefer, 'return=minimal');
});
