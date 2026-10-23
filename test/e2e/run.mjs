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
  for (const n of ['Message box found', 'Send button found', 'Messages detected', 'Markdown export keeps code blocks', 'Reading styles on', 'Code blocks enhanced (line numbers, wrap, toolbar)', 'Questions found in the last answer', 'Answer cards shown', 'Java runner'])
    assert(names.includes(n), `${n} not passing; got ${names.join(', ')}`);
});

await check('outline lists every turn with headings; search filters and highlights', async () => {
  await page.keyboard.press('Alt+Shift+KeyO');
  const panel = tools.locator('.panel');
  await panel.waitFor({ state: 'visible', timeout: 3000 });
  await tools.locator('.tab[data-tab="outline"]').click();
  const turns = tools.locator('.outline > .turn');
  assert((await turns.count()) === 6, `expected 6 turns, got ${await turns.count()}`);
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

await check('readability: reading styles, width containers and code-block toolbars are applied', async () => {
  const r = await page.evaluate(() => ({
    on: document.documentElement.hasAttribute('data-cx-on'),
    pres: document.querySelectorAll('main pre').length,
    cxPres: document.querySelectorAll('main pre.cx-pre').length,
    toolbars: document.querySelectorAll('cx-code-toolbar').length,
    font: getComputedStyle(document.querySelector('.font-claude-response p')).fontSize,
  }));
  assert(r.on, 'html[data-cx-on] missing');
  assert(r.cxPres === r.pres && r.toolbars === r.pres, JSON.stringify(r));
  assert(r.font === '17px', `paragraph font ${r.font}`);
});

await check('inline answers: answer card for the quiz, choices and open answers are sent to Claude', async () => {
  const card = page.locator('cx-quiz');
  await card.first().waitFor({ timeout: 5000 });
  const qs = card.locator('li.q');
  assert((await qs.count()) === 4, `questions: ${await qs.count()}`);
  await card.locator('label.opt', { hasText: 'Default methods' }).click();
  await card.locator('label.opt', { hasText: 'One' }).first().click();
  await card.locator('label.opt', { hasText: 'True' }).click();
  await card.locator('textarea').nth(3).fill('When subclasses share state or code.');
  await page.screenshot({ path: path.join(shots, 'quiz.png') });
  await card.getByRole('button', { name: 'Send answers' }).click();
  await page.waitForTimeout(800);
  const sent = (await page.evaluate(() => window.__sent ?? [])).pop() ?? '';
  assert(/Q1\. .*\nAnswer: B\) Default methods/.test(sent), sent.slice(0, 400));
  assert(/Answer: True/.test(sent) && /share state or code/.test(sent), sent.slice(0, 600));
});

await check('▶ Run in the chat: a loose Java snippet is wrapped, compiled and run locally', async () => {
  const tb = page.locator('cx-code-toolbar').last();
  await tb.getByRole('button', { name: '▶ Run' }).click();
  const out = page.locator('cx-run .box');
  await out.locator('.status.ok, .status.err').waitFor({ timeout: 30000 });
  const text = await out.innerText();
  await page.screenshot({ path: path.join(shots, 'run-inline.png') });
  assert(/✓ exit 0/.test(text) && text.includes('[1, 2, 3]'), text.slice(0, 300));
});

await check('▶ Run is offered on Java blocks only (not on Input/Output examples)', async () => {
  const visible = await page.locator('cx-code-toolbar').evaluateAll((els) => els.map((e) => !e.shadowRoot.querySelector('[data-act="run"]').hidden));
  assert(JSON.stringify(visible) === JSON.stringify([false, false, true, true]), JSON.stringify(visible));
});

await check('workspace: compile and run the starter with input', async () => {
  // the exercise's starter block (third code block) -> Open in workspace
  await page.locator('cx-code-toolbar').nth(2).getByRole('button', { name: 'Open in workspace' }).click();
  await ws.locator('#panel').waitFor({ state: 'visible' });
  await page.waitForTimeout(1500);
  const choice = ws.locator('.choice').first();
  if (await choice.isVisible().catch(() => false)) await choice.click();
  await page.waitForTimeout(800);
  const files = await ws.locator('.file-name').allInnerTexts();
  assert(files.some((f) => f.includes('Main.java')), `files: ${files}`);
  await ws.locator('button', { hasText: 'Input' }).first().click();
  await ws.locator('textarea.stdin').fill('3\n1 2 3\n');
  await ws.locator('button', { hasText: '▶ Run' }).first().click();
  await ws.locator('.run-status').waitFor({ timeout: 30000 });
  const out = await ws.locator('.bottom-body').innerText();
  assert(/exit code 0/.test(out) && /^0$/m.test(out), out.slice(0, 300));
});

await check('tools step aside while the workspace is open', async () => {
  await page.waitForTimeout(1200);
  assert(!(await tools.locator('.fab').isVisible()), 'tools button still visible over the workspace');
});

await check('progress shows mock interviews and no stray "null"', async () => {
  await ws.locator('#tab-progress').click();
  await page.waitForTimeout(800);
  const text = await ws.locator('.progress-body').innerText();
  assert(/Mock interviews/i.test(text), text.slice(0, 400));
  assert(!/^null$/m.test(text), 'a literal "null" is rendered in Progress');
  assert(!/DSA/.test(text), 'DSA leftovers in Progress');
});

console.log(`\n${passes} passed, ${failures} failed`);
if (failures) console.log(logs.filter((l) => !l.startsWith('log:')).slice(-15).join('\n'));
await ctx.close();
fs.rmSync(profile, { recursive: true, force: true });
process.exit(failures ? 1 : 0);
