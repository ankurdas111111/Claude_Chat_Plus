// End-to-end checks in real Chromium with the test build loaded and claude.ai served from a fixture
// (page.route), plus the real Java runner. Usage:
//   node build.mjs --test && NODE_PATH=<dir with playwright> node test/e2e/run.mjs [--headless]
// The runner must be installed for this profile: CCP_EXTRA_HOST_DIR=.dev/e2e-profile/NativeMessagingHosts bash native-host/install.sh
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire((process.env.NODE_PATH ?? '.') + '/');
const { chromium } = require('playwright');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const ext = path.join(root, 'build-test');
// Fresh profile per run (a crashed run can leave a browser holding the old one); the runner's host
// manifest is copied in from .dev/e2e-profile/NativeMessagingHosts (see the install line above).
const profile = fs.mkdtempSync(path.join(root, '.dev/e2e-run-'));
fs.cpSync(path.join(root, '.dev/e2e-profile/NativeMessagingHosts'), path.join(profile, 'NativeMessagingHosts'), { recursive: true });
const shots = path.join(root, '.dev/e2e-shots');
fs.mkdirSync(shots, { recursive: true });

const fixture = fs.readFileSync(path.join(root, 'test/e2e/fixture.html'), 'utf8');
let failures = 0;
let passes = 0;
async function check(name, fn) {
  try {
    await fn();
    passes += 1;
    console.log(`✔ ${name}`);
  } catch (e) {
    failures += 1;
    console.log(`✖ ${name}\n    ${String(e.message ?? e).split('\n').slice(0, 40).join('\n    ')}`);
  }
}
const assert = (c, m) => {
  if (!c) throw new Error(m);
};

// Launch occasionally hangs on macOS when a previous browser is still shutting down: retry briefly.
async function launch() {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await chromium.launchPersistentContext(profile, { ...launchOptions, timeout: 45000 });
    } catch (e) {
      if (attempt >= 3) throw e;
      console.log(`(launch attempt ${attempt} timed out, retrying)`);
    }
  }
}
const launchOptions = {
  // Headless Chromium hangs with extensions in this macOS sandbox; headed is the default (--headless to try).
  headless: process.argv.includes('--headless'),
  viewport: { width: 1400, height: 900 },
  acceptDownloads: true,
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`],
};
const ctx = await launch();
await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'https://claude.ai' });
await ctx.route('https://claude.ai/**', (route) => {
  const u = new URL(route.request().url());
  if (u.pathname.startsWith('/login')) return route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Sign in - Claude</title><main><button>Continue with email</button></main>' });
  return route.fulfill({ contentType: 'text/html', body: fixture });
});
const page = ctx.pages()[0] ?? (await ctx.newPage());
const logs = [];
page.on('console', (m) => logs.push(`${m.type()}: ${m.text()}`));
page.on('pageerror', (e) => logs.push(`pageerror: ${e.message}`));

const tools = page.locator('#ccp-tools-host');
const ws = page.locator('#claude-java-ide-host');
const composerText = () => page.locator('.ProseMirror').innerText();
const clearComposer = () => page.evaluate(() => (document.querySelector('.ProseMirror').textContent = ''));

await check('login page: workspace launcher and tools stay hidden', async () => {
  await page.goto('https://claude.ai/login');
  await page.waitForTimeout(1500);
  assert(await ws.count(), 'workspace host not injected at all');
  assert(!(await ws.locator('#launch').isVisible()), 'workspace launcher visible on /login');
  assert(!(await tools.locator('.fab').isVisible()), 'tools button visible on /login');
});

await page.goto('https://claude.ai/chat/e2e-conv-1');
await page.waitForTimeout(1500);

await check('chat page: content script running, no page errors', async () => {
  assert(logs.some((l) => l.includes('[Claude Chat Plus] v')), `no startup log; logs: ${logs.slice(0, 5).join(' | ')}`);
  const errs = logs.filter((l) => /pageerror|error: .*Claude Chat Plus/i.test(l));
  assert(!errs.length, errs.join('\n'));
  assert(await ws.locator('#launch').isVisible(), 'workspace launcher not visible');
  assert(await tools.locator('.fab').isVisible(), 'tools button not visible');
});

await check('self-check (popup "Check this page") passes on a claude.ai-shaped chat', async () => {
  const sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent('serviceworker', { timeout: 10000 }));
  const res = await sw.evaluate(async () => {
    const [tab] = await chrome.tabs.query({ url: 'https://claude.ai/*' });
    return chrome.tabs.sendMessage(tab.id, { type: 'self-check', save: false });
  });
  assert(res?.ok, `self-check failed: ${JSON.stringify(res)}`);
  const bad = res.report.checks.filter((c) => c.ok === false);
  fs.writeFileSync(path.join(shots, 'self-check.json'), JSON.stringify(res.report, null, 2));
  assert(!bad.length, bad.map((c) => `${c.name}: ${c.detail}`).join('\n'));
  const names = res.report.checks.filter((c) => c.ok).map((c) => c.name);
  for (const n of ['Message box found', 'Send button found', 'Messages detected', 'Markdown export keeps code blocks', 'Java runner'])
    assert(names.includes(n), `${n} not passing; got ${names.join(', ')}`);
});

await check('outline lists every turn with headings; search filters and highlights', async () => {
  await page.keyboard.press('Alt+Shift+KeyO');
  const panel = tools.locator('.panel');
  await panel.waitFor({ state: 'visible', timeout: 3000 });
  await tools.locator('.tab[data-tab="outline"]').click();
  const turns = tools.locator('.outline > .turn');
  assert((await turns.count()) === 4, `expected 4 turns, got ${await turns.count()}`);
  const heads = await tools.locator('.heads button').allInnerTexts();
  assert(heads.includes('Exercise: Sum of N numbers') && heads.includes('When to use it'), `headings: ${heads}`);
  await tools.locator('.search').fill('sliding');
  await page.waitForTimeout(100);
  const shown = await tools.locator('.outline > .turn').count();
  assert(shown === 2, `search should leave 2 turns, got ${shown}`);
  assert(await tools.locator('.outline mark').count(), 'no highlight');
  await page.screenshot({ path: path.join(shots, 'outline-search.png') });
  await tools.locator('.search').fill('');
});

await check('bookmark a message and see it in Bookmarks', async () => {
  await tools.locator('.outline > .turn').nth(3).locator('button[aria-label="Bookmark this message"]').click();
  await tools.locator('.tab[data-tab="bookmarks"]').click();
  const bm = tools.locator('.bm');
  assert((await bm.count()) === 1, `bookmarks: ${await bm.count()}`);
  assert((await bm.first().innerText()).includes('Sliding window'), await bm.first().innerText());
});

await check('export: Markdown download keeps headings, lists, tables and fenced Java', async () => {
  await tools.locator('.tab[data-tab="export"]').click();
  await page.screenshot({ path: path.join(shots, 'export.png') });
  const json = tools.getByRole('button', { name: 'Download .json' });
  const box = await json.boundingBox();
  const panel = await tools.locator('.panel').boundingBox();
  assert(box && box.y + box.height <= panel.y + panel.height, 'last export action is clipped by the panel');
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 5000 }), tools.getByRole('button', { name: 'Download .md' }).click()]);
  const file = path.join(shots, 'export.md');
  await dl.saveAs(file);
  const md = fs.readFileSync(file, 'utf8');
  fs.writeFileSync(path.join(shots, 'export-name.txt'), dl.suggestedFilename());
  assert(dl.suggestedFilename() === 'Sum of N numbers.md', dl.suggestedFilename());
  assert(md.includes('## You') && md.includes('## Claude'), 'roles missing');
  assert(md.includes('## Exercise: Sum of N numbers'), 'heading missing');
  assert(md.includes('```java\nimport java.util.*;'), 'java fence missing');
  assert(md.includes('- Watch out for *overflow*\n   - use long'), `nested list wrong:\n${md.slice(md.indexOf('Scanner') - 40, md.indexOf('Scanner') + 120)}`);
  assert(md.includes('| n | sum |\n| --- | --- |\n| 3 | 6 |'), 'table missing');
  assert(md.includes('`[left, right]`'), 'inline code missing');
});

await check('prompt palette inserts a saved prompt into the message box', async () => {
  await tools.locator('.x').click();
  await page.locator('.ProseMirror').click();
  await page.keyboard.press('Alt+Shift+KeyP');
  const input = tools.locator('.pal-input');
  await input.waitFor({ state: 'visible', timeout: 3000 });
  await input.fill('hint');
  await page.screenshot({ path: path.join(shots, 'palette.png') });
  await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  const t = await composerText();
  assert(t.includes('smallest hint'), `composer: ${t}`);
  await clearComposer();
});

await check('palette asks for {{input}} and Ctrl+Enter sends', async () => {
  await page.keyboard.press('Alt+Shift+KeyP');
  const input = tools.locator('.pal-input');
  await input.fill('mock lld');
  await page.keyboard.press('Enter');
  await input.fill('Parking Lot');
  await page.keyboard.press('Control+Enter');
  await page.waitForTimeout(800);
  const sent = await page.evaluate(() => window.__sent ?? []);
  assert(sent.some((s) => s.includes('design Parking Lot')), `sent: ${JSON.stringify(sent)}`);
});

await check('workspace: lesson detection imports both sample cases, DSA track and pattern', async () => {
  await ws.locator('#launch').click();
  await ws.locator('#panel').waitFor({ state: 'visible' });
  await page.waitForTimeout(1500);
  await ws.locator('.btab', { hasText: 'Cases' }).click();
  const cases = ws.locator('.case');
  assert((await cases.count()) === 2, `cases: ${await cases.count()}`);
  const inputs = await ws.locator('.case-in').evaluateAll((els) => els.map((e) => e.value));
  assert(inputs[0] === '3\n1 2 3' && inputs[1] === '2\n-5 10', JSON.stringify(inputs));
  const expected = await ws.locator('.case-io textarea:not(.case-in)').evaluateAll((els) => els.map((e) => e.value));
  assert(expected[0] === '6' && expected[1] === '5', `expected outputs: ${JSON.stringify(expected)}`);
});

await check('tools step aside while the workspace is open', async () => {
  await page.waitForTimeout(1200);
  assert(!(await tools.locator('.fab').isVisible()), 'tools button still visible over the workspace');
});

await check('runner: starter code fails both cases with a wrong-answer diff', async () => {
  await ws.locator('button', { hasText: '✓ Cases' }).first().click();
  await ws.locator('.verdict').first().waitFor({ timeout: 30000 });
  const verdicts = await ws.locator('.case .verdict').allInnerTexts();
  assert(verdicts.length === 2 && verdicts.every((v) => /wrong answer/i.test(v)), `verdicts: ${verdicts}; body: ${(await ws.locator('.bottom-body').innerText()).slice(0, 300)}`);
  const diff = await ws.locator('.case-diff').first().innerText();
  assert(/expected 6, got 0/.test(diff), diff);
});

await check('runner: a correct solution passes every case', async () => {
  await ws.locator('.cm-content').first().click();
  const code = (await ws.locator('.cm-content').first().innerText()).replace('return 0;', 'long s = 0; for (int x : a) s += x; return s;');
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.insertText(code);
  await page.waitForTimeout(400);
  const now = await ws.locator('.cm-content').first().innerText();
  assert(now.includes('s += x'), `editor did not take the fix:\n${now.slice(0, 300)}`);
  await ws.locator('button', { hasText: '✓ Cases' }).first().click();
  await page
    .waitForFunction(() => {
      const r = document.querySelector('#claude-java-ide-host').shadowRoot;
      return [...r.querySelectorAll('.case .verdict')].filter((v) => /passed/i.test(v.textContent)).length === 2;
    }, null, { timeout: 30000 })
    .catch(async () => {
      await page.screenshot({ path: path.join(shots, 'cases-fail.png') });
      throw new Error(`cases did not pass:\n${(await ws.locator('.bottom-body').innerText()).slice(0, 600)}\n--- editor:\n${(await ws.locator('.cm-content').first().innerText()).slice(0, 700)}`);
    });
  const tab = await ws.locator('.btab', { hasText: 'Cases' }).innerText();
  assert(/2\/2/.test(tab), tab);
  await page.screenshot({ path: path.join(shots, 'cases-pass.png') });
});

await check('progress shows the pattern table and mock-interview section', async () => {
  await ws.locator('#tab-progress').click();
  await page.waitForTimeout(800);
  const text = await ws.locator('.progress-body').innerText();
  assert(!/^null$/m.test(text), 'a literal "null" is rendered in Progress');
  assert(/DSA patterns/i.test(text) && /Mock interviews/i.test(text), text.slice(0, 400));
  await page.screenshot({ path: path.join(shots, 'progress.png') });
});

console.log(`\n${passes} passed, ${failures} failed`);
if (failures) console.log(logs.filter((l) => !l.startsWith('log:')).slice(-15).join('\n'));
await ctx.close();
fs.rmSync(profile, { recursive: true, force: true });
process.exit(failures ? 1 : 0);
