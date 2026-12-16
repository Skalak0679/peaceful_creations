// Independent checker. It shares NO code with build.mjs: it re-derives everything from the spec by simulating
// the cutting and sewing, then compares with what the builder claims. Any failure blocks publishing.
// A pass means the numbers and geometry agree. It does not replace sewing: see proven.json.

const eq = (a, b) => Math.abs(a - b) < 1e-9;
const onRuler = n => eq(n * 8, Math.round(n * 8));
const MIN_FINISHED = 1.5; // smaller pieces are too fiddly for our customers
const BEGINNER_TYPES = ['patch', 'hst'];

// ---- Virtual sewing: stitch, fold and trim the fabric as shapes, then look at what is left showing. ----
// Coordinates are inches, y downwards. A 1/4in seam on every outer edge hides the rim of each unit.
const near = (p, q) => Math.abs(p[0] - q[0]) < 1e-6 && Math.abs(p[1] - q[1]) < 1e-6;
const shows = (got, want) => want.length === got.length && want.every(w => got.some(g => near(g, w)));

// Flying geese, stitch-and-flip: rectangle W x H, a corner square of side S on each end, stitched corner to corner.
export function sewGoose(W, H, S) {
  const errors = [];
  if (!eq(S, H)) errors.push('corner square does not cover the height of the goose');
  // Stitch lines x + y = S (left) and x - y = W - S (right). Folding each square back over its line covers the corner.
  const x = W / 2, y = S - W / 2; // where the two seams cross: the tip of the goose
  if (!eq(y, 0.25)) errors.push(`the point lands ${y}in from the edge instead of 0.25in, so it is cut off or floating`);
  const foot = S - (H - 0.25); // where the left seam reaches the bottom seam line
  const visible = [[foot - 0.25, H - 0.5], [x - 0.25, y - 0.25], [W - foot - 0.25, H - 0.5]];
  const w = W - 0.5, h = H - 0.5;
  if (!shows(visible, [[0, h], [w / 2, 0], [w, h]])) errors.push('the sewn goose does not match the drawing');
  return errors;
}

// Triangle squares, two at a time: two squares of side c, stitched 1/4in each side of the diagonal, cut and pressed.
export function sewTriangles(c, finished) {
  const errors = [], d = 0.25 * Math.SQRT2;
  // One half is the triangle beyond the seam; unfolding mirrors it across x - y = d.
  const half = [[d, 0], [c, 0], [c, c - d]], mirror = ([x, y]) => [y + d, x - d];
  const unit = [...half, mirror(half[1])];
  const side = Math.max(...unit.map(p => p[0])) - Math.min(...unit.map(p => p[0]));
  const tall = Math.max(...unit.map(p => p[1])) - Math.min(...unit.map(p => p[1]));
  if (!eq(side, tall)) errors.push('the triangle unit does not come out square');
  if (side < finished + 0.5) errors.push(`the triangle unit comes out ${side.toFixed(3)}in, too small to trim to ${finished + 0.5}in`);
  return errors;
}

// Can the block be sewn with straight seams only? It must split, again and again, along lines that cross no piece.
export function straightSeams(units) {
  if (units.length <= 1) return true;
  for (const [at, size] of [['x', 'w'], ['y', 'h']]) {
    for (const line of new Set(units.map(u => u[at]))) {
      const before = units.filter(u => u[at] + u[size] <= line), after = units.filter(u => u[at] >= line);
      if (before.length && after.length && before.length + after.length === units.length) return straightSeams(before) && straightSeams(after);
    }
  }
  return false;
}

export function verify(spec, claim) {
  const errors = [], fail = m => errors.push(m);
  const needs = []; // every piece the sewing actually consumes: {fabric, w, h}
  const hstNeeds = {};

  for (const [name, block] of Object.entries(spec.blocks)) {
    const cell = spec.blockSize / block.cols;
    if (!onRuler(cell)) fail(`${name}: grid cell ${cell}in cannot be cut with a quilting ruler`);
    const filled = new Set();
    for (const u of block.units) {
      for (let x = u.x; x < u.x + u.w; x++) for (let y = u.y; y < u.y + u.h; y++) {
        if (x < 0 || y < 0 || x >= block.cols || y >= block.rows) fail(`${name}: a unit sticks out of the block at ${x},${y}`);
        if (filled.has(`${x},${y}`)) fail(`${name}: two units overlap at ${x},${y}`);
        filled.add(`${x},${y}`);
      }
      if (Math.min(u.w, u.h) * cell < MIN_FINISHED) fail(`${name}: finished piece under ${MIN_FINISHED}in`);
      if (u.type === 'hst' && u.w !== u.h) fail(`${name}: a triangle square must be square`);
      if (u.type === 'hst' && !['tl', 'tr', 'bl', 'br'].includes(u.corner)) fail(`${name}: triangle square needs a corner`);
      if (u.type === 'geese') {
        const wide = u.point === 'up' || u.point === 'down';
        if (!['up', 'down', 'left', 'right'].includes(u.point)) fail(`${name}: flying geese needs a point direction`);
        if (wide ? u.w !== 2 * u.h : u.h !== 2 * u.w) fail(`${name}: flying geese must be twice as long as tall`);
      }
      if (spec.level === 'Beginner' && !BEGINNER_TYPES.includes(u.type)) fail(`${name}: ${u.type} is not a beginner unit`);
      for (const f of [u.a, u.b].filter(Boolean)) if (!spec.fabrics[f]) fail(`${name}: unknown fabric ${f}`);
    }
    if (filled.size !== block.cols * block.rows) fail(`${name}: block has gaps (${filled.size} of ${block.cols * block.rows} cells filled)`);
    if (block.cols !== block.rows) fail(`${name}: blocks must be square`);
    if (!straightSeams(block.units)) fail(`${name}: cannot be sewn with straight seams`);
  }
  const wide = spec.layout[0].length;
  if (spec.layout.some(r => r.length !== wide)) fail('layout rows have different lengths');
  for (const row of spec.layout) for (const name of row) {
    const block = spec.blocks[name];
    if (!block) { fail(`layout uses a missing block: ${name}`); continue; }
    const cell = spec.blockSize / block.cols;
    for (const u of block.units) {
      const fw = u.w * cell, fh = u.h * cell;
      if (u.type === 'patch') needs.push({ fabric: u.a, w: fw + 0.5, h: fh + 0.5 });
      if (u.type === 'geese') {
        const h = Math.min(fw, fh), w = Math.max(fw, fh);
        needs.push({ fabric: u.a, w: w + 0.5, h: h + 0.5 }, { fabric: u.b, w: h + 0.5, h: h + 0.5 }, { fabric: u.b, w: h + 0.5, h: h + 0.5 });
        sewGoose(w + 0.5, h + 0.5, h + 0.5).forEach(fail);
      }
      if (u.type === 'hst') { const k = `${[u.a, u.b].sort().join('+')}|${fw}`; hstNeeds[k] = (hstNeeds[k] ?? 0) + 1; }
    }
  }

  // Simulate the cuts: every piece needed must come out of what the builder told the customer to cut.
  const stock = {};
  const key = (f, a, b) => `${f}|${Math.min(a, b)}|${Math.max(a, b)}`;
  for (const c of claim.cuts) {
    if (!onRuler(c.w) || !onRuler(c.h)) fail(`cut ${c.w} x ${c.h} is not a ruler measurement`);
    if (c.use !== 'border strip' && c.use !== 'binding strip') stock[key(c.fabric, c.w, c.h)] = (stock[key(c.fabric, c.w, c.h)] ?? 0) + c.count;
  }
  const take = (k, n, what) => { stock[k] = (stock[k] ?? 0) - n; if (stock[k] < 0) { fail(`not enough pieces cut for ${what} (${k})`); stock[k] = 0; } };
  for (const n of needs) take(key(n.fabric, n.w, n.h), 1, 'a unit');
  for (const [k, count] of Object.entries(hstNeeds)) {
    const [pair, size] = k.split('|'), c = +size + 1;
    sewTriangles(c, +size).forEach(fail);
    for (const fabric of pair.split('+')) take(key(fabric, c, c), Math.ceil(count / 2), 'triangle squares');
  }
  for (const [k, left] of Object.entries(stock)) if (left > 1) fail(`customer would cut ${left} spare pieces (${k})`);

  // Sizes, borders, binding.
  let w = wide * spec.blockSize, h = spec.layout.length * spec.blockSize;
  for (const b of spec.borders ?? []) {
    const have = claim.cuts.filter(c => c.use === 'border strip' && c.fabric === b.fabric && eq(c.h, b.width + 0.5)).reduce((n, c) => n + c.count * c.w, 0);
    const needed = 2 * (h + 0.5) + 2 * (w + 2 * b.width + 0.5);
    if (have < needed) fail(`border ${b.fabric}: ${have}in of strip, ${needed}in needed`);
    w += 2 * b.width; h += 2 * b.width;
  }
  const binding = claim.cuts.filter(c => c.use === 'binding strip').reduce((n, c) => n + c.count * c.w, 0);
  if (binding < 2 * (w + h) + 8) fail('not enough binding to go round the quilt');
  if (!eq(claim.size.width, w) || !eq(claim.size.height, h)) fail(`finished size claimed ${claim.size.width} x ${claim.size.height}, sewing gives ${w} x ${h}`);

  // Yardage: lay the claimed pieces out row by row on 40in fabric and require 10% to spare.
  const byFabric = {};
  for (const c of claim.cuts) for (let i = 0; i < c.count; i++) (byFabric[c.fabric] ??= []).push([c.w, c.h]);
  for (const [fabric, pieces] of Object.entries(byFabric)) {
    pieces.sort((a, b) => b[1] - a[1] || b[0] - a[0]);
    let used = 0, row = 0, x = 40;
    for (const [pw, ph] of pieces) {
      if (pw > 40) { fail(`${fabric}: a piece is wider than the fabric`); continue; }
      if (x + pw > 40 || ph !== row) { used += ph; row = ph; x = 0; }
      x += pw;
    }
    const bought = (claim.yardage[fabric] ?? 0) * 36;
    if (bought < used * 1.1) fail(`${fabric}: ${claim.yardage[fabric] ?? 0} yd is not enough (${used}in of cutting plus 10%)`);
  }
  if ((claim.backingYards ?? 0) * 36 < h + 8) fail('not enough backing fabric');
  return { pass: errors.length === 0, errors };
}

// Publishing gate. Owner decision 2026-12-16: computer proof is enough, no sewing test required.
// What still blocks: a failed check, a unit type this checker cannot simulate, or a picture nobody has reviewed.
export const NOT_SEWN = 'Checked by computer. This quilt has not been sewn.';
const SIMULATED = ['patch', 'hst', 'geese'];

export function publishable(spec, result, { pictureOk = false } = {}) {
  const types = Object.values(spec.blocks).flatMap(b => b.units.map(u => u.type));
  const reasons = [];
  if (!result.pass) reasons.push('the check failed');
  if (types.some(t => !SIMULATED.includes(t))) reasons.push('it uses a piece the checker cannot simulate');
  if (!pictureOk) reasons.push('the picture has not been reviewed');
  // The label goes on the listing and in the PDF. There is no option to leave it off.
  return { ok: reasons.length === 0, reasons, label: NOT_SEWN };
}
