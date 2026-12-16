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
// --firefox: build-firefox/ for Firefox 153+ (background script instead of a service worker, a gecko
// add-on id instead of Chrome's key, chrome.* pointed at Firefox's promise-based browser.*).
const firefox = process.argv.includes('--firefox');
export const GECKO_ID = 'claude-chat-plus@ankurdas';
// Oldest Firefox supported: assigning adoptedStyleSheets from a content script throws before Firefox 153
// (bug 1751346), which would leave every shadow-DOM panel unstyled. Used for the esbuild target and the manifest.
const FIREFOX_MIN = 153;
const out = path.join(root, firefox ? 'build-firefox' : testBuild ? 'build-test' : 'build');
const minify = !process.argv.includes('--dev') && !testBuild;
// Firefox has chrome.* too, but browser.* is the namespace with the promise-returning API this code uses.
const banner = firefox ? { js: 'if (typeof browser !== "undefined" && browser.runtime) globalThis.chrome = browser;' } : undefined;
const target = firefox ? ['chrome110', `firefox${FIREFOX_MIN}`] : 'chrome110';
// Which browser the bundle is for, fixed at build time (src/prep/browser-copy.js reads it).
// --sql-engine: ship SQL practice's in-browser PostgreSQL (PGlite, ~6 MB in the package). Off by default since 1.11.0:
// a company proxy (Zscaler) refused to upload a package with it to addons.mozilla.org for signing.
const sqlEngine = process.argv.includes('--sql-engine');
const define = { __FIREFOX__: JSON.stringify(firefox), __SQL_ENGINE__: JSON.stringify(sqlEngine) };

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });

// static/ holds the manifest, popup files and fonts/ (packaged woff2 + their OFL licences).
fs.cpSync(path.join(root, 'static'), out, { recursive: true });
fs.cpSync(path.join(root, 'native-host'), path.join(out, 'native-host'), { recursive: true });
// SQL practice's engine (PGlite): its wasm and data files, loaded by the background on the first Run.
if (sqlEngine) {
  fs.mkdirSync(path.join(out, 'pglite'));
  for (const f of ['pglite.wasm', 'initdb.wasm', 'pglite.data']) fs.copyFileSync(path.join(root, 'node_modules/@electric-sql/pglite/dist', f), path.join(out, 'pglite', f));
}
// Without the engine the background gets a stub (no PGlite in the bundle).
const sqlEngineStub = {
  name: 'sql-engine-stub',
  setup(b) {
    if (!sqlEngine) b.onResolve({ filter: /sql-engine\.js$/ }, () => ({ path: path.join(root, 'src/background/sql-engine-off.js') }));
  },
};

// The popup shares src/tools/look.js (palettes, code fonts) with the page, so it is bundled too.
await esbuild.build({
  entryPoints: [path.join(root, 'src/core/popup.js')],
  bundle: true,
  format: 'iife',
  target,
  banner,
  define,
  minify,
  outfile: path.join(out, 'popup.js'),
  logLevel: 'warning',
});

// PGlite's Emscripten loader evals code only when loading Postgres extensions (pgvector and the like), which SQL
// practice never does; swap those two evals for an error so the bundle stays eval-free (CSP, store review).
const noPgliteEval = {
  name: 'no-pglite-eval',
  setup(b) {
    b.onLoad({ filter: /@electric-sql[\\/]pglite[\\/]dist[\\/].*\.js$/ }, async (args) => {
      const src = await fs.promises.readFile(args.path, 'utf8');
      return { contents: src.replace(/\beval\(func\)/g, '((f) => { throw new Error("Postgres extensions are not available here: " + f.slice(0, 40)); })(func)'), loader: 'js' };
    });
  },
};

await esbuild.build({
  plugins: [sqlEngineStub, noPgliteEval],
  entryPoints: [path.join(root, 'src/core/service-worker.js')],
  bundle: true,
  // PGlite (SQL practice) has Node-only branches that import node:* modules; they never run in a browser.
  external: ['node:*'],
  format: 'iife',
  target,
  banner,
  define,
  minify,
  outfile: path.join(out, 'service-worker.js'),
  logLevel: 'warning',
});

await esbuild.build({
  entryPoints: [path.join(root, 'src/core/content.js')],
  bundle: true,
  format: 'iife',
  target,
  banner,
  define,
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
// WebAssembly is needed only by the SQL engine.
if (!sqlEngine) {
  manifest.content_security_policy.extension_pages = manifest.content_security_policy.extension_pages.replace(" 'wasm-unsafe-eval'", '');
  fs.writeFileSync(path.join(out, 'manifest.json'), JSON.stringify(manifest, null, 2));
}
if (!firefox) {
  // Chrome's public key pins the extension id that the Java runner's native host allows. It lives only in
  // original-1.0.1/manifest.json, so static/manifest.json carries no key and Firefox builds never see one.
  manifest.key = JSON.parse(fs.readFileSync(path.join(root, 'original-1.0.1/manifest.json'), 'utf8')).key;
  fs.writeFileSync(path.join(out, 'manifest.json'), JSON.stringify(manifest, null, 2));
}
if (firefox) {
  manifest.background = { scripts: ['service-worker.js'] };
  // Firefox caps names at 45 characters; the extension collects nothing, which Firefox asks to be declared.
  manifest.name = 'Claude Chat Plus';
  manifest.browser_specific_settings = { gecko: { id: GECKO_ID, strict_min_version: `${FIREFOX_MIN}.0`, data_collection_permissions: { required: ['none'] } } };
  // The Java runner installers run from the repo (native-host/install.sh, install-windows.bat); both register
  // the host for Firefox as well, so the add-on itself does not ship them.
  fs.rmSync(path.join(out, 'native-host'), { recursive: true, force: true });
  fs.writeFileSync(path.join(out, 'manifest.json'), JSON.stringify(manifest, null, 2));
}
if (testBuild) {
  manifest.permissions = [...new Set([...manifest.permissions, 'nativeMessaging'])];
  manifest.optional_permissions = (manifest.optional_permissions ?? []).filter((p) => p !== 'nativeMessaging');
  fs.writeFileSync(path.join(out, 'manifest.json'), JSON.stringify(manifest, null, 2));
}
console.log(`built ${manifest.name} v${manifest.version} -> ${path.basename(out)}/`);
