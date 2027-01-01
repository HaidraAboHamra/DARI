// TEMPORARY: lists the files of the lint toolchain and of every type declaration, for a light local check.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const root = process.cwd();
const seen = new Set();
const dirs = [];
function resolve(name, from) {
  for (let d = from; ; d = join(d, '..')) {
    const p = join(d, 'node_modules', name);
    if (existsSync(join(p, 'package.json'))) return p;
    if (d === root || d === '/') return null;
  }
}
function walk(name, from) {
  const p = resolve(name, from);
  if (!p || seen.has(p)) return;
  seen.add(p);
  dirs.push(p.slice(root.length + 1));
  const j = JSON.parse(readFileSync(join(p, 'package.json'), 'utf8'));
  for (const d of Object.keys({ ...j.dependencies, ...j.peerDependencies })) walk(d, p);
}
for (const n of ['eslint', 'typescript-eslint', 'eslint-plugin-react-hooks', '@next/eslint-plugin-next']) walk(n, root);
writeFileSync('lint-dirs.txt', dirs.filter((d) => !/node_modules\/typescript$/.test(d)).join('\n'));
const files = [];
const keep = /(\.d\.(ts|mts|cts)|package\.json|tsconfig[^/]*\.json)$/;
function scan(dir) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = `${dir}/${e.name}`;
    if (e.isSymbolicLink()) continue;
    if (e.isDirectory()) { if (e.name !== '.bin' && e.name !== '.cache') scan(p); }
    else if (keep.test(e.name)) files.push(p);
  }
}
for (const d of ['node_modules', 'apps/api/node_modules', 'apps/web/node_modules', 'apps/mobile/node_modules', 'packages/contracts/node_modules']) if (existsSync(d)) scan(d);
for (const f of readdirSync('node_modules/typescript/lib')) if (/^(_?tsc|typescript)\.js$/.test(f)) files.push(`node_modules/typescript/lib/${f}`);
files.push('node_modules/typescript/bin/tsc');
writeFileSync('type-files.txt', files.join('\n'));
console.log('types', files.length, 'lint dirs', dirs.length);
