// The checker must catch every kind of mistake that would waste a customer's fabric.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { build } from '../agents/factory/build.mjs';
import { verify, publishable, sewGoose, sewTriangles, straightSeams } from '../agents/factory/verify.mjs';

const read = f => JSON.parse(fs.readFileSync(new URL(`../agents/factory/${f}`, import.meta.url), 'utf8'));
const good = () => { const spec = read('patterns/_template.json'); return { spec, claim: build(spec) }; };
const fails = (spec, claim, re) => { const r = verify(spec, claim); assert.equal(r.pass, false); assert.match(r.errors.join('\n'), re); };

test('the template pattern passes, with the textbook cut sizes', () => {
  const { spec, claim } = good();
  assert.deepEqual(verify(spec, claim), { pass: true, errors: [] });
  assert.deepEqual(claim.size, { width: 42, height: 42 });
  const cut = (fabric, w, h) => claim.cuts.filter(c => c.fabric === fabric && c.w === w && c.h === h).reduce((n, c) => n + c.count, 0);
  assert.equal(cut('cream', 6.5, 3.5), 20);  // flying geese, 5 star blocks x 4
  assert.equal(cut('indigo', 3.5, 3.5), 40); // star points, two per goose
  assert.equal(cut('cream', 3.5, 3.5), 20);  // star block corners
  assert.equal(cut('gold', 5, 5), 8);        // triangle squares: 16 units from 8 pairs
});

test('virtual sewing: textbook cuts come out right, wrong cuts are seen to fail', () => {
  for (const h of [1.5, 2, 3, 4.5]) assert.deepEqual(sewGoose(2 * h + 0.5, h + 0.5, h + 0.5), []);
  assert.match(sewGoose(6.25, 3.5, 3.5).join(), /point lands/);
  assert.match(sewGoose(6.75, 3.5, 3.5).join(), /point lands/);
  assert.match(sewGoose(6.5, 3.5, 3.25).join(), /does not cover|point lands/);
  for (const s of [1.5, 3, 4, 6]) assert.deepEqual(sewTriangles(s + 1, s), []);
  assert.match(sewTriangles(3.75, 3).join(), /too small to trim/);
});

test('a pinwheel of rectangles needs a partial seam, so it is rejected', () => {
  const u = (x, y, w, h) => ({ x, y, w, h });
  assert.equal(straightSeams([u(0, 0, 2, 1), u(2, 0, 1, 2), u(1, 2, 2, 1), u(0, 1, 1, 2), u(1, 1, 1, 1)]), false);
  assert.equal(straightSeams([u(0, 0, 2, 1), u(0, 1, 1, 1), u(1, 1, 1, 1)]), true);
});

test('the checker does not borrow the builder code', () => {
  assert.doesNotMatch(fs.readFileSync(new URL('../agents/factory/verify.mjs', import.meta.url), 'utf8'), /^import /m);
});

test('wrong cut sizes, missing pieces, short yardage and wrong sizes are all caught', () => {
  let { spec, claim } = good();
  claim.cuts.find(c => c.use === 'goose').w = 6; fails(spec, claim, /not enough pieces/);
  ({ spec, claim } = good()); claim.cuts.find(c => c.use === 'patch').count -= 1; fails(spec, claim, /not enough pieces/);
  ({ spec, claim } = good()); claim.cuts.find(c => c.use === 'triangle square').w = 4.875; fails(spec, claim, /not enough pieces/);
  ({ spec, claim } = good()); claim.yardage.cream = 0.25; fails(spec, claim, /cream: 0.25 yd is not enough/);
  ({ spec, claim } = good()); claim.size.width = 40; fails(spec, claim, /finished size/);
  ({ spec, claim } = good()); claim.cuts.find(c => c.use === 'binding strip').count = 1; fails(spec, claim, /binding/);
  ({ spec, claim } = good()); claim.cuts.find(c => c.use === 'border strip').count = 2; fails(spec, claim, /border/);
});

test('broken designs are caught before anything is written', () => {
  const broken = change => { const spec = read('patterns/_template.json'); change(spec); return [spec, build(spec)]; };
  fails(...broken(s => s.blocks.sawtooth.units.pop()), /gaps/);
  fails(...broken(s => { s.blocks.sawtooth.units[0].w = 2; }), /overlap/);
  fails(...broken(s => { s.level = 'Beginner'; }), /not a beginner unit/);
  fails(...broken(s => { s.blockSize = 4; }), /under 1.5in|ruler/);
  fails(...broken(s => { s.blockSize = 10; }), /ruler/);
});

test('publishing needs a passing check and a reviewed picture, and always carries the not-sewn label', () => {
  const { spec, claim } = good(), result = verify(spec, claim);
  const ok = publishable(spec, result, { pictureOk: true });
  assert.equal(ok.ok, true);
  assert.match(ok.label, /has not been sewn/);
  assert.equal(publishable(spec, result).ok, false);
  assert.equal(publishable(spec, { pass: false }, { pictureOk: true }).ok, false);
  spec.blocks.sawtooth.units[0].type = 'curve';
  assert.equal(publishable(spec, result, { pictureOk: true }).ok, false);
});
