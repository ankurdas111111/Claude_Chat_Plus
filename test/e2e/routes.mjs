// Cowork / Claude Code pages (live report 27-Oct: on /cowork/… the workspace was hidden with its panel
// open, the chat tools were off and every session shared the "new" draft). Serves the claude.ai-shaped
// fixture at each URL shape and checks the extension treats it as a conversation. Usage:
//   node build.mjs --test && NODE_PATH=<dir with playwright> node test/e2e/routes.mjs
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire((process.env.NODE_PATH ?? '.') + '/');
const { chromium } = require('playwright');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const ext = path.join(root, 'build-test');
const profile = fs.mkdtempSync(path.join(root, '.dev/e2e-run-'));
const fixture = fs.readFileSync(path.join(root, 'test/e2e/fixture.html'), 'utf8');

let failures = 0;
const check = async (name, fn) => {
  try {
    await fn();
    console.log(`✔ ${name}`);
  } catch (e) {
    failures += 1;
    console.log(`✖ ${name}\n    ${String(e.message ?? e).split('\n').slice(0, 20).join('\n    ')}`);
  }
};
const assert = (c, m) => {
  if (!c) throw new Error(m);
};

const ctx = await chromium.launchPersistentContext(profile, {
  headless: false,
  viewport: { width: 1400, height: 900 },
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, '--host-resolver-rules=MAP claude.ai 127.0.0.1:9'],
});
await ctx.route('https://claude.ai/**', (route) => route.fulfill({ contentType: 'text/html', body: fixture }));
const sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent('serviceworker'));
const page = ctx.pages()[0] ?? (await ctx.newPage());
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));

const selfCheck = () =>
  sw.evaluate(async () => {
    const [tab] = await chrome.tabs.query({ url: 'https://claude.ai/*' });
    return chrome.tabs.sendMessage(tab.id, { type: 'self-check', save: false });
  });

for (const [kind, url] of [
  ['chat', 'https://claude.ai/chat/0f3c2b8a-1d4e-4b7a-9a51-6c2d8e9f0a12'],
  ['cowork', 'https://claude.ai/cowork/cse_01Sb6wGcA4pT8nXNVukV4nAF'],
  ['code', 'https://claude.ai/code/session_01ABC'],
]) {
  await check(`${kind}: workspace launcher and chat tools are shown`, async () => {
    await page.goto(url);
    await page.waitForTimeout(1800);
    assert(await page.locator('#claude-java-ide-host').isVisible(), 'workspace host hidden');
    assert(await page.locator('#ccp-tools-host .fab').isVisible(), 'chat tools button hidden');
  });
  await check(`${kind}: self-check sees a conversation, redacts the id, nothing fails`, async () => {
    const { ok, report, error } = await selfCheck();
    assert(ok, error);
    assert(report.pageKind === kind, `pageKind ${report.pageKind}`);
    assert(/<id>/.test(report.path) && !/cse_|session_|0f3c/.test(report.path), `path not redacted: ${report.path}`);
    const msgs = report.checks.find((c) => c.name === 'Messages detected');
    assert(msgs.ok === true, `Messages detected: ${JSON.stringify(msgs)}`);
    // Java runner is not installed for this throwaway profile; every other hard failure is a bug.
    const failed = report.checks.filter((c) => c.ok === false && !/Java runner|Send button/.test(c.name));
    assert(!failed.length, `failed: ${JSON.stringify(failed)}`);
    assert(Array.isArray(report.structure.lastAnswerTree) && report.structure.lastAnswerTree.length, 'no lastAnswerTree');
  });
}

await check('cowork: the workspace saves under its own key, not the shared "new" draft', async () => {
  await page.goto('https://claude.ai/cowork/cse_01Sb6wGcA4pT8nXNVukV4nAF');
  await page.waitForTimeout(1500);
  const ws = page.locator('#claude-java-ide-host');
  await page.locator('cx-code-toolbar').nth(2).getByRole('button', { name: 'Open in workspace' }).click();
  await ws.locator('#panel').waitFor({ state: 'visible' });
  await page.waitForTimeout(1500);
  const choice = ws.locator('.choice').first();
  if (await choice.isVisible().catch(() => false)) await choice.click();
  await ws.locator('.cm-content').first().click();
  await page.keyboard.insertText('// cowork edit\n');
  await page.keyboard.press('ControlOrMeta+s');
  await page.waitForTimeout(1500);
  const keys = await sw.evaluate(async () => Object.keys(await chrome.storage.local.get(null)));
  const drafts = keys.filter((k) => k.startsWith('draft:'));
  assert(drafts.some((k) => k.startsWith('draft:cowork-cse_01Sb6wGcA4pT8nXNVukV4nAF')), `drafts: ${drafts.join(', ')}`);
  assert(!drafts.some((k) => k.startsWith('draft:new')), `saved into the shared draft: ${drafts.join(', ')}`);
});

await check('no page errors', async () => assert(!errors.length, errors.join('\n')));
await ctx.close();
fs.rmSync(profile, { recursive: true, force: true });
console.log(failures ? `\n${failures} failed` : '\nall passed');
process.exit(failures ? 1 : 0);
