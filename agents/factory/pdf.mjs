// PDF builder: a customer's pattern from a spec. Every number comes from build.mjs, and the pattern must pass verify.mjs.
//   node agents/factory/pdf.mjs <outFolder> <spec.json> [<spec.json> ...]
// Printing uses headless Chrome or Edge (set CHROME_PATH on other machines).
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build, svg, cellSize, eachUnit, SEAM, WOF } from './build.mjs';
import { verify, publishable } from './verify.mjs';

const frac = n => { const w = Math.floor(n), e = Math.round((n - w) * 8), f = ['', '⅛', '¼', '⅜', '½', '⅝', '¾', '⅞'][e]; return f ? `${w || ''}${f}` : `${w}`; };
const inch = n => `${frac(n)}″`;
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

// Straight-seam assembly order: split the block again and again, then sew the splits back together from the smallest.
export function sewingSteps(units) {
  const num = new Map([...units].sort((a, b) => a.y - b.y || a.x - b.x).map((u, i) => [u, i + 1]));
  const steps = [];
  let section = 0;
  const lines = (list, at, size) => [...new Set(list.map(u => u[at]))].sort((a, b) => a - b).slice(1)
    .filter(l => list.every(u => u[at] + u[size] <= l || u[at] >= l));
  function join(list) {
    if (list.length === 1) return `piece ${num.get(list[0])}`;
    for (const [at, size, dir] of [['y', 'h', 'top to bottom'], ['x', 'w', 'left to right']]) {
      const cuts = lines(list, at, size);
      if (!cuts.length) continue;
      const edges = [-Infinity, ...cuts, Infinity];
      const parts = edges.slice(1).map((e, i) => join(list.filter(u => u[at] >= edges[i] && u[at] < e)));
      const label = `section ${LETTERS[section % 26]}${section >= 26 ? Math.floor(section / 26) : ''}`;
      section++;
      steps.push({ parts, dir, label });
      return label;
    }
    throw new Error('block cannot be sewn with straight seams');
  }
  join(units);
  return { num, steps };
}

const strips = (n, h) => `${n} strip${n === 1 ? '' : 's'} ${inch(h)} wide`;

export function patternHtml(spec) {
  const claim = build(spec), result = verify(spec, claim), gate = publishable(spec, result, { pictureOk: true });
  if (!gate.ok) throw new Error(`${spec.name} cannot be published: ${gate.reasons.join('; ')} ${result.errors.join('; ')}`);

  // Fabric letters and piece codes.
  const fabricKeys = Object.keys(spec.fabrics);
  const letter = f => LETTERS[fabricKeys.indexOf(f)];
  const name = f => esc(spec.fabrics[f].label);
  const codes = new Map(), counter = {};
  const pieceCuts = claim.cuts.filter(c => c.use === 'patch').sort((a, b) => letter(a.fabric).localeCompare(letter(b.fabric)) || b.w * b.h - a.w * a.h);
  for (const c of pieceCuts) codes.set(`${c.fabric}|${c.w}|${c.h}`, `${letter(c.fabric)}${counter[c.fabric] = (counter[c.fabric] ?? 0) + 1}`);

  const triangles = new Map();
  eachUnit(spec, (u, cell) => {
    if (u.type === 'geese') throw new Error('the PDF builder has no flying geese instructions yet');
    if (u.type !== 'hst') return;
    const key = `${[u.a, u.b].sort().join('+')}|${u.w * cell}`;
    const t = triangles.get(key) ?? { fabrics: [u.a, u.b].sort(), size: u.w * cell, need: 0, code: `T${triangles.size + 1}` };
    t.need++; triangles.set(key, t);
  });
  const codeFor = (u, cell) => u.type === 'hst' ? triangles.get(`${[u.a, u.b].sort().join('+')}|${u.w * cell}`).code
    : codes.get(`${u.a}|${Math.max(u.w, u.h) * cell + 2 * SEAM}|${Math.min(u.w, u.h) * cell + 2 * SEAM}`);

  const blockNames = [...new Set(spec.layout.flat())];
  const times = n => spec.layout.flat().filter(x => x === n).length;

  function blockDiagram(block) {
    const cell = cellSize(spec, block), { num, steps } = sewingSteps(block.units), col = f => spec.fabrics[f].color;
    const dark = hex => { const n = parseInt(hex.slice(1), 16); return ((n >> 16) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000 < 140; };
    const shapes = block.units.map(u => {
      const x = u.x * 10, y = u.y * 10, w = u.w * 10, h = u.h * 10, tl = [x, y], tr = [x + w, y], br = [x + w, y + h], bl = [x, y + h];
      const poly = (pts, f) => `<polygon points="${pts.map(p => p.join(',')).join(' ')}" fill="${col(f)}"/>`;
      let out = '';
      if (u.type === 'patch') out = poly([tl, tr, br, bl], u.a);
      else { const half = { tl: [[tl, tr, bl], [tr, br, bl]], br: [[tr, br, bl], [tl, tr, bl]], tr: [[tl, tr, br], [tl, br, bl]], bl: [[tl, br, bl], [tl, tr, br]] }[u.corner]; out = poly(half[0], u.a) + poly(half[1], u.b); }
      return `${out}<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="none" stroke="#111" stroke-width="0.25"/>`;
    }).join('');
    const labels = block.units.map(u => {
      const cx = u.x * 10 + u.w * 5, cy = u.y * 10 + u.h * 5;
      return `<text x="${cx}" y="${cy - 0.3}" font-size="3" font-weight="700" text-anchor="middle" fill="#111" stroke="#fff" stroke-width="0.8" paint-order="stroke">${num.get(u)}</text><text x="${cx}" y="${cy + 3}" font-size="2.3" text-anchor="middle" fill="#111" stroke="#fff" stroke-width="0.7" paint-order="stroke">${codeFor(u, cell)}</text>`;
    }).join('');
    const order = steps.length
      ? `<ol>${steps.map((s, i) => `<li>Sew ${s.parts.join(' + ')}, ${s.dir}. ${i === steps.length - 1 ? 'This is the finished block.' : `This is ${s.label}.`}</li>`).join('')}</ol>`
      : '<p>This block is one piece. Nothing to sew.</p>';
    return `<svg class="bd" viewBox="-0.5 -0.5 ${block.cols * 10 + 1} ${block.rows * 10 + 1}">${shapes}${labels}</svg><div class="order">${order}</div>`;
  }

  const fabricRows = fabricKeys.map(f => `<tr><td><span class="chip" style="background:${spec.fabrics[f].color}"></span>${letter(f)}</td><td>${name(f)}</td><td>${frac(claim.yardage[f])} yd</td></tr>`).join('');
  const cutSections = fabricKeys.map(f => {
    const rows = pieceCuts.filter(c => c.fabric === f).map(c => `<tr><td>${codes.get(`${c.fabric}|${c.w}|${c.h}`)}</td><td>${c.count}</td><td>${inch(c.w)} × ${inch(c.h)}</td><td>${strips(Math.ceil(c.count / Math.floor(WOF / c.w)), c.h)}</td></tr>`);
    claim.cuts.filter(c => c.fabric === f && c.use === 'triangle square').forEach(c => rows.push(`<tr><td>squares for triangles</td><td>${c.count}</td><td>${inch(c.w)} × ${inch(c.h)}</td><td>${strips(Math.ceil(c.count / Math.floor(WOF / c.w)), c.h)}</td></tr>`));
    claim.cuts.filter(c => c.fabric === f && c.use.endsWith('strip')).forEach(c => rows.push(`<tr><td>${c.use === 'border strip' ? 'border' : 'binding'}</td><td>${c.count}</td><td>${inch(c.h)} × width of fabric</td><td>full-width strips</td></tr>`));
    return rows.length ? `<div class="keep"><h3>Fabric ${letter(f)}: ${name(f)}</h3><table><tr><th>Label</th><th>Cut</th><th>Size</th><th>From</th></tr>${rows.join('')}</table></div>` : '';
  }).join('');
  const triangleRows = [...triangles.values()].map(t => `<tr><td>${t.code}</td><td>${letter(t.fabrics[0])} + ${letter(t.fabrics[1])}</td><td>${Math.ceil(t.need / 2)} pairs of ${inch(t.size + 1)} squares</td><td>${inch(t.size + 2 * SEAM)}</td><td>${t.need}</td></tr>`).join('');

  let w = spec.layout[0].length * spec.blockSize, h = spec.layout.length * spec.blockSize;
  const centre = `${inch(w + 0.5)} × ${inch(h + 0.5)}`;
  const borders = (spec.borders ?? []).map((b, i) => {
    const text = `<li><b>Border ${i + 1}, fabric ${letter(b.fabric)} (${name(b.fabric)}).</b> Join the ${inch(b.width + 0.5)} strips end to end. Cut two pieces ${inch(h + 0.5)} long and sew them to the sides. Press outward. Cut two pieces ${inch(w + 2 * b.width + 0.5)} long and sew them to the top and bottom. Press.</li>`;
    w += 2 * b.width; h += 2 * b.width;
    return text;
  }).join('');

  const picture = svg(spec).replace(/width="[\d.]+" height="[\d.]+"/, '');
  const map = `<table class="map">${spec.layout.map((row, r) => `<tr><th>Row ${r + 1}</th>${row.map(n => `<td>${n.replace('block ', 'B')}</td>`).join('')}</tr>`).join('')}</table>`;
  const pairs = [];
  for (let i = 0; i < blockNames.length; i += 2) pairs.push(blockNames.slice(i, i + 2));

  return `<!doctype html><html lang="en"><meta charset="utf-8"><title>${esc(spec.name)} quilt pattern</title><style>
@page { size: letter; margin: 0.6in 0.6in 0.75in; @bottom-left { content: "${spec.name} · Peaceful Creation Patterns"; font: 8pt Georgia, serif; color: #555 } @bottom-right { content: counter(page); font: 8pt Georgia, serif } @bottom-center { content: "${gate.label}"; font: 7pt sans-serif; color: #555 } }
* { -webkit-print-color-adjust: exact; print-color-adjust: exact } body { font: 10.5pt/1.45 Georgia, serif; color: #141a42; margin: 0 }
h1 { font-size: 26pt; font-weight: 400; margin: 0 0 6pt } h2 { font-size: 16pt; font-weight: 400; border-bottom: 1.5pt solid #c4a14f; margin: 0 0 8pt } h3 { font-size: 11.5pt; margin: 10pt 0 4pt }
.page { break-before: page } .keep, tr, .block { break-inside: avoid } .cover svg { display: block; margin: 10pt auto; max-height: 6.4in; max-width: 100% }
.cover p { text-align: center; margin: 3pt 0 } .note { border: 1pt solid #c4a14f; padding: 8pt 10pt; margin: 8pt 0 }
table { border-collapse: collapse; width: 100%; font-size: 10pt } th, td { border-bottom: 0.5pt solid #ccc; padding: 3pt 6pt; text-align: left }
.chip { display: inline-block; width: 11pt; height: 11pt; border: 0.5pt solid #333; margin-right: 5pt; vertical-align: -1pt }
.block { display: flex; gap: 14pt; margin-bottom: 14pt; align-items: flex-start } .bd { width: 3.6in; height: 3.6in; flex: none } .order { flex: 1; font-size: 8.6pt; line-height: 1.35 } .order ol { padding-left: 14pt; margin: 0 }
.map td { border: 1pt solid #333; text-align: center; padding: 9pt 0 } .map th { width: 0.7in }
</style><body>
<section class="cover"><h1 style="text-align:center">${esc(spec.name)}</h1><p>${/^[aeiou]/i.test(spec.level) ? 'An' : 'A'} ${esc(spec.level.toLowerCase())} quilt pattern · finished size about ${inch(claim.size.width)} × ${inch(claim.size.height)}</p><p><i>${esc(spec.scripture)}</i></p>${picture}<p>${esc(spec.inspiration)}.</p><p><b>${gate.label}</b></p><p>Peaceful Creation Patterns</p></section>
<section class="page"><h2>Before you begin</h2>
<div class="note"><b>${gate.label}</b> Every measurement was calculated and re-checked by a second program, but no person has sewn this quilt. Please do the seam test below, and make one block before you cut everything. If anything does not add up, write to us and we will correct it.</div>
<h3>The seam test</h3><p>Cut three strips 1½″ × 4″. Sew them side by side with your usual seam and press. The middle strip must now measure exactly 1″ across. If it is narrower, take a slightly smaller seam. If it is wider, take a slightly larger one.</p>
<h3>Fabric (quilting cotton, ${WOF}″ usable width)</h3><table><tr><th>Letter</th><th>Fabric</th><th>Buy</th></tr>${fabricRows}<tr><td></td><td>Backing</td><td>${frac(claim.backingYards)} yd</td></tr><tr><td></td><td>Batting</td><td>${inch(claim.batting.width)} × ${inch(claim.batting.height)}</td></tr></table>
<p>Yardage includes extra for squaring up and small mistakes. The pictures are digital drawings, so your fabrics will look different.</p>
<h3>Tools</h3><p>Rotary cutter, mat, a ruler at least 24″ long, a square ruler, pins, neutral thread and an iron.</p>
<h3>Rules for the whole quilt</h3><p>All seams are ¼″. All cut sizes include the seam. Press each seam before crossing it with another.</p></section>
<section class="page"><h2>Cutting</h2><p>Cut the long strips first (border and binding), then the pieces from the largest down. Label each stack with its code, such as A1.</p>${cutSections}</section>
${triangles.size ? `<section class="page"><h2>Triangle squares</h2><p>For each pair: place the two squares right sides together and draw a line corner to corner on the lighter one. Sew ¼″ away on <b>both</b> sides of the line. Cut on the line and press each half open. Trim each to the size shown, keeping the diagonal running exactly corner to corner. Each pair makes two, so you may have one spare.</p><table><tr><th>Label</th><th>Fabrics</th><th>Start with</th><th>Trim to</th><th>Needed</th></tr>${triangleRows}</table></section>` : ''}
<section class="page"><h2>Blocks</h2><p>Each block finishes ${inch(spec.blockSize)} square and measures ${inch(spec.blockSize + 0.5)} before it is joined. The large number on each piece is its place in the sewing order; the code below it is the stack to take it from. Lay out the whole block first.</p>
${pairs.map((pair, i) => `<div${i ? ' class="page"' : ''}>${pair.map(n => `<div class="block-wrap keep"><h3>${n.replace('block', 'Block B').replace('B ', 'B')} · make ${times(n)}</h3><div class="block">${blockDiagram(spec.blocks[n])}</div></div>`).join('')}</div>`).join('')}</section>
<section class="page"><h2>Putting the quilt together</h2><p>Lay the blocks out as shown. Turn none of them: each is drawn the way it sits in the quilt.</p>${map}${svg(spec).replace(/width="[\d.]+" height="[\d.]+"/, 'style="display:block;margin:14pt auto;max-height:4.6in;max-width:100%"')}
<ol><li>Sew the blocks in each row together, left to right. Press the seams of odd rows to the left and even rows to the right so they nest.</li><li>Sew the rows together from the top down, matching the block seams. Before the borders, the quilt should measure about ${centre}.</li></ol></section>
<section class="page"><h2>Borders, quilting and binding</h2><ol>${borders}<li>Cut the backing and batting a few inches larger than the top. Layer backing (right side down), batting and top (right side up), and baste.</li><li>Quilt as you like.</li><li>Join the 2½″ binding strips end to end, press in half lengthwise, sew to the front with a ¼″ seam, then turn to the back and stitch down.</li></ol>
<h3>Using this pattern</h3><p>For your own sewing and for church or ministry projects. Please do not share or resell this file.</p></section>
</body></html>`;
}

export function printPdf(html, outFile) {
  const chrome = process.env.CHROME_PATH ?? 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pc-pdf-'));
  const page = path.join(tmp, 'pattern.html');
  fs.writeFileSync(page, html);
  const run = spawnSync(chrome, ['--headless=new', '--disable-gpu', `--user-data-dir=${path.join(tmp, 'profile')}`, '--no-pdf-header-footer', `--print-to-pdf=${path.resolve(outFile)}`, pathToFileURL(page).href], { timeout: 90000 });
  // On Windows the launcher can return before the PDF is written: wait until the file is there and has stopped growing.
  const pause = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
  for (let i = 0, last = -1; !run.error && i < 180; i++) {
    const size = fs.existsSync(outFile) ? fs.statSync(outFile).size : 0;
    if (size > 0 && size === last) break;
    last = size; pause(500);
  }
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* the browser may still hold its profile for a moment */ }
  if (run.error || !fs.existsSync(outFile)) throw new Error(`could not print ${outFile}: ${run.error?.message ?? run.status}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [out, ...files] = process.argv.slice(2);
  fs.mkdirSync(out, { recursive: true });
  for (const file of files) {
    const spec = JSON.parse(fs.readFileSync(file, 'utf8'));
    const pdf = path.join(out, `${path.basename(file, '.json')}.pdf`);
    fs.rmSync(pdf, { force: true });
    printPdf(patternHtml(spec), pdf);
    console.log(`${spec.name}: ${pdf} ${(fs.statSync(pdf).size / 1024).toFixed(0)} KB`);
  }
}
