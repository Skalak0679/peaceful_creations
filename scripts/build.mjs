// Copies ONLY the public site into dist/. Tests, database files, agents and function source never get published.
import { cpSync, rmSync, mkdirSync, readdirSync } from 'node:fs';
const PUBLIC_DIRS = ['assets', 'fonts', 'ai-engage'];
const PUBLIC_FILES = readdirSync('.').filter(f => /\.(html|css|js|svg|txt|xml)$/.test(f) && f !== 'netlify.toml');
rmSync('dist', { recursive: true, force: true });
mkdirSync('dist');
for (const f of PUBLIC_FILES) cpSync(f, `dist/${f}`);
for (const d of PUBLIC_DIRS) cpSync(d, `dist/${d}`, { recursive: true });
console.log(`dist/ built: ${PUBLIC_FILES.length} files + ${PUBLIC_DIRS.join(', ')}`);
