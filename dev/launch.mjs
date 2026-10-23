// Dev browser: Playwright Chromium with the extension loaded and a persistent profile
// (log in to claude.ai once; the session is kept in .dev/profile). CDP on :9333 for scripts.
// Usage: NODE_PATH=<playwright node_modules> node dev/launch.mjs [extensionDir]
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(process.env.NODE_PATH + '/');
const { chromium } = require('playwright');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ext = path.resolve(process.argv[2] ?? path.join(root, 'build'));
const ctx = await chromium.launchPersistentContext(path.join(root, '.dev/profile'), {
  headless: false,
  viewport: null,
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, '--remote-debugging-port=9333', '--window-size=1440,900'],
});
const page = ctx.pages()[0] ?? (await ctx.newPage());
await page.goto('https://claude.ai/new');
console.log('READY extension=' + ext);
ctx.on('close', () => process.exit(0));
await new Promise(() => {});
