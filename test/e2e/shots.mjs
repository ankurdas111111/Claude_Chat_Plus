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
const errs = [];
page.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
page.on('pageerror', (e) => errs.push(e.message));
await page.goto('https://claude.ai/chat/shots-1');
await page.waitForTimeout(1500);
const ws = page.locator('#claude-java-ide-host');
await ws.locator('#launch').click();
await page.waitForTimeout(1500);
// code view in the docked panel, with a long line and the ⋯ menu open
await page.locator('cx-code-toolbar').nth(2).getByRole('button', { name: 'Open in workspace' }).click();
await page.waitForTimeout(1200);
const choice = ws.locator('.choice').first();
if (await choice.isVisible().catch(() => false)) await choice.click();
await page.waitForTimeout(800);
await ws.locator('.cm-content').first().click();
await page.keyboard.press('ControlOrMeta+End');
await page.keyboard.insertText('\n// a deliberately long line to check soft wrapping in the narrow docked panel: private final Map<String, Ticket> activeTickets = new HashMap<>();');
await page.screenshot({ path: path.join(out, 'code-chat-1440.png') });
console.log('lines', JSON.stringify(await page.evaluate(() => [...document.querySelector('#claude-java-ide-host').shadowRoot.querySelectorAll('.cm-line')].slice(11, 14).map((l) => l.getAttribute('style') + ' | ' + getComputedStyle(l).textIndent + ' ' + getComputedStyle(l).paddingLeft))));
console.log('errors', JSON.stringify(errs));
await ws.getByRole('button', { name: 'More code actions' }).click();
await page.waitForTimeout(300);
await page.screenshot({ path: path.join(out, 'code-menu-1440.png') });
await page.keyboard.press('Escape');
await ws.locator('#tab-java').click();
await page.waitForTimeout(600);
await page.screenshot({ path: path.join(out, 'java-chat-1440.png') });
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
