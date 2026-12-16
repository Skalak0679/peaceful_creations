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

// Wide view: one near cross to the left, two far off on a ridge with a low sun between them.
const threeCrosses = (fabrics, name) => ({
  name, level: 'Confident beginner', scripture: 'Luke 23:33', cols: 30, rows: 24, cell: 2, fabrics,
  inspiration: 'Three crosses, seen from below the hill, under a banded sky',
  paint: (x, y) => {
    if (cross(x, y, 8, 3, 21, 8, 5)) return 'cross';
    if (inRect(x, y, 19, 9, 20, 16) || inRect(x, y, 18, 11, 21, 12) || inRect(x, y, 26, 11, 27, 16) || inRect(x, y, 25, 12, 28, 13)) return 'cross';
    if (inPoly(x, y, [[0, 20], [2, 18], [12, 18], [16, 22], [30, 22], [30, 24], [0, 24]])) return 'hillLow';
    if (inPoly(x, y, [[0, 19], [12, 19], [15, 16], [28, 16], [30, 18], [30, 24], [0, 24]])) return 'hill';
    if (inPoly(x, y, [[18, 16], [18, 13], [21, 10], [25, 10], [28, 13], [28, 16]])) return 'sun';
    return y < 4 ? 'dark' : y < 7 ? 'deep' : y < 10 ? 'mid' : y < 13 ? 'light' : 'glow';
  },
  borders: [{ fabric: 'cross', width: 1.5 }, { fabric: 'dark', width: 3 }], binding: 'cross'
});

export const designs = [
  { file: 'morning-star-cross', name: 'Morning Star Cross', level: 'Intermediate', scripture: 'Revelation 22:16', cols: 24, rows: 30, cell: 2,
    inspiration: 'A cross with a star at its heart, on a background that deepens to the corners',
    fabrics: fab({ pearl: ['Pearl', '#eef0ea'], sky: ['Mist blue', '#b9cfd9'], sea: ['Sea glass', '#6fa3a8'], teal: ['Teal', '#2f7478'], deep: ['Deep teal', '#17474f'], stone: ['Warm stone', '#8d8176'], white: ['Snow', '#fbfaf5'] }),
    paint: (x, y) => cross(x, y, 12, 3, 27, 11, 9) ? 'stone' : rings(Math.abs(x - 12) + Math.abs(y - 11) * 0.999, 0, 6, ['pearl', 'sky', 'sea', 'teal', 'deep']),
    extra: star(10, 9, 'deep'), borders: [{ fabric: 'stone', width: 1.5 }, { fabric: 'deep', width: 4 }], binding: 'stone' },

  { file: 'calvary-evening', ...threeCrosses(fab({ glow: ['Candle', '#f4ead0'], light: ['Morning blue', '#9fc0dd'], mid: ['Blue', '#5683b5'], deep: ['Twilight', '#2e548a'], dark: ['Midnight', '#152a4e'], cross: ['Ebony', '#14110f'], sun: ['Harvest moon', '#e2a93b'], hill: ['Moss', '#4c6a38'], hillLow: ['Pine', '#2c4327'], }), 'Calvary at Evening') },
  { file: 'calvary-sunrise', ...threeCrosses(fab({ glow: ['Cream', '#fdf0c4'], light: ['Butter', '#f8cd62'], mid: ['Marigold', '#ee9433'], deep: ['Ember', '#c9502a'], dark: ['Garnet', '#7c2420'], cross: ['Walnut', '#3a2114'], sun: ['Rising sun', '#ee8a24'], hill: ['Cocoa', '#4a2c1c'], hillLow: ['Coffee', '#2c1a12'], }), 'Calvary at Sunrise') },

  { file: 'the-word-cross', name: 'The Word Cross', level: 'Confident beginner', scripture: 'John 1:1', cols: 30, rows: 24, cell: 2,
    inspiration: 'A cross beside three lines of scripture, cut from a word print the quilter loves',
    fabrics: fab({ cream: ['Cream', '#f1e7d0'], words: ['Your favorite word print', '#5a3018'], frame: ['Chocolate', '#2f170c'], gold: ['Old gold', '#b98a2e'] }),
    paint: (x, y) => {
      if (cross(x, y, 8, 3, 21, 9, 6, 2)) return 'words';
      if (cross(x, y, 8, 2, 22, 9, 7, 3)) return 'frame';
      for (const [top, right] of [[4, 28], [10, 25], [16, 27]]) {
        if (inRect(x, y, 17, top, right, top + 3)) return 'words';
        if (inRect(x, y, 17, top + 3, right, top + 4)) return 'gold';
      }
      return 'cream';
    },
    borders: [{ fabric: 'gold', width: 1 }, { fabric: 'frame', width: 3 }], binding: 'frame' },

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

  { file: 'descending-dove', name: 'Descending Dove', level: 'Intermediate', scripture: 'Matthew 3:16', cols: 24, rows: 30, cell: 2,
    inspiration: 'A dove coming down in shafts of light over moving water',
    fabrics: fab({ white: ['Snow', '#fdfcf8'], gold: ['Gold', '#d99b2b'], sky: ['Sky blue', '#5b93c7'], pale: ['Pale blue', '#a9cbe6'], water: ['River blue', '#2c6a8f'], deep: ['Deep river', '#163f63'] }),
    paint: (x, y) => {
      const m = 12 - Math.abs(x - 12); // mirror, so both wings match
      if (inPoly(x, y, [[9, 4], [15, 4], [13, 8], [14, 11], [14, 17], [13, 19], [13, 21], [12, 22], [11, 21], [11, 19], [10, 17], [10, 11], [11, 8]])) return 'white';
      if (inPoly(m, y, [[11, 11], [6, 6], [2, 6], [2, 9], [4, 11], [3, 11], [5, 13], [4, 13], [7, 16], [11, 16]])) return 'white';
      if (inPoly(x, y, [[11, 21], [13, 21], [12, 23]])) return 'gold';
      if (y >= 24) return Math.floor((y + Math.abs((x % 4) - 2)) / 2) % 2 ? 'water' : 'deep';
      return sector(x, y, 12, -5, 36) % 2 ? 'pale' : 'sky';
    },
    borders: [{ fabric: 'gold', width: 1 }, { fabric: 'deep', width: 3.5 }], binding: 'gold' },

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

  { file: 'good-shepherd', name: 'The Good Shepherd', level: 'Intermediate', scripture: 'John 10:11', cols: 30, rows: 24, cell: 2,
    inspiration: 'A shepherd with a crook and one lamb, at the end of the day',
    fabrics: fab({ rose: ['Evening rose', '#c96f6a'], peach: ['Peach', '#eaa574'], honey: ['Honey', '#f3cd85'], dusk: ['Dusk violet', '#6d5a8c'], robe: ['Indigo', '#232c5c'], staff: ['Walnut', '#4a2a16'], fleece: ['Fleece', '#fbf8ee'], face: ['Charcoal', '#2b2830'], field: ['Meadow', '#5d7b3c'], shade: ['Deep meadow', '#38532a'] }),
    paint: (x, y) => {
      // lamb, facing the shepherd
      if (inPoly(x, y, [[17, 14], [19, 13], [20, 15], [20, 17], [18, 17], [16, 15]])) return 'face';
      if (inPoly(x, y, [[19, 16], [21, 14], [25, 14], [27, 16], [27, 18], [25, 20], [21, 20], [19, 18]])) return 'fleece';
      if (inRect(x, y, 21, 20, 22, 22) || inRect(x, y, 24, 20, 25, 22)) return 'face';
      // shepherd and crook
      if (inRect(x, y, 13, 4, 14, 22) || inRect(x, y, 14, 3, 16, 4) || inRect(x, y, 15, 4, 17, 5) || inRect(x, y, 16, 5, 17, 7)) return 'staff';
      if (Math.hypot(x - 8, y - 6) < 2.3) return 'robe';
      if (inPoly(x, y, [[7, 8], [10, 8], [13, 11], [13, 13], [11, 13], [12, 21], [4, 21], [6, 11]])) return 'robe';
      if (inPoly(x, y, [[0, 20], [10, 20], [13, 23], [30, 21], [30, 24], [0, 24]])) return 'shade';
      if (inPoly(x, y, [[0, 19], [16, 19], [20, 17], [30, 17], [30, 24], [0, 24]])) return 'field';
      return y < 5 ? 'dusk' : y < 9 ? 'rose' : y < 13 ? 'peach' : 'honey';
    },
    borders: [{ fabric: 'staff', width: 1 }, { fabric: 'robe', width: 3 }], binding: 'staff' }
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
