// Build dist/ from src/, and copy the bundle into the Claude Code skill.
//   dist/goo.js      ES module, readable
//   dist/goo.min.js  classic script, minified, exposes window.Goo
import { build } from 'esbuild';
import { copyFileSync, mkdirSync, statSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { readFileSync } from 'node:fs';

const banner = { js: '/*! goo.js v0.1.0 | MIT | github.com/sakrou/goo.js */' };
const common = { entryPoints: ['src/index.js'], bundle: true, target: 'es2022', banner, legalComments: 'none' };

await build({ ...common, format: 'esm', outfile: 'dist/goo.js' });
await build({ ...common, format: 'iife', globalName: 'Goo', minify: true, outfile: 'dist/goo.min.js' });

mkdirSync('skills/goo/assets', { recursive: true });
copyFileSync('dist/goo.js', 'skills/goo/assets/goo.js');
copyFileSync('dist/goo.min.js', 'skills/goo/assets/goo.min.js');

for (const f of ['dist/goo.js', 'dist/goo.min.js']) {
  const kb = (n) => (n / 1024).toFixed(1) + ' KB';
  console.log(f.padEnd(18), kb(statSync(f).size).padStart(9), ' gzip', kb(gzipSync(readFileSync(f)).length));
}
