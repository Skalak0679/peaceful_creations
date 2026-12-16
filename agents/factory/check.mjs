// Run one pattern through the factory:  node agents/factory/check.mjs <spec.json> [outFolder]
import fs from 'node:fs';
import path from 'node:path';
import { build, svg } from './build.mjs';
import { verify, publishable } from './verify.mjs';

const [file, out] = process.argv.slice(2);
const spec = JSON.parse(fs.readFileSync(file, 'utf8'));
const proven = JSON.parse(fs.readFileSync(new URL('./proven.json', import.meta.url), 'utf8'));
const claim = build(spec), result = verify(spec, claim), gate = publishable(spec, result, proven);

console.log(`${claim.name}: finished ${claim.size.width} x ${claim.size.height} in`);
for (const c of claim.cuts) console.log(`  cut ${c.count} of ${c.w} x ${c.h} ${c.fabric} (${c.use})`);
for (const [f, y] of Object.entries(claim.yardage)) console.log(`  buy ${y} yd ${f}`);
console.log(`  backing ${claim.backingYards} yd, batting ${claim.batting.width} x ${claim.batting.height} in`);
console.log(result.pass ? 'CHECK: PASS' : `CHECK: FAIL\n  ${result.errors.join('\n  ')}`);
console.log(gate.ok ? 'PUBLISH: allowed' : `PUBLISH: blocked${gate.unproven.length ? ` (not yet sewn by a person: ${gate.unproven.join(', ')})` : ''}`);
if (out) { fs.mkdirSync(out, { recursive: true }); fs.writeFileSync(path.join(out, 'preview.svg'), svg(spec)); }
process.exit(result.pass ? 0 : 1);
