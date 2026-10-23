// Builds the unpacked extension into build/.
//   src/core/content.js  the original workspace (de-minified ES module, edited in place)
//                        + src/prep (interview prep logic) + src/tools (chat tools) -> content.js
//   src/core/{popup,service-worker}.js -> minified copies
//   static/         manifest, popup html/css
//   native-host/    Java runner + installers
// Fails if any output contains eval / new Function (claude.ai's CSP and store review).
import * as esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';

const root = path.dirname(new URL(import.meta.url).pathname);
// --test: build-test/ with nativeMessaging granted up front (the e2e suite cannot click Chrome's permission prompt).
const testBuild = process.argv.includes('--test');
const out = path.join(root, testBuild ? 'build-test' : 'build');
const minify = !process.argv.includes('--dev') && !testBuild;

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });

for (const f of fs.readdirSync(path.join(root, 'static'))) {
  fs.copyFileSync(path.join(root, 'static', f), path.join(out, f));
}
fs.cpSync(path.join(root, 'native-host'), path.join(out, 'native-host'), { recursive: true });

for (const f of ['popup.js']) {
  const src = fs.readFileSync(path.join(root, 'src/core', f), 'utf8');
  const { code } = await esbuild.transform(src, { minify, target: 'chrome110' });
  fs.writeFileSync(path.join(out, f), code);
}

await esbuild.build({
  entryPoints: [path.join(root, 'src/core/service-worker.js')],
  bundle: true,
  format: 'iife',
  target: 'chrome110',
  minify,
  outfile: path.join(out, 'service-worker.js'),
  logLevel: 'warning',
});

await esbuild.build({
  entryPoints: [path.join(root, 'src/core/content.js')],
  bundle: true,
  format: 'iife',
  target: 'chrome110',
  minify,
  outfile: path.join(out, 'content.js'),
  logLevel: 'warning',
});

for (const f of fs.readdirSync(out).filter((f) => f.endsWith('.js'))) {
  // Chrome refuses content scripts that are not valid UTF-8 (raw lone surrogates from charset: 'utf8'
  // were the cause once); esbuild's default ASCII output avoids that.
  let code;
  try {
    code = new TextDecoder('utf-8', { fatal: true }).decode(fs.readFileSync(path.join(out, f)));
  } catch {
    console.error(`build: ${f} is not valid UTF-8`);
    process.exit(1);
  }
  if (/\beval\(|new Function\(/.test(code)) {
    console.error(`build: ${f} contains eval/new Function`);
    process.exit(1);
  }
}
const manifest = JSON.parse(fs.readFileSync(path.join(out, 'manifest.json'), 'utf8'));
if (testBuild) {
  manifest.permissions = [...new Set([...manifest.permissions, 'nativeMessaging'])];
  manifest.optional_permissions = (manifest.optional_permissions ?? []).filter((p) => p !== 'nativeMessaging');
  fs.writeFileSync(path.join(out, 'manifest.json'), JSON.stringify(manifest, null, 2));
}
console.log(`built ${manifest.name} v${manifest.version} -> ${path.basename(out)}/`);
