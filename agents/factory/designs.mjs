// Original picture quilts. Each design paints a colour for any point on a grid of squares; this turns the painting into
// squares and half-square triangles, grouped into 6 x 6 blocks that sew with straight seams.
// Inspired by themes the owner likes (cross, light, dove, hill). No design copies another quilt's arrangement or art.
//   node agents/factory/designs.mjs [previewFolder]
import fs from 'node:fs';
import path from 'node:path';
import { build, svg } from './build.mjs';
import { verify } from './verify.mjs';

const N = 6; // squares along one side of a block
const fab = o => Object.fromEntries(Object.entries(o).map(([k, [label, color]]) => [k, { label, color }]));

// ---- shape helpers (coordinates in squares, y downwards) ----
const inRect = (x, y, x0, y0, x1, y1) => x >= x0 && x < x1 && y >= y0 && y < y1;
const inPoly = (x, y, pts) => {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
};
const cross = (x, y, cx, top, bottom, armY, armHalf, half = 1) =>
  inRect(x, y, cx - half, top, cx + half, bottom) || inRect(x, y, cx - armHalf, armY - half, cx + armHalf, armY + half);
const sector = (x, y, cx, cy, n, turn = 0) => Math.floor((((Math.atan2(y - cy, x - cx) / (2 * Math.PI)) + 1 + turn) % 1) * n);
const rings = (d, start, width, list) => list[Math.max(0, Math.min(list.length - 1, Math.floor((d - start) / width)))];

// Sawtooth star, 4 x 4 squares, placed with its corner at (x, y).
const star = (x0, y0, a) => [[1, 0, 'bl'], [2, 0, 'br'], [0, 1, 'tr'], [0, 2, 'br'], [3, 1, 'tl'], [3, 2, 'bl'], [1, 3, 'tl'], [2, 3, 'tr']]
  .map(([x, y, corner]) => ({ x: x0 + x, y: y0 + y, a, corner }))
  .concat([[1, 1], [2, 1], [1, 2], [2, 2]].map(([x, y]) => ({ x: x0 + x, y: y0 + y, a })));

const threeCrosses = (fabrics, name) => ({
  name, level: 'Confident beginner', scripture: 'Luke 23:33', cols: 24, rows: 30, cell: 2, fabrics,
  inspiration: 'Three crosses on a hill under a graded sky',
  paint: (x, y) => {
    if (cross(x, y, 12, 8, 24, 11, 4) || cross(x, y, 5, 14, 24, 16, 3) || cross(x, y, 19, 14, 24, 16, 3)) return 'cross';
    if (inPoly(x, y, [[0, 27], [6, 21], [18, 21], [24, 27], [24, 30], [0, 30]])) return y > 25 ? 'hillLow' : 'hill';
    return rings(Math.abs(x - 12) + Math.abs(y - 13), 0, 5, ['glow', 'light', 'mid', 'deep', 'dark']);
  },
  extra: star(1, 1, 'star'),
  borders: [{ fabric: 'cross', width: 1.5 }, { fabric: 'dark', width: 4 }], binding: 'cross'
});

export const designs = [
  { file: 'morning-star-cross', name: 'Morning Star Cross', level: 'Intermediate', scripture: 'Revelation 22:16', cols: 24, rows: 30, cell: 2,
    inspiration: 'A cross with a star at its heart, on a background that deepens to the corners',
    fabrics: fab({ pearl: ['Pearl', '#eef0ea'], sky: ['Mist blue', '#b9cfd9'], sea: ['Sea glass', '#6fa3a8'], teal: ['Teal', '#2f7478'], deep: ['Deep teal', '#17474f'], stone: ['Warm stone', '#8d8176'], white: ['Snow', '#fbfaf5'] }),
    paint: (x, y) => cross(x, y, 12, 3, 27, 11, 9) ? 'stone' : rings(Math.abs(x - 12) + Math.abs(y - 11) * 0.999, 0, 6, ['pearl', 'sky', 'sea', 'teal', 'deep']),
    extra: star(10, 9, 'deep'), borders: [{ fabric: 'stone', width: 1.5 }, { fabric: 'deep', width: 4 }], binding: 'stone' },

  { file: 'calvary-evening', ...threeCrosses(fab({ glow: ['Candle', '#f4ead0'], light: ['Morning blue', '#9fc0dd'], mid: ['Blue', '#5683b5'], deep: ['Twilight', '#2e548a'], dark: ['Midnight', '#152a4e'], cross: ['Ebony', '#14110f'], hill: ['Moss', '#4c6a38'], hillLow: ['Pine', '#2c4327'], star: ['Snow', '#fbfaf5'] }), 'Calvary at Evening') },
  { file: 'calvary-sunrise', ...threeCrosses(fab({ glow: ['Cream', '#fdf0c4'], light: ['Butter', '#f8cd62'], mid: ['Marigold', '#ee9433'], deep: ['Ember', '#c9502a'], dark: ['Garnet', '#7c2420'], cross: ['Walnut', '#3a2114'], hill: ['Cocoa', '#4a2c1c'], hillLow: ['Coffee', '#2c1a12'], star: ['Snow', '#fff8e6'] }), 'Calvary at Sunrise') },

  { file: 'the-word-cross', name: 'The Word Cross', level: 'Confident beginner', scripture: 'John 1:1', cols: 24, rows: 30, cell: 2,
    inspiration: 'A framed cross cut from a fabric printed with words the quilter loves',
    fabrics: fab({ cream: ['Cream', '#f1e7d0'], words: ['Your favorite word print', '#5a3018'], frame: ['Chocolate', '#2f170c'], gold: ['Old gold', '#b98a2e'] }),
    paint: (x, y) => {
      if (cross(x, y, 12, 3, 27, 11, 9, 2)) return 'words';
      if (cross(x, y, 12, 2, 28, 11, 10, 3)) return 'frame';
      for (const [cx, cy] of [[4, 4], [20, 4], [4, 22], [20, 22]]) if (Math.abs(x - cx) + Math.abs(y - cy) < 2) return 'gold';
      return 'cream';
    },
    borders: [{ fabric: 'gold', width: 1 }, { fabric: 'frame', width: 3.5 }], binding: 'frame' },

  { file: 'christmas-glory', name: 'Christmas Glory Cross', level: 'Intermediate', scripture: 'Luke 2:14', cols: 24, rows: 30, cell: 2,
    inspiration: 'A holiday cross in evergreen and berry red with four small stars',
    fabrics: fab({ snow: ['Snow', '#f8f5ee'], berry: ['Berry red', '#a3182a'], pine: ['Evergreen', '#1f4d33'], holly: ['Holiday floral', '#c8343c'], gold: ['Gold', '#c59a3a'] }),
    paint: (x, y) => {
      if (cross(x, y, 12, 4, 26, 12, 8, 1)) return 'holly';
      if (cross(x, y, 12, 3, 27, 12, 9, 2)) return 'pine';
      const d = Math.abs(x - 12) + Math.abs(y - 12);
      return d >= 9 && d < 11 ? 'berry' : 'snow';
    },
    extra: [...star(1, 1, 'gold'), ...star(19, 1, 'gold'), ...star(1, 25, 'gold'), ...star(19, 25, 'gold')],
    borders: [{ fabric: 'pine', width: 1 }, { fabric: 'berry', width: 4 }], binding: 'pine' },

  { file: 'cathedral-light', name: 'Cathedral Light', level: 'Intermediate', scripture: 'John 8:12', cols: 30, rows: 36, cell: 2,
    inspiration: 'Jewel coloured light spreading out from a white cross',
    fabrics: fab({ white: ['Snow', '#fbfaf5'], lead: ['Charcoal', '#23222a'], ruby: ['Ruby', '#b23a48'], amber: ['Amber', '#d98a2b'], sun: ['Sunflower', '#edc948'], leaf: ['Leaf', '#4f9461'], lake: ['Lake blue', '#2f78a8'], violet: ['Violet', '#6b55a0'] }),
    paint: (x, y) => {
      if (cross(x, y, 15, 6, 30, 14, 8)) return 'white';
      if (cross(x, y, 15, 5, 31, 14, 9, 2)) return 'lead';
      return ['ruby', 'amber', 'sun', 'leaf', 'lake', 'violet'][sector(x, y, 15, 14, 12) % 6];
    },
    borders: [{ fabric: 'lead', width: 2 }], binding: 'lead' },

  { file: 'golden-radiance', name: 'Golden Radiance', level: 'Intermediate', scripture: 'Matthew 17:2', cols: 24, rows: 36, cell: 2,
    inspiration: 'Eight beams of gold and ivory meeting behind a golden cross',
    fabrics: fab({ ivory: ['Ivory', '#f4efe0'], silver: ['Silver grey', '#cfccc2'], honey: ['Honey', '#dcae4a'], gold: ['Deep gold', '#a8741c'] }),
    paint: (x, y) => {
      if (cross(x, y, 12, 4, 32, 12, 9)) return 'gold';
      if (Math.hypot(x - 12, y - 12) < 4) return 'ivory';
      return ['honey', 'ivory', 'silver', 'ivory'][sector(x, y, 12, 12, 24, 0.02) % 4];
    },
    borders: [{ fabric: 'gold', width: 2.5 }], binding: 'gold' },

  { file: 'dove-and-word', name: 'Dove and the Word', level: 'Intermediate', scripture: 'Psalm 119:105', cols: 30, rows: 36, cell: 2,
    inspiration: 'A white dove with an olive sprig above an open book, in sunrise light',
    fabrics: fab({ white: ['Snow', '#fdfcf8'], sun: ['Sunshine', '#f7d558'], orange: ['Tangerine', '#ec9436'], violet: ['Violet', '#76569f'], navy: ['Deep navy', '#1d3461'], page: ['Parchment', '#efe0bb'], leather: ['Leather brown', '#6b3f22'], leaf: ['Olive leaf', '#4f7d3a'], red: ['Ribbon red', '#b4202c'], shade: ['Dove grey', '#c9ced6'] }),
    paint: (x, y) => {
      // open book with a cross on the right-hand page
      if (inRect(x, y, 14, 24, 16, 35)) return 'red';
      if (cross(x, y, 20, 24, 30, 26, 2)) return 'leather';
      if (inPoly(x, y, [[5, 23], [14, 23], [15, 24], [16, 23], [25, 23], [27, 31], [16, 31], [15, 32], [14, 31], [3, 31]])) return 'page';
      if (inPoly(x, y, [[4, 22], [26, 22], [29, 33], [1, 33]])) return 'leather';
      // dove, flying right
      if (inPoly(x, y, [[18, 9], [20, 8], [22, 9], [22, 10], [24, 11], [21, 12], [19, 15], [12, 17], [9, 15], [4, 18], [6, 14], [4, 12], [10, 12], [13, 13], [16, 12]])) return (x >= 20 && x < 21 && y >= 9 && y < 10) ? 'navy' : 'white';
      if (inPoly(x, y, [[16, 13], [12, 10], [6, 2], [11, 3], [14, 5], [18, 8], [19, 11]])) return 'white';
      if (inPoly(x, y, [[13, 16], [15, 20], [18, 20], [19, 15]])) return 'shade';
      if (inRect(x, y, 24, 11, 28, 12) || inPoly(x, y, [[25, 11], [27, 9], [28, 10], [26, 12]]) || inPoly(x, y, [[26, 12], [29, 13], [28, 14]])) return 'leaf';
      if (y >= 33) return 'navy';
      const d = Math.hypot(x - 15, y - 14);
      if (d < 9) return 'sun';
      if (d < 14) return 'orange';
      return y > 26 ? 'navy' : 'violet';
    },
    borders: [{ fabric: 'violet', width: 2 }], binding: 'navy' },

  { file: 'spirit-fire-cross', name: 'Spirit Fire Cross', level: 'Intermediate', scripture: 'Acts 2:3', cols: 24, rows: 30, cell: 2,
    inspiration: 'A red cross rising out of flames against a cream sky',
    fabrics: fab({ cream: ['Cream', '#f5efdf'], red: ['Scarlet', '#a91d22'], wine: ['Wine', '#571230'], orange: ['Flame orange', '#e8701d'], gold: ['Flame gold', '#f4b62c'], teal: ['Deep water', '#1f4e68'] }),
    paint: (x, y) => {
      if (cross(x, y, 12, 3, 30, 11, 9, 2)) return (x >= 12) ? 'wine' : 'red';
      if (y >= 27) return 'teal';
      const flame = (pts) => inPoly(x, y, pts);
      if (flame([[4, 27], [6, 23], [5, 19], [9, 22], [9, 15], [12, 19], [15, 15], [15, 22], [19, 19], [18, 23], [20, 27]])) return 'gold';
      if (flame([[0, 27], [0, 18], [4, 22], [4, 14], [8, 18], [7, 9], [11, 13], [12, 6], [13, 13], [17, 9], [16, 18], [20, 14], [20, 22], [24, 18], [24, 27]])) return 'orange';
      return 'cream';
    },
    borders: [{ fabric: 'red', width: 1 }, { fabric: 'orange', width: 3 }], binding: 'wine' },

  { file: 'come-unto-me', name: 'Come Unto Me', level: 'Intermediate', scripture: 'Matthew 11:28', cols: 30, rows: 36, cell: 2,
    inspiration: 'A figure with open arms on a hill, with beams of blue light behind',
    fabrics: fab({ pale: ['Ice blue', '#cfeaf4'], aqua: ['Aqua', '#46b4cc'], blue: ['Sapphire', '#1f6fbf'], royal: ['Royal', '#174a94'], night: ['Night', '#0b1226'], navy: ['Navy', '#14244a'] }),
    paint: (x, y) => {
      if (Math.hypot(x - 15, y - 11) < 2.6 || inRect(x, y, 14, 13, 16, 16)) return 'night'; // head and neck
      if (inPoly(x, y, [[12, 15], [18, 15], [23, 17], [27, 14], [28, 17], [20, 21], [22, 30], [8, 30], [10, 21], [2, 17], [3, 14], [7, 17]])) return 'night';
      if (inPoly(x, y, [[0, 33], [8, 28], [22, 28], [30, 33], [30, 36], [0, 36]])) return y > 32 ? 'night' : 'navy';
      return ['pale', 'blue', 'aqua', 'royal'][sector(x, y, 15, 17, 20, 0.025) % 4];
    },
    borders: [{ fabric: 'aqua', width: 1 }, { fabric: 'navy', width: 3 }], binding: 'navy' }
];

// ---- painting -> pieces ----
function squareAt(d, x, y) {
  const at = (dx, dy) => d.paint(x + dx, y + dy);
  const t = at(0.5, 0.17), r = at(0.83, 0.5), b = at(0.5, 0.83), l = at(0.17, 0.5);
  if (t === l && b === r && t !== b) return { a: t, b, corner: 'tl' };
  if (t === r && b === l && t !== b) return { a: t, b, corner: 'tr' };
  const all = [t, r, b, l];
  return { a: all.sort((p, q) => all.filter(c => c === q).length - all.filter(c => c === p).length)[0] };
}

// Fewest pieces for a block that still sews with straight seams.
function pieces(grid, x0, y0, x1, y1, memo = new Map()) {
  const key = `${x0},${y0},${x1},${y1}`;
  if (memo.has(key)) return memo.get(key);
  const cells = [];
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) cells.push(grid[y][x]);
  let best;
  if (cells.every(c => !c.corner && c.a === cells[0].a)) best = [{ type: 'patch', x: x0, y: y0, w: x1 - x0, h: y1 - y0, a: cells[0].a }];
  else if (cells.length === 1) best = [{ type: 'hst', x: x0, y: y0, w: 1, h: 1, ...cells[0] }];
  else {
    const tries = [];
    for (let x = x0 + 1; x < x1; x++) tries.push(() => [...pieces(grid, x0, y0, x, y1, memo), ...pieces(grid, x, y0, x1, y1, memo)]);
    for (let y = y0 + 1; y < y1; y++) tries.push(() => [...pieces(grid, x0, y0, x1, y, memo), ...pieces(grid, x0, y, x1, y1, memo)]);
    for (const t of tries) { const got = t(); if (!best || got.length < best.length) best = got; }
  }
  memo.set(key, best);
  return best;
}

export function toSpec(d) {
  const grid = Array.from({ length: d.rows }, (_, y) => Array.from({ length: d.cols }, (_, x) => squareAt(d, x, y)));
  for (const e of d.extra ?? []) {
    const behind = d.paint(e.x + 0.5, e.y + 0.5);
    grid[e.y][e.x] = e.corner ? { a: e.a, b: behind, corner: e.corner } : { a: e.a };
  }
  const blocks = {}, seen = new Map(), layout = [];
  for (let by = 0; by < d.rows / N; by++) {
    const row = [];
    for (let bx = 0; bx < d.cols / N; bx++) {
      const cut = grid.slice(by * N, by * N + N).map(r => r.slice(bx * N, bx * N + N));
      const key = JSON.stringify(cut);
      if (!seen.has(key)) {
        const name = `block ${seen.size + 1}`;
        seen.set(key, name);
        blocks[name] = { cols: N, rows: N, units: pieces(cut, 0, 0, N, N) };
      }
      row.push(seen.get(key));
    }
    layout.push(row);
  }
  const used = new Set([...Object.values(blocks).flatMap(b => b.units.flatMap(u => [u.a, u.b])), ...d.borders.map(b => b.fabric), d.binding].filter(Boolean));
  return { name: d.name, level: d.level, scripture: d.scripture, inspiration: d.inspiration, blockSize: N * d.cell,
    fabrics: Object.fromEntries(Object.entries(d.fabrics).filter(([k]) => used.has(k))), blocks, layout, borders: d.borders, binding: d.binding };
}

const out = process.argv[2];
if (out && process.argv[1].endsWith('designs.mjs')) {
  fs.mkdirSync(out, { recursive: true });
  const cards = [];
  for (const d of designs) {
    const spec = toSpec(d), claim = build(spec), result = verify(spec, claim);
    fs.writeFileSync(new URL(`./patterns/${d.file}.json`, import.meta.url), JSON.stringify(spec) + '\n');
    fs.writeFileSync(path.join(out, `${d.file}.svg`), svg(spec));
    const seams = Object.values(spec.layout.flat()).reduce((n, name) => n + spec.blocks[name].units.length, 0);
    const yards = Object.entries(claim.yardage).map(([f, y]) => `${spec.fabrics[f].label} ${y}`).join(', ');
    console.log(`${result.pass ? 'PASS' : 'FAIL'} ${d.name}: ${claim.size.width} x ${claim.size.height} in, ${seams} pieces in ${spec.layout.flat().length} blocks ${result.errors.slice(0, 3).join('; ')}`);
    cards.push(`<figure>${svg(spec).replace(/width="[\d.]+" height="[\d.]+"/, '')}<figcaption><b>${spec.name}</b><br>${claim.size.width}" x ${claim.size.height}" &middot; ${spec.level} &middot; ${spec.scripture}<br><small>${result.pass ? 'Passed the computer check' : 'FAILED the check'} &middot; yards: ${yards}</small></figcaption></figure>`);
  }
  fs.writeFileSync(path.join(out, 'design-sheet.html'), `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Peaceful Creations: design drafts</title><style>body{font:15px/1.4 system-ui,sans-serif;background:#efe8da;color:#141a42;margin:24px}main{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:22px}figure{margin:0;background:#fff;padding:12px;border-radius:8px}svg{width:100%;height:auto;display:block;margin-bottom:8px}small{color:#555}</style><h1>Design drafts</h1><p>Original interpretations. Drawn from the same numbers the checker proves. Not sewn, not yet for sale.</p><main>${cards.join('')}</main>`);
}
