// Pattern builder: turns a pattern spec into cut list, yardage, sizes and a preview picture.
// Every number a customer reads must come from here. verify.mjs re-derives them and must NOT import this file.
// Units: patch (any rectangle), hst (half-square triangle), geese (flying geese, stitch-and-flip).

export const SEAM = 0.25;
export const WOF = 40; // usable width of quilting cotton, inches
const up8 = yards => Math.ceil(yards * 8 - 1e-9) / 8;

export function cellSize(spec, block) { return spec.blockSize / block.cols; }

export function eachUnit(spec, fn) {
  for (const row of spec.layout) for (const name of row) {
    const block = spec.blocks[name];
    for (const u of block.units) fn(u, cellSize(spec, block), name);
  }
}

export function finishedSize(spec) {
  const borders = (spec.borders ?? []).reduce((n, b) => n + b.width, 0);
  return { width: spec.layout[0].length * spec.blockSize + 2 * borders, height: spec.layout.length * spec.blockSize + 2 * borders };
}

export function cutList(spec) {
  const cuts = new Map();
  const add = (fabric, w, h, count, use) => {
    const key = [fabric, w, h, use].join('|');
    const c = cuts.get(key) ?? { fabric, w, h, count: 0, use };
    c.count += count; cuts.set(key, c);
  };
  const hst = new Map();
  eachUnit(spec, (u, cell) => {
    const w = u.w * cell, h = u.h * cell;
    if (u.type === 'patch') add(u.a, w + 2 * SEAM, h + 2 * SEAM, 1, 'patch');
    else if (u.type === 'hst') {
      const key = [[u.a, u.b].sort().join('+'), w].join('|');
      hst.set(key, (hst.get(key) ?? 0) + 1);
    } else if (u.type === 'geese') {
      const long = Math.max(w, h), short = Math.min(w, h);
      add(u.a, long + 2 * SEAM, short + 2 * SEAM, 1, 'goose');
      add(u.b, short + 2 * SEAM, short + 2 * SEAM, 2, 'goose corner');
    } else throw new Error(`unknown unit type: ${u.type}`);
  });
  // Half-square triangles: one square of each fabric makes two units. Cut 1in over finished, then trim.
  for (const [key, n] of hst) {
    const [pair, size] = key.split('|');
    for (const fabric of pair.split('+')) add(fabric, +size + 1, +size + 1, Math.ceil(n / 2), 'triangle square');
  }
  // Borders and binding are cut across the fabric width and joined.
  let { width, height } = { width: spec.layout[0].length * spec.blockSize, height: spec.layout.length * spec.blockSize };
  for (const b of spec.borders ?? []) {
    const total = 2 * height + 2 * (width + 2 * b.width) + 8;
    add(b.fabric, WOF, b.width + 2 * SEAM, Math.ceil(total / (WOF - 2)), 'border strip');
    width += 2 * b.width; height += 2 * b.width;
  }
  add(spec.binding, WOF, 2.5, Math.ceil((2 * (width + height) + 10) / (WOF - 2)), 'binding strip');
  return [...cuts.values()];
}

export function yardage(spec, cuts = cutList(spec)) {
  const inches = {};
  for (const c of cuts) {
    // Turn each piece the way that wastes less length.
    const options = [[c.w, c.h], [c.h, c.w]].filter(([w]) => w <= WOF).map(([w, h]) => Math.ceil(c.count / Math.floor(WOF / w)) * h);
    inches[c.fabric] = (inches[c.fabric] ?? 0) + Math.min(...options);
  }
  return Object.fromEntries(Object.entries(inches).map(([f, n]) => [f, up8(n * 1.15 / 36)])); // 15% allowance for mistakes and squaring
}

export function build(spec) {
  const cuts = cutList(spec), size = finishedSize(spec);
  const backingLength = size.width + 8 <= WOF + 2 ? size.height + 8 : 2 * (size.height + 8);
  return { name: spec.name, size, cuts, yardage: yardage(spec, cuts), backingYards: up8(backingLength / 36), batting: { width: size.width + 8, height: size.height + 8 } };
}

// Preview picture drawn from the same spec, so what the customer sees is what the numbers describe.
export function svg(spec) {
  const { width, height } = finishedSize(spec), col = f => spec.fabrics[f].color, out = [];
  const poly = (pts, f) => out.push(`<polygon points="${pts.map(p => p.join(',')).join(' ')}" fill="${col(f)}" stroke="#0004" stroke-width="0.06"/>`);
  let o = 0;
  for (const b of [...(spec.borders ?? [])].reverse()) { poly([[o, o], [width - o, o], [width - o, height - o], [o, height - o]], b.fabric); o += b.width; }
  spec.layout.forEach((row, r) => row.forEach((name, c) => {
    const block = spec.blocks[name], cell = cellSize(spec, block);
    for (const u of block.units) {
      const x = o + c * spec.blockSize + u.x * cell, y = o + r * spec.blockSize + u.y * cell, w = u.w * cell, h = u.h * cell;
      const tl = [x, y], tr = [x + w, y], br = [x + w, y + h], bl = [x, y + h];
      if (u.type === 'patch') poly([tl, tr, br, bl], u.a);
      if (u.type === 'hst') {
        const half = { tl: [[tl, tr, bl], [tr, br, bl]], br: [[tr, br, bl], [tl, tr, bl]], tr: [[tl, tr, br], [tl, br, bl]], bl: [[tl, br, bl], [tl, tr, br]] }[u.corner];
        poly(half[0], u.a); poly(half[1], u.b);
      }
      if (u.type === 'geese') {
        poly([tl, tr, br, bl], u.b);
        poly({ up: [bl, br, [x + w / 2, y]], down: [tl, tr, [x + w / 2, y + h]], left: [tr, br, [x, y + h / 2]], right: [tl, bl, [x + w, y + h / 2]] }[u.point], u.a);
      }
    }
  }));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width * 14}" height="${height * 14}">${out.join('')}</svg>`;
}
