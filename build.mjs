// Builds the unpacked extension into build/.
//   src/core/content.js  the original workspace (de-minified ES module, edited in place) + src/prep -> content.js
//   src/core/{popup,service-worker}.js -> minified copies
//   src/tools/      new chat tools + interview-prep modules -> tools.js (esbuild IIFE)
//   static/         manifest, popup html/css
//   native-host/    Java runner + installers
// Fails if any output contains eval / new Function (claude.ai's CSP and store review).
import * as esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';

const root = path.dirname(new URL(import.meta.url).pathname);
const out = path.join(root, 'build');
const minify = !process.argv.includes('--dev');

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });

for (const f of fs.readdirSync(path.join(root, 'static'))) {
  fs.copyFileSync(path.join(root, 'static', f), path.join(out, f));
}
fs.cpSync(path.join(root, 'native-host'), path.join(out, 'native-host'), { recursive: true });

for (const f of ['popup.js', 'service-worker.js']) {
  const src = fs.readFileSync(path.join(root, 'src/core', f), 'utf8');
  const { code } = await esbuild.transform(src, { minify, target: 'chrome110', charset: 'utf8' });
  fs.writeFileSync(path.join(out, f), code);
}

await esbuild.build({
  entryPoints: [path.join(root, 'src/core/content.js')],
  bundle: true,
  format: 'iife',
  target: 'chrome110',
  charset: 'utf8',
  minify,
  outfile: path.join(out, 'content.js'),
  logLevel: 'warning',
});

await esbuild.build({
  entryPoints: [path.join(root, 'src/tools/index.js')],
  bundle: true,
  format: 'iife',
  target: 'chrome110',
  charset: 'utf8',
  minify,
  outfile: path.join(out, 'tools.js'),
  logLevel: 'warning',
});

for (const f of fs.readdirSync(out).filter((f) => f.endsWith('.js'))) {
  const code = fs.readFileSync(path.join(out, f), 'utf8');
  if (/\beval\(|new Function\(/.test(code)) {
    console.error(`build: ${f} contains eval/new Function`);
    process.exit(1);
  }
}
const manifest = JSON.parse(fs.readFileSync(path.join(out, 'manifest.json'), 'utf8'));
console.log(`built ${manifest.name} v${manifest.version} -> build/`);
