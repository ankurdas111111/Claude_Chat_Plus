// Visual capture of workspace views (no assertions): node test/e2e/shots.mjs <view...>
// Saves PNGs to .dev/e2e-shots/views/. Uses the same fixture + test build as run.mjs.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire((process.env.NODE_PATH ?? '.') + '/');
const { chromium } = require('playwright');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const ext = path.join(root, 'build-test');
const out = path.join(root, '.dev/e2e-shots/views');
fs.mkdirSync(out, { recursive: true });
const profile = fs.mkdtempSync(path.join(root, '.dev/e2e-run-'));
fs.cpSync(path.join(root, '.dev/e2e-profile/NativeMessagingHosts'), path.join(profile, 'NativeMessagingHosts'), { recursive: true });
const fixture = fs.readFileSync(path.join(root, 'test/e2e/fixture.html'), 'utf8');
const ctx = await chromium.launchPersistentContext(profile, { headless: false, viewport: { width: 1440, height: 900 }, timeout: 60000, args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, '--host-resolver-rules=MAP claude.ai 127.0.0.1:9'] });
await ctx.route('https://claude.ai/**', (r) => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = ctx.pages()[0];
await page.goto('https://claude.ai/chat/shots-1');
await page.waitForTimeout(1500);
const ws = page.locator('#claude-java-ide-host');
await ws.locator('#launch').click();
await page.waitForTimeout(1500);
for (const width of [1440, 1100]) {
  await page.setViewportSize({ width, height: 900 });
  for (const layout of ['chat', 'split', 'design']) {
    await ws.locator(`.seg-btn[data-layout="${layout}"]`).click();
    for (const tab of ['lld', 'hld']) {
      await ws.locator(`#tab-${tab}`).click();
      await page.waitForTimeout(500);
      await page.screenshot({ path: path.join(out, `${tab}-${layout}-${width}.png`) });
    }
  }
}
await ctx.close();
fs.rmSync(profile, { recursive: true, force: true });
console.log('saved', fs.readdirSync(out).join(' '));
