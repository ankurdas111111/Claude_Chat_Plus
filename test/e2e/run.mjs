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
  // Windows the extension opens itself can miss page.route; a dead address keeps them off the real site.
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, '--host-resolver-rules=MAP claude.ai 127.0.0.1:9'],
};
const ctx = await launch();
await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'https://claude.ai' });
// What claude.ai's saved-chat API answers, per conversation id (missing: 404, like a chat it does not have).
const savedChat = {};
let apiReads = 0;
await ctx.route('https://claude.ai/**', (route) => {
  const u = new URL(route.request().url());
  if (u.pathname.startsWith('/api/')) {
    const headers = { date: new Date().toUTCString() };
    if (u.pathname === '/api/organizations') return route.fulfill({ contentType: 'application/json', headers, body: JSON.stringify([{ uuid: 'org-e2e' }]) });
    const chat = /^\/api\/organizations\/org-e2e\/chat_conversations\/([\w-]+)$/.exec(u.pathname);
    if (chat && savedChat[chat[1]]) return (apiReads += 1), route.fulfill({ contentType: 'application/json', headers, body: JSON.stringify(savedChat[chat[1]]) });
    return route.fulfill({ status: 404, contentType: 'application/json', headers, body: '{"error":"not_found"}' });
  }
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

await check('save a message (☆) and see it in Saved', async () => {
  await tools.locator('.outline > .turn').nth(3).locator('button[aria-label="Save this message"]').click();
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
  assert(!/^\s*java\s*$/m.test(md), 'claude.ai code label leaked into the export');
  assert(!/Claude responded/.test(md), 'screen-reader-only heading leaked into the export');
  assert(md.includes('```java\nList<Integer> xs'), 'wrapped code block missing');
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

await check('full width: an empty sidebar gutter left of the chat is closed', async () => {
  const before = await page.evaluate(() => {
    const main = document.querySelector('main');
    const shell = document.createElement('div');
    shell.id = 'shell';
    shell.style.paddingLeft = '260px';
    main.replaceWith(shell);
    shell.append(main);
    return main.getBoundingClientRect().left;
  });
  await page.waitForTimeout(1200);
  const after = await page.evaluate(() => ({ left: document.querySelector('main').getBoundingClientRect().left, marked: document.getElementById('shell').hasAttribute('data-cx-offset') }));
  assert(before >= 260 && after.left < 40 && after.marked, JSON.stringify({ before, after }));
  await page.evaluate(() => {
    const shell = document.getElementById('shell');
    shell.replaceWith(document.querySelector('main'));
  });
  await page.waitForTimeout(500);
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

await check('quick-reply pills hide while you read older messages, show at the bottom', async () => {
  const shown = () => page.evaluate(() => { const q = document.querySelector('cx-quick'); return !!q && getComputedStyle(q).display !== 'none'; });
  await page.evaluate(() => (document.querySelector('main').scrollTop = 0));
  await page.waitForTimeout(400);
  const top = await shown();
  await page.evaluate(() => { const m = document.querySelector('main'); m.scrollTop = m.scrollHeight; });
  await page.waitForTimeout(400);
  const bottom = await shown();
  assert(top === false && bottom === true, JSON.stringify({ top, bottom }));
});

await check('a reply box that spans the window: floating buttons and chips sit above it, never on it', async () => {
  const measure = () => page.evaluate(() => {
    const r = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return { left: b.left, right: b.right, top: b.top, bottom: b.bottom, width: b.width }; };
    const chips = [...(document.querySelector('cx-quick')?.shadowRoot.querySelectorAll('button') ?? [])].map(r);
    return {
      box: r(document.querySelector('fieldset')),
      launch: r(document.getElementById('claude-java-ide-host').shadowRoot.querySelector('.launch')),
      fab: r(document.getElementById('ccp-tools-host').shadowRoot.querySelector('.fab')),
      chipsRight: Math.max(0, ...chips.map((c) => c.right)),
      vh: innerHeight,
    };
  });
  const home = await measure();
  assert(home.launch.top > home.box.top && home.vh - home.launch.bottom < 20, `narrow reply box: buttons should stay in the corner ${JSON.stringify(home)}`);
  await page.evaluate(() => { const f = document.querySelector('fieldset'); f.dataset.w = f.style.width; f.style.width = 'calc(100vw - 28px)'; const m = document.querySelector('main'); m.scrollTop = m.scrollHeight; });
  await page.waitForTimeout(1500);
  const m = await measure();
  await page.evaluate(() => { const f = document.querySelector('fieldset'); f.style.width = f.dataset.w; });
  await page.waitForTimeout(1300);
  const back = await measure();
  assert(m.launch.bottom <= m.box.top && m.fab.bottom <= m.box.top, `buttons overlap the reply box ${JSON.stringify(m)}`);
  assert(m.fab.right <= m.launch.left, `menu button overlaps the workspace button ${JSON.stringify(m)}`);
  assert(m.chipsRight > 0 && m.chipsRight <= m.fab.left, `chips run under the buttons ${JSON.stringify(m)}`);
  assert(back.vh - back.launch.bottom < 20, `buttons did not return to the corner ${JSON.stringify(back)}`);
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

await check('quiz grading from Claude updates the concept map and saves wrong answers for review', async () => {
  // play Claude's grading reply to the answers sent above
  await page.evaluate(() => {
    const m = document.createElement('div');
    m.className = 'font-claude-response';
    m.setAttribute('data-is-streaming', 'false');
    m.innerHTML = '<p>1. ✅ Correct: default methods arrived in Java 8.</p><p>2. ❌ Incorrect. A class can extend only one abstract class, but you picked One... wait, that is right.</p><p>3. ✅ Correct.</p><p>4. ✅ Good answer.</p>';
    const u = document.createElement('div');
    u.setAttribute('data-testid', 'user-message');
    u.innerHTML = '<p>Here are my answers</p>';
    document.querySelector('main').append(u, m);
  });
  await page.waitForTimeout(2500);
  const sw = ctx.serviceWorkers()[0];
  const data = await sw.evaluate(() => chrome.storage.local.get(['mistakes', 'ccpEvidence', 'ccpPendingQuiz']));
  const auto = (data.mistakes ?? []).filter((m) => m.auto);
  assert(auto.length === 1 && /abstract classes can a class extend/.test(auto[0].title), JSON.stringify(auto).slice(0, 400));
  assert(/I answered: A\) One/.test(auto[0].what), auto[0].what);
  const kinds = (data.ccpEvidence ?? []).map((e) => `${e.kind}:${e.concept}`);
  assert(kinds.includes('quiz-right:interfaces') && kinds.some((k) => k.startsWith('quiz-wrong:')), kinds.join(' '));
  assert(!Object.keys(data.ccpPendingQuiz ?? {}).length, 'pending quiz not cleared');
  // the results card under the grading reply
  const card = page.locator('cx-results .card');
  await card.waitFor({ timeout: 5000 });
  const cardText = await card.innerText();
  assert(/3\/4 right/.test(cardText) && /\+33 XP/.test(cardText), cardText.slice(0, 300));
  await page.screenshot({ path: path.join(shots, 'results-card.png') });
  await page.keyboard.press('Alt+Shift+KeyO');
  await tools.locator('.tab[data-tab="concepts"]').click();
  await page.waitForTimeout(400);
  const hud = await tools.locator('.hud').innerText();
  await page.screenshot({ path: path.join(shots, 'concepts.png') });
  assert(kinds.includes('quiz-wrong:abstract') && !kinds.includes('quiz-wrong:classes'), `wrong answer should count against Abstract classes only: ${kinds.join(' ')}`);
  assert(/Level 1 · Novice/.test(hud) && /33 XP/.test(hud) && /1-day streak/.test(hud) && /1 mistake due/.test(hud), hud);
  await tools.locator('.x').click();
  // correct a misread grade: question 2 was right after all
  await card.locator('li').nth(1).getByRole('button', { name: '✓' }).click();
  await page.waitForFunction(() => /4\/4 right/.test(document.querySelector('cx-results').shadowRoot.textContent), null, { timeout: 5000 });
  const after = await sw.evaluate(() => chrome.storage.local.get(['mistakes', 'ccpEvidence', 'ccpActivity']));
  assert(!(after.mistakes ?? []).some((m) => m.auto && /abstract classes can a class extend/.test(m.title)), 'mistake not removed after correction');
  assert(!(after.ccpEvidence ?? []).some((e) => e.kind === 'quiz-wrong'), 'quiz-wrong evidence not removed');
  assert(/\+40 XP/.test(await card.innerText()), await card.innerText());
});

await check('doubts: select text, Explain opens the doubts chat in its own full-size window, the doubt is sent there, the pills switch both ways', async () => {
  const sw = ctx.serviceWorkers()[0];
  /** The lesson window and the doubts window as the browser reports them (doubts: null until it exists). */
  const windows = () =>
    sw.evaluate(async () => {
      const link = Object.values((await chrome.storage.local.get('ccpDoubtLinks')).ccpDoubtLinks ?? {})[0];
      const [lessonTab] = await chrome.tabs.query({ url: 'https://claude.ai/chat/e2e-conv-1' });
      const doubtTab = link?.doubtTabId != null ? await chrome.tabs.get(link.doubtTabId).catch(() => null) : null;
      return { lesson: await chrome.windows.get(lessonTab.windowId), doubts: doubtTab ? await chrome.windows.get(doubtTab.windowId) : null };
    });
  const frame = (w) => JSON.stringify([w.left, w.top, w.width, w.height, w.state]);
  const lessonBefore = (await windows()).lesson;
  const para = page.locator('.font-claude-response p', { hasText: 'A sliding window keeps a range' });
  await para.scrollIntoViewIfNeeded();
  const box = await para.boundingBox();
  await page.mouse.move(box.x + 4, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width - 4, box.y + box.height / 2, { steps: 8 });
  await page.mouse.up();
  await tools.locator('.sel-pop').waitFor({ timeout: 3000 });
  const [side] = await Promise.all([ctx.waitForEvent('page', { timeout: 15000 }), tools.locator('.sel-pop').getByRole('button', { name: 'Explain' }).click()]);
  await side.goto('https://claude.ai/new').catch(() => {});
  const sideLogs = [];
  side.on('console', (m) => sideLogs.push(`${m.type()}: ${m.text()}`));
  await side.waitForFunction(() => (window.__sent ?? []).length > 0, null, { timeout: 20000 }).catch(async () => {
    const links = await sw.evaluate(() => chrome.storage.local.get('ccpDoubtLinks'));
    const box = await side.evaluate(() => ({ url: location.href, box: document.querySelector('.ProseMirror')?.innerText, host: !!document.getElementById('claude-java-ide-host') }));
    const toast = await tools.locator('.toast').allInnerTexts().catch(() => []);
    throw new Error(`no doubt sent. side=${JSON.stringify(box)} links=${JSON.stringify(links)} toasts=${JSON.stringify(toast)} logs=${sideLogs.join(' | ')}`);
  });
  const sent = await side.evaluate(() => window.__sent[0]);
  const wsOpen = await side.evaluate(() => {
    const p = document.getElementById('claude-java-ide-host')?.shadowRoot?.getElementById('panel');
    return !!p && !p.hidden;
  });
  assert(!wsOpen, 'the workspace opened itself in the doubts window and covers the answer');
  assert(/^This is my doubts chat/.test(sent) && /> A sliding window keeps a range/.test(sent) && /My doubt: Explain this simply/.test(sent), sent.slice(0, 300));
  // No split screen: the lesson window is exactly as it was, and the doubts chat fills the screen in its own window.
  const opened = await windows();
  assert(frame(opened.lesson) === frame(lessonBefore), `the lesson window was moved or resized: ${frame(lessonBefore)} -> ${frame(opened.lesson)}`);
  assert(opened.doubts && opened.doubts.id !== opened.lesson.id, 'the doubts chat is not in its own window');
  assert(opened.doubts.type === 'normal' && ['maximized', 'fullscreen'].includes(opened.doubts.state), `doubts window: ${opened.doubts.type}, ${opened.doubts.state}, ${opened.doubts.width}x${opened.doubts.height}`);
  await side.waitForTimeout(2500);
  const pill = side.locator('#ccp-tools-host .switch');
  assert(/Back to lesson/.test(await pill.innerText()), await pill.innerText());
  await page.waitForTimeout(1500);
  const lessonPill = await tools.locator('.switch').innerText();
  assert(/Doubts chat\s*1/.test(lessonPill), lessonPill);
  // The pills take you to and fro; a minimised or part-width window comes back full size.
  const focusedWindow = () => sw.evaluate(async () => (await chrome.windows.getLastFocused()).id);
  await sw.evaluate((id) => chrome.windows.update(id, { state: 'normal', width: 700, height: 600 }), opened.lesson.id);
  await pill.click();
  await page.waitForTimeout(1500);
  const back = await windows();
  assert(['maximized', 'fullscreen'].includes(back.lesson.state), `Back to lesson left the lesson window ${back.lesson.state} at ${back.lesson.width}x${back.lesson.height}`);
  assert((await focusedWindow()) === back.lesson.id, 'Back to lesson did not bring the lesson window forward');
  await sw.evaluate((id) => chrome.windows.update(id, { state: 'minimized' }), back.doubts.id);
  await tools.locator('.switch').click();
  await page.waitForTimeout(1500);
  const again = await windows();
  assert(['maximized', 'fullscreen'].includes(again.doubts.state), `the Doubts pill left the doubts window ${again.doubts.state}`);
  assert((await focusedWindow()) === again.doubts.id, 'the Doubts pill did not bring the doubts window forward');
  assert(['maximized', 'fullscreen'].includes(again.lesson.state), `the lesson window was changed while showing the doubts chat: ${again.lesson.state}`);
  // a second doubt goes to the same side chat
  await page.evaluate(() => window.getSelection().removeAllRanges());
  await para.dblclick();
  await tools.locator('.sel-pop input').click();
  await tools.locator('.sel-pop input').fill('is it O(n)?');
  await page.keyboard.press('Enter');
  await side.waitForFunction(() => (window.__sent ?? []).length > 1, null, { timeout: 20000 });
  const second = await side.evaluate(() => window.__sent[1]);
  assert(/My doubt: is it O\(n\)\?/.test(second) && !/This is my doubts chat/.test(second), second);
  assert(ctx.pages().length === 2, `pages: ${ctx.pages().length}`);
  await side.screenshot({ path: path.join(shots, 'doubts-side.png') });
  await side.close();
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

await check('▶ Run pressed by a page script (no click or key press) does not run code', async () => {
  // Transient user activation lasts about 5 s after the last real input, and Playwright's evaluate() itself
  // counts as a gesture in Chromium: the page script presses Run from a timer that fires after both expired.
  await page.evaluate(() => {
    setTimeout(() => {
      const bar = document.querySelectorAll('cx-code-toolbar');
      bar[bar.length - 1].shadowRoot.querySelector('[data-act="run"]').click();
    }, 6500);
  });
  const out = page.locator('cx-run .box').last();
  await page.waitForFunction(() => [...document.querySelectorAll('cx-run')].some((r) => /your own click/.test(r.shadowRoot?.textContent ?? '')), null, { timeout: 15000 });
  const text = await out.innerText();
  assert(/Not run/.test(text) && /your own click/.test(text) && !/✓ exit 0/.test(text) && !/not available/.test(text), text.slice(0, 300));
  // a real click still runs it
  await page.locator('cx-code-toolbar').last().getByRole('button', { name: '▶ Run' }).click();
  await out.locator('.status.ok').waitFor({ timeout: 30000 });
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

await check('workspace: Run key cap, Tests empty cause and starter, elapsed seconds, Copy output, Problems badge and jump to line', async () => {
  const chipText = () => ws.locator('.chip').first().innerText();
  const setCode = async (code) => {
    await ws.locator('.cm-content').first().click();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.insertText(code);
    await page.waitForTimeout(200);
  };
  const runBtn = ws.locator('.code-view .toolbar .btn.primary');
  assert((await runBtn.locator('.keycap').count()) === 1 && /Ctrl|⌘/.test((await runBtn.getAttribute('title')) ?? ''), 'Run has no key cap or key in its title');
  // Tests tab before any test run: the cause, the starter action and the Run key.
  await ws.locator('.btab', { hasText: 'Tests' }).click();
  const empty = ws.locator('.bottom-body');
  assert(/No tests yet/.test(await empty.innerText()) && (await empty.getByRole('button', { name: 'Insert test starter' }).count()) === 1 && (await empty.locator('.keycap').count()) === 1, await empty.innerText());
  // A slow run counts seconds; the empty Tests copy never shows while it runs; the count is gone after.
  await setCode('public class Main { public static void main(String[] a) throws Exception { Thread.sleep(2600); System.out.println("slept"); } }');
  await runBtn.click();
  await page.waitForFunction(() => /^Running… \d+ s/.test(document.querySelector('#claude-java-ide-host').shadowRoot.querySelector('.chip')?.textContent ?? ''), null, { timeout: 8000 });
  await ws.locator('.btab', { hasText: 'Tests' }).click();
  assert(!/Insert test starter|No tests yet/.test(await empty.innerText()), 'empty Tests copy shown during a run');
  await ws.locator('.run-status').waitFor({ timeout: 30000 });
  const after = await chipText();
  assert(/^Ran/.test(after) && !/Running/.test(after) && (await ws.locator('.chip .elapsed').count()) === 0, `chip after the run: ${after}`);
  // Output: Copy output.
  const copy = ws.locator('.output').getByRole('button', { name: 'Copy output' });
  await copy.click();
  await page.waitForTimeout(300);
  assert((await ws.locator('.output .run-status .btn').innerText()) === 'Copied', 'Copy output did not say Copied');
  // Problems: a compile error shows a count badge on the tab; the row jumps to its line; a fix removes the badge.
  await setCode('public class Main {\n    public static void main(String[] a) {\n        int x = "s";\n    }\n}');
  await ws.getByRole('button', { name: 'Compile', exact: true }).click();
  await page.waitForFunction(() => /Compilation failed/.test(document.querySelector('#claude-java-ide-host').shadowRoot.querySelector('.chip')?.textContent ?? ''), null, { timeout: 30000 });
  await ws.locator('.btab', { hasText: 'Output' }).click();
  assert((await ws.locator('.btab .count.err').innerText()) === '1', 'no error badge on the Problems tab while another tab is open');
  // The tab row stays on one line: badge beside the label, cursor info on one row.
  const row = await ws.locator('.bottom-tabs').evaluate((bar) => {
    const box = (el) => el.getBoundingClientRect();
    const p = box(bar.querySelector('.btab')), b = box(bar.querySelector('.btab .count')), o = box(bar.querySelectorAll('.btab')[1]), c = box(bar.querySelector('.cursor-info'));
    return { badgeBeside: b.left >= p.left + 20 && b.bottom <= p.bottom, sameHeight: Math.abs(p.height - o.height) < 2, cursorOneLine: c.height < 20 };
  });
  assert(row.badgeBeside && row.sameHeight && row.cursorOneLine, `tab row wraps: ${JSON.stringify(row)}`);
  await ws.locator('.bottom-tabs').screenshot({ path: path.join(shots, 'workspace-problems-header.png') });
  await ws.locator('.btab', { hasText: 'Problems' }).click();
  await ws.locator('.problem-loc').first().click();
  await page.waitForTimeout(300);
  assert(/Ln 3,/.test(await ws.locator('.cursor-info').getAttribute('title')), `cursor after the jump: ${await ws.locator('.cursor-info').getAttribute('title')}`);
  await setCode('public class Main {\n    public static void main(String[] a) {\n        int x = 1;\n        System.out.println(x);\n    }\n}');
  await ws.getByRole('button', { name: 'Compile', exact: true }).click();
  await page.waitForFunction(() => /^Compiled/.test(document.querySelector('#claude-java-ide-host').shadowRoot.querySelector('.chip')?.textContent ?? ''), null, { timeout: 30000 });
  assert((await ws.locator('.btab .count').count()) === 0, 'a badge stayed after the fix');
});

await check('editor: Format re-indents the file, toolbar fits on one row, design tabs explain themselves', async () => {
  await ws.locator('.cm-content').first().click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.insertText('public class Main {\npublic static void main(String[] args) {\nint x = 1;\nSystem.out.println(x);\n}\n}');
  await ws.getByRole('button', { name: 'More code actions' }).click();
  await ws.getByRole('menuitem', { name: /Format code/ }).click();
  await page.waitForTimeout(300);
  const code = await ws.locator('.cm-content').first().innerText();
  assert(code.includes('\n    public static void main') && code.includes('\n        int x = 1;'), code);
  // one row: every visible item's vertical centre within a few pixels of the others
  const spread = await ws.locator('.code-view .toolbar').evaluate((tb) => {
    const mids = [...tb.children].filter((c) => c.offsetParent).map((c) => { const r = c.getBoundingClientRect(); return r.top + r.height / 2; });
    return Math.max(...mids) - Math.min(...mids);
  });
  assert(spread < 8, `toolbar wraps (centres spread ${spread}px)`);
  // ⋯ menu: Escape closes it (and only it); a click in the chat closes it too
  const more = ws.locator('.more-menu');
  const layout = () => ws.locator('#panel').getAttribute('data-layout');
  const before = await layout();
  await ws.getByRole('button', { name: 'More code actions' }).click();
  assert(await more.isVisible(), 'menu did not open');
  await page.keyboard.press('Escape');
  assert(!(await more.isVisible()) && (await layout()) === before, `Escape: menu ${await more.isVisible()}, layout ${await layout()}`);
  await ws.getByRole('button', { name: 'More code actions' }).click();
  await page.waitForTimeout(150); // the outside-click listener starts one tick after opening
  await page.mouse.click(200, 300);
  await page.waitForTimeout(200);
  assert(!(await more.isVisible()), 'click in the chat did not close the menu');
  assert(/drawn from your code/.test(await ws.locator('#tab-lld').getAttribute('title')), 'Design tab tooltip missing');
  assert((await ws.locator('#tab-lld').innerText()).trim() === 'Design', 'tab should be called Design');
  assert(!(await ws.locator('#tab-hld').isVisible()), 'System design tab should hide for non-HLD work');
});

await check('editor: no suggestions while typing by default; Ctrl+Space lists names only; the ⋯ option turns typing suggestions on', async () => {
  const tip = ws.locator('.cm-tooltip-autocomplete');
  const typeAtEnd = async (text) => {
    await ws.locator('.cm-content').first().click();
    await page.keyboard.press('ControlOrMeta+End');
    await page.keyboard.press('Enter');
    await page.keyboard.type(text, { delay: 40 });
    await page.waitForTimeout(400);
  };
  await typeAtEnd('Has');
  assert(!(await tip.isVisible()), 'suggestions popped up while typing with the option off');
  await page.keyboard.press('Control+Space');
  await tip.waitFor({ timeout: 3000 });
  const listed = await tip.innerText();
  assert(/HashMap/.test(listed), `Ctrl+Space did not list HashMap: ${listed.slice(0, 200)}`);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Backspace'); await page.keyboard.press('Backspace'); await page.keyboard.press('Backspace');
  await page.keyboard.type('ma', { delay: 40 });
  await page.keyboard.press('Control+Space');
  await tip.waitFor({ timeout: 3000 });
  assert(!/Map \(HashMap\)/.test(await tip.innerText()), 'snippet bodies offered while the option is off');
  await page.keyboard.press('Escape');
  // turn it on: typing opens the list again (and the snippet is back)
  await ws.getByRole('button', { name: 'More code actions' }).click();
  await ws.locator('.more-menu label', { hasText: 'Suggest while typing' }).click();
  await page.keyboard.press('Escape');
  await typeAtEnd('ma');
  await tip.waitFor({ timeout: 3000 });
  assert(/Map \(HashMap\)/.test(await tip.innerText()), 'snippet missing with the option on');
  await page.keyboard.press('Escape');
  // back off for the rest of the suite, and leave the file as Format left it
  await ws.getByRole('button', { name: 'More code actions' }).click();
  await ws.locator('.more-menu label', { hasText: 'Suggest while typing' }).click();
  await page.keyboard.press('Escape');
  for (let k = 0; k < 6; k++) await page.keyboard.press('Backspace');
});

await check('collect: asks Claude for the full code, loads the reply as one runnable project and compiles it', async () => {
  const n = (await page.evaluate(() => window.__sent ?? [])).length;
  await ws.locator('button', { hasText: 'Collect' }).first().click();
  await page.waitForFunction((k) => (window.__sent ?? []).length > k, n, { timeout: 5000 });
  const asked = (await page.evaluate(() => window.__sent)).pop();
  assert(/complete, up-to-date code for the exercise we are working on now/.test(asked) && /the latest class or design we have been building together/.test(asked) && /\/\/ Exercise: <short name of this exercise>/.test(asked) && /\/\/ File: Name\.java/.test(asked), asked.slice(0, 300));
  // Claude answers with every file (several in one block, as asked)
  await page.evaluate((text) => {
    const u = document.createElement('div');
    u.setAttribute('data-testid', 'user-message');
    u.textContent = text; // what claude.ai shows: the request that was sent
    const m = document.createElement('div');
    m.className = 'font-claude-response';
    m.setAttribute('data-is-streaming', 'true');
    m.textContent = 'Here are the files.';
    const code = (s) => { const pre = document.createElement('pre'); const c = document.createElement('code'); c.className = 'language-java'; c.textContent = s; pre.append(c); return pre; };
    window.__finishReply = () => {
    m.append(code('// File: Shape.java\npublic interface Shape {\n    double area();\n}\n\n// File: Circle.java\npublic class Circle implements Shape {\n    private final double r;\n    public Circle(double r) { this.r = r; }\n    public double area() { return Math.PI * r * r; }\n}\n\n// File: Main.java\nimport java.util.*;\n\npublic class Main {\n    public static void main(String[] args) {\n        List<Shape> shapes = List.of(new Circle(1), new Circle(2));\n        System.out.printf("%.2f%n", shapes.stream().mapToDouble(Shape::area).sum());\n    }\n}'));
    const mastery = document.createElement('pre');
    const mc = document.createElement('code');
    mc.className = 'language-mastery';
    mc.textContent = '{"interfaces": {"level": "strong", "why": "PricingStrategy injected cleanly"}, "npe": {"level": "weak", "why": "called .get() on a non-Optional"}, "generics": "not-seen"}';
    mastery.append(mc);
    m.append(mastery);
    };
    window.__reply = m;
    document.querySelector('main').append(u, m);
  }, asked);
  // Claude streams: a pause mid-answer must not apply (or drop) the request ...
  await page.waitForTimeout(1200);
  await page.evaluate(() => window.__finishReply());
  await page.waitForTimeout(1200);
  // ... and the end of the answer is only its action bar appearing, while the page's streaming flag stays stale
  // (claude.ai, 30-Nov-2026: ⇣ Collect waited forever on a finished answer).
  await page.evaluate(() => {
    const bar = document.createElement('div');
    bar.setAttribute('data-testid', 'message-actions');
    bar.setAttribute('role', 'toolbar');
    window.__reply.append(bar);
  });
  await page.waitForFunction(() => /Compiled|compiled|Compilation/.test(document.querySelector('#claude-java-ide-host').shadowRoot.querySelector('.chip')?.textContent ?? ''), null, { timeout: 30000 });
  const files = (await ws.locator('.file-list:not(.refs) .file-name').allInnerTexts()).map((s) => s.trim());
  const refs = (await ws.locator('.file-list.refs .file-name').allInnerTexts()).map((s) => s.trim());
  assert(files.filter((f) => f.endsWith('Main.java')).length === 1 && files.some((f) => f.endsWith('Shape.java')) && files.some((f) => f.endsWith('Circle.java')), `files: ${files}`);
  assert(refs.some((r) => r.includes('Main (before Collect).java')), `refs: ${refs}`);
  const chip = await ws.locator('.chip').first().innerText();
  assert(/^Compiled/.test(chip), `compile: ${chip}`);
  // the request + full-code reply are hidden from the lesson, with a one-line marker
  const vis = () => page.evaluate(() => {
    const turns = [...document.querySelectorAll('[data-testid="user-message"], .font-claude-response')];
    return turns.slice(-2).map((el) => getComputedStyle(el).display !== 'none' && !el.closest('[data-ccp-hidden]'));
  });
  assert(JSON.stringify(await vis()) === '[false,false]', `collect turns still visible: ${await vis()}`);
  const mark = page.locator('cx-collapsed .m');
  assert(/Collect request and Claude's full code/.test(await mark.innerText()), await mark.innerText());
  await mark.getByRole('button', { name: 'Show' }).click();
  assert(JSON.stringify(await vis()) === '[true,true]', `Show did not reveal both: ${await vis()}`);
  await mark.getByRole('button', { name: 'Hide' }).click();
  assert(JSON.stringify(await vis()) === '[false,false]', 'Hide did not hide both');
  // Claude's ratings land in the workspace Java tab
  await ws.locator('#tab-java').click();
  await page.waitForTimeout(800);
  const java = ws.locator('[data-view="java"]');
  const ifaceRow = java.locator('.concept', { hasText: 'Interfaces & default methods' });
  assert(/●/.test(await ifaceRow.locator('.st-icon').innerText()), `interfaces not learned: ${await ifaceRow.innerText()}`);
  const text = await java.innerText();
  assert(!/Operators & expressions|JVM memory/.test(text), 'non-LLD topics shown');
  assert(!/Dependency injection|Strategy/.test(text) && /Interfaces & default methods/.test(text), 'Java sheet should hold the language only (design topics live in the LLD sheet)');
  await page.screenshot({ path: path.join(shots, 'java-tab.png') });
  // the Design tab draws the collected classes and runs the design checks
  await ws.locator('#tab-lld').click();
  await page.waitForTimeout(600);
  const design = ws.locator('.live-design-view');
  const svgText = await design.locator('svg').first().textContent();
  assert(/Circle/.test(svgText) && /Shape/.test(svgText) && /Main/.test(svgText), `diagram: ${svgText?.slice(0, 200)}`);
  assert(/3 types/.test(await design.locator('.pane-hdr').innerText()), await design.locator('.pane-hdr').innerText());
  assert(/No design smells found|Fix:/.test(await design.locator('.checks').innerText()), 'checks missing');
  await page.screenshot({ path: path.join(shots, 'design-tab.png') });
  // LLD sheet: principles/patterns/skills, separate from the Java sheet
  await ws.locator('#tab-lldsheet').click();
  await page.waitForTimeout(600);
  const lld = await ws.locator('[data-view="lldsheet"]').innerText();
  fs.writeFileSync(path.join(shots, 'lld-sheet.txt'), lld);
  assert(/LLD principles, patterns/i.test(lld) && /Strategy/.test(lld) && /Dependency inversion/.test(lld) && /Clarifying requirements/.test(lld), lld.slice(0, 300));
  assert(!/Primitive types|Strings, StringBuilder/.test(lld), 'Java topics leaked into the LLD sheet');
  await page.screenshot({ path: path.join(shots, 'lld-sheet.png') });
  await ws.locator('#tab-code').click();
  await ws.locator('textarea.stdin').fill('');
  const before = await ws.locator('.bottom-body').innerText();
  await ws.locator('button', { hasText: '▶ Run' }).first().click();
  await page.waitForFunction((b) => {
    const t = document.querySelector('#claude-java-ide-host').shadowRoot.querySelector('.bottom-body')?.innerText ?? '';
    return t !== b && /exit code|failed|error/i.test(t);
  }, before, { timeout: 30000 });
  const out = await ws.locator('.bottom-body').innerText();
  assert(/exit code 0/.test(out) && /15\.71/.test(out), out.slice(0, 300));
});

await check('collect all exercises: each exercise is saved on its own with its own Main, picked from the header and run separately', async () => {
  const n = (await page.evaluate(() => window.__sent ?? [])).length;
  await ws.getByRole('button', { name: 'More ways to collect' }).click();
  await ws.locator('.collect-menu .menu-item', { hasText: 'All exercises' }).click();
  await page.waitForFunction((k) => (window.__sent ?? []).length > k, n, { timeout: 5000 });
  const asked = (await page.evaluate(() => window.__sent)).pop();
  assert(/every exercise in this conversation so far/.test(asked) && /\/\/ Exercise: <short name>/.test(asked), asked.slice(0, 300));
  await page.evaluate((text) => {
    const u = document.createElement('div');
    u.setAttribute('data-testid', 'user-message');
    u.textContent = text;
    const m = document.createElement('div');
    m.className = 'font-claude-response';
    const code = (s) => { const pre = document.createElement('pre'); const c = document.createElement('code'); c.className = 'language-java'; c.textContent = s; pre.append(c); return pre; };
    m.append(
      code('// Exercise: Bank account\n// File: Account.java\npublic class Account {\n    private long b;\n    void deposit(long x) { b += x; }\n    long balance() { return b; }\n}'),
      code('// Exercise: Bank account\n// File: Main.java\npublic class Main {\n    public static void main(String[] args) {\n        Account a = new Account();\n        a.deposit(70);\n        System.out.println("balance " + a.balance());\n    }\n}'),
      code('// Exercise: Shapes\n// File: Shape.java\npublic interface Shape {\n    double area();\n}\n\n// Exercise: Shapes\n// File: Circle.java\npublic class Circle implements Shape {\n    private final double r;\n    public Circle(double r) { this.r = r; }\n    public double area() { return Math.PI * r * r; }\n}\n\n// Exercise: Shapes\n// File: Main.java\nimport java.util.*;\n\npublic class Main {\n    public static void main(String[] args) {\n        List<Shape> shapes = List.of(new Circle(1), new Circle(2));\n        System.out.printf("%.2f%n", shapes.stream().mapToDouble(Shape::area).sum());\n    }\n}'),
    );
    const bar = document.createElement('div');
    bar.setAttribute('data-testid', 'message-actions');
    bar.setAttribute('role', 'toolbar');
    m.append(bar);
    document.querySelector('main').append(u, m);
  }, asked);
  const pick = ws.locator('#exercisePick');
  await pick.waitFor({ state: 'visible', timeout: 20000 });
  // Collect compiles the open exercise; switching waits for that
  await page.waitForFunction(() => /^(Compiled|Compilation failed)/.test(document.querySelector('#claude-java-ide-host').shadowRoot.querySelector('.chip')?.textContent ?? ''), null, { timeout: 30000 });
  const opts = (await pick.locator('option').allInnerTexts()).map((s) => s.trim());
  assert(opts.length === 2 && opts.includes('Bank account'), `picker: ${opts}`);
  // the open exercise kept only its own classes: nothing from the bank account leaked in
  const files = (await ws.locator('.file-list:not(.refs) .file-name').allInnerTexts()).map((s) => s.trim());
  assert(files.some((f) => f.endsWith('Circle.java')) && !files.some((f) => f.endsWith('Account.java')), `files: ${files}`);
  const shapes = await pick.inputValue();
  // the other exercise opens with its own files and runs its own Main
  await pick.selectOption({ label: 'Bank account' });
  await page.waitForFunction(() => [...document.querySelector('#claude-java-ide-host').shadowRoot.querySelectorAll('.file-list:not(.refs) .file-name')].some((e) => /Account\.java/.test(e.textContent)), null, { timeout: 5000 });
  const bank = (await ws.locator('.file-list:not(.refs) .file-name').allInnerTexts()).map((s) => s.trim());
  assert(bank.length === 2 && !bank.some((f) => f.endsWith('Circle.java')), `bank files: ${bank}`);
  const before = await ws.locator('.bottom-body').innerText();
  await ws.locator('button', { hasText: '▶ Run' }).first().click();
  // wait for the program's result, not the compile step ("No compiler errors" would match /error/)
  await page.waitForFunction((b) => {
    const t = document.querySelector('#claude-java-ide-host').shadowRoot.querySelector('.bottom-body')?.innerText ?? '';
    return t !== b && /exit code|Run failed|Compilation failed/i.test(t);
  }, before, { timeout: 30000 });
  const out = await ws.locator('.bottom-body').innerText();
  assert(/exit code 0/.test(out) && /balance 70/.test(out), out.slice(0, 300));
  // back to the shapes exercise for the rest of the suite
  await pick.selectOption(shapes);
  await page.waitForFunction(() => [...document.querySelector('#claude-java-ide-host').shadowRoot.querySelectorAll('.file-list:not(.refs) .file-name')].some((e) => /Circle\.java/.test(e.textContent)), null, { timeout: 5000 });
});

await check('collect this exercise after the chat moved on: the new exercise opens on its own, the open one stays as it was', async () => {
  const pick = ws.locator('#exercisePick');
  const shapes = await pick.inputValue();
  const n = (await page.evaluate(() => window.__sent ?? [])).length;
  await ws.locator('button', { hasText: 'Collect' }).first().click();
  await page.waitForFunction((k) => (window.__sent ?? []).length > k, n, { timeout: 5000 });
  const asked = (await page.evaluate(() => window.__sent)).pop();
  await page.evaluate((text) => {
    const u = document.createElement('div');
    u.setAttribute('data-testid', 'user-message');
    u.textContent = text;
    const m = document.createElement('div');
    m.className = 'font-claude-response';
    const code = (s) => { const pre = document.createElement('pre'); const c = document.createElement('code'); c.className = 'language-java'; c.textContent = s; pre.append(c); return pre; };
    m.append(
      code('// Exercise: Stack\n// File: IntStack.java\npublic class IntStack {\n    private final int[] a = new int[8];\n    private int n;\n    void push(int x) { a[n++] = x; }\n    int pop() { return a[--n]; }\n}'),
      code('// File: Main.java\npublic class Main {\n    public static void main(String[] args) {\n        IntStack s = new IntStack();\n        s.push(4);\n        s.push(9);\n        System.out.println("top " + s.pop());\n    }\n}'),
    );
    const bar = document.createElement('div');
    bar.setAttribute('data-testid', 'message-actions');
    bar.setAttribute('role', 'toolbar');
    m.append(bar);
    document.querySelector('main').append(u, m);
  }, asked);
  await page.waitForFunction(() => [...document.querySelector('#claude-java-ide-host').shadowRoot.querySelectorAll('.file-list:not(.refs) .file-name')].some((e) => /IntStack\.java/.test(e.textContent)), null, { timeout: 20000 });
  await page.waitForFunction(() => /^(Compiled|Compilation failed)/.test(document.querySelector('#claude-java-ide-host').shadowRoot.querySelector('.chip')?.textContent ?? ''), null, { timeout: 30000 });
  const chip = await ws.locator('.chip').first().innerText();
  assert(/^Compiled/.test(chip), `compile: ${chip}`);
  const files = (await ws.locator('.file-list:not(.refs) .file-name').allInnerTexts()).map((s) => s.trim());
  assert(files.length === 2 && !files.some((f) => f.endsWith('Circle.java')), `stack files: ${files}`);
  const opts = (await pick.locator('option').allInnerTexts()).map((s) => s.trim());
  assert(opts.length === 3 && opts.includes('Stack') && (await pick.inputValue()) !== shapes, `picker: ${opts}`);
  // the shapes exercise was not touched
  await pick.selectOption(shapes);
  await page.waitForFunction(() => [...document.querySelector('#claude-java-ide-host').shadowRoot.querySelectorAll('.file-list:not(.refs) .file-name')].some((e) => /Circle\.java/.test(e.textContent)), null, { timeout: 5000 });
  const back = (await ws.locator('.file-list:not(.refs) .file-name').allInnerTexts()).map((s) => s.trim());
  assert(back.some((f) => f.endsWith('Shape.java')) && !back.some((f) => f.endsWith('IntStack.java')), `shapes files: ${back}`);
});

await check("collect reads claude.ai's saved reply: a request shown as a pasted card, code only in files Claude made, and Load Claude's last reply after a reply with no code", async () => {
  const toast = () => page.evaluate(() => document.querySelector('#claude-java-ide-host').shadowRoot.querySelector('.toast:not([hidden])')?.textContent ?? '');
  const fence = '```';
  const answer = (parts) => ({ uuid: 'a9', parent_message_uuid: 'h9', sender: 'assistant', content: parts, stop_reason: 'end_turn' });
  const ask = async (parts) => {
    const n = (await page.evaluate(() => window.__sent ?? [])).length;
    await ws.locator('button', { hasText: 'Collect' }).first().click();
    await page.waitForFunction((k) => (window.__sent ?? []).length > k, n, { timeout: 5000 });
    const asked = (await page.evaluate(() => window.__sent)).pop();
    savedChat['e2e-conv-1'] = {
      uuid: 'e2e-conv-1',
      current_leaf_message_uuid: 'a9',
      chat_messages: [
        // claude.ai turned the long request into a pasted-text attachment: the message has no text of its own
        { uuid: 'h9', parent_message_uuid: '00000000-0000-4000-8000-000000000000', sender: 'human', content: [{ type: 'text', text: '' }], attachments: [{ file_name: 'paste.txt', extracted_content: asked }], created_at: new Date().toISOString() },
        answer(parts),
      ],
    };
    // the page draws the request as a card and the answer without any <pre> this extension recognises
    await page.evaluate(() => {
      const u = document.createElement('div');
      u.setAttribute('data-testid', 'user-message');
      u.textContent = 'PASTED 3 KB';
      const m = document.createElement('div');
      m.className = 'font-claude-response';
      m.textContent = 'Here is everything.';
      const bar = document.createElement('div');
      bar.setAttribute('data-testid', 'message-actions');
      m.append(bar);
      document.querySelector('main').append(u, m);
    });
  };
  // 1. Claude asks a question instead of giving code: nothing changes and the toast says why
  const before = (await ws.locator('.file-list:not(.refs) .file-name').allInnerTexts()).map((s) => s.trim());
  const reads = apiReads;
  await ask([{ type: 'text', text: 'Which exercise do you mean, the shapes or the stack?' }]);
  await page.waitForFunction(() => /has no code/.test(document.querySelector('#claude-java-ide-host').shadowRoot.querySelector('.toast:not([hidden])')?.textContent ?? ''), null, { timeout: 20000 });
  assert(/Nothing in your workspace changed/.test(await toast()) && apiReads > reads, `${await toast()} (reads ${apiReads - reads})`);
  assert(JSON.stringify((await ws.locator('.file-list:not(.refs) .file-name').allInnerTexts()).map((s) => s.trim())) === JSON.stringify(before), 'files changed');
  // 2. the answer now holds the code (a file Claude made with a tool, the rest in the text): ▾ → Load Claude's last reply
  savedChat['e2e-conv-1'].chat_messages[1] = answer([
    { type: 'thinking', thinking: `${fence}java\npublic class Draft { }\n${fence}` },
    { type: 'tool_use', name: 'create_file', input: { path: '/mnt/user-data/outputs/Square.java', file_text: 'public class Square implements Shape {\n    private final double s;\n    public Square(double s) { this.s = s; }\n    public double area() { return s * s; }\n}' } },
    { type: 'text', text: `${fence}java\n// Exercise: Shapes\n// File: Shape.java\npublic interface Shape {\n    double area();\n}\n${fence}\n\n${fence}java\n// File: Circle.java\npublic class Circle implements Shape {\n    private final double r;\n    public Circle(double r) { this.r = r; }\n    public double area() { return Math.PI * r * r; }\n}\n${fence}\n\n${fence}java\n// File: Main.java\npublic class Main {\n    public static void main(String[] args) {\n        System.out.println(new Square(3).area() + new Circle(1).area());\n    }\n}\n${fence}` },
  ]);
  await ws.getByRole('button', { name: 'More ways to collect' }).click();
  assert(await ws.locator('.collect-menu .menu-item', { hasText: 'Copy Collect report' }).isVisible(), 'no report item after a failed Collect');
  await ws.locator('.collect-menu .menu-item', { hasText: "Load Claude's last reply" }).click();
  await page.waitForFunction(() => [...document.querySelector('#claude-java-ide-host').shadowRoot.querySelectorAll('.file-list:not(.refs) .file-name')].some((e) => /Square\.java/.test(e.textContent)), null, { timeout: 20000 });
  await page.waitForFunction(() => /^(Compiled|Compilation failed)/.test(document.querySelector('#claude-java-ide-host').shadowRoot.querySelector('.chip')?.textContent ?? ''), null, { timeout: 30000 });
  const chip = await ws.locator('.chip').first().innerText();
  assert(/^Compiled/.test(chip), `compile: ${chip}`);
  const files = (await ws.locator('.file-list:not(.refs) .file-name').allInnerTexts()).map((s) => s.trim());
  assert(['Shape.java', 'Circle.java', 'Square.java', 'Main.java'].every((f) => files.some((x) => x.endsWith(f))) && !files.some((f) => /Draft/.test(f)), `files: ${files}`);
  // 3. a fresh ⇣ Collect whose answer has the code loads by itself (no time limit, read from the saved chat)
  await ask([{ type: 'text', text: `${fence}java\n// Exercise: Shapes\n// File: Square.java\npublic class Square implements Shape {\n    private final double s;\n    public Square(double s) { this.s = s; }\n    public double area() { return s * s * 1; }\n    public double side() { return s; }\n}\n${fence}` }]);
  await page.waitForFunction(() => /side\(\)/.test(document.querySelector('#claude-java-ide-host').shadowRoot.querySelector('.cm-content')?.textContent ?? '') || /Collected/.test(document.querySelector('#claude-java-ide-host').shadowRoot.querySelector('.toast:not([hidden])')?.textContent ?? ''), null, { timeout: 20000 });
  assert(/Collected/.test(await toast()), await toast());
  delete savedChat['e2e-conv-1'];
});

await check('interview tab: start an LLD round, estimate capacity, add a pattern to the workspace', async () => {
  await ws.locator('#close').click();
  await page.waitForTimeout(1200);
  await page.keyboard.press('Alt+Shift+KeyO');
  await tools.locator('.tab[data-tab="interview"]').click();
  await page.waitForTimeout(400);
  const n = (await page.evaluate(() => window.__sent ?? [])).length;
  await tools.locator('.problem', { hasText: 'Parking Lot' }).getByRole('button', { name: 'Start' }).click();
  await page.waitForFunction(() => /\*\*Parking Lot\*\*/.test(document.querySelector('.ProseMirror')?.innerText ?? ''), null, { timeout: 5000 });
  // inserted, not sent: the learner presses Send
  assert((await page.evaluate(() => window.__sent ?? [])).length === n, 'the round was sent; it should only be inserted');
  assert(/Added to the message box\. Press Send\./.test(await tools.locator('.toast').first().innerText()), 'toast text');
  const sent = await page.locator('.ProseMirror').innerText();
  assert(/low-level design \(machine coding\) round: \*\*Parking Lot\*\*/.test(sent), sent.slice(0, 200));
  await page.evaluate(() => (document.querySelector('.ProseMirror').textContent = ''));
  await page.waitForTimeout(400);
  assert((await tools.locator('.problem', { hasText: 'Parking Lot' }).locator('select').inputValue()) === 'attempted', 'status not set to attempted');
  await page.screenshot({ path: path.join(shots, 'interview-lld.png') });
  await tools.locator('.chip', { hasText: 'Estimate' }).click();
  const est = await tools.locator('.est-out').innerText();
  assert(/Writes\s+1\.2k\/s avg/.test(est) && /274 TB total/.test(est), est);
  await tools.locator('.chip', { hasText: 'Patterns' }).click();
  await tools.locator('.concept-name', { hasText: 'Strategy' }).click();
  await tools.getByRole('button', { name: 'Add to workspace' }).click();
  await page.waitForTimeout(1500);
  const files = (await ws.locator('.file-list:not(.refs) .file-name').allInnerTexts()).map((s) => s.trim());
  assert(files.some((f) => f.endsWith('PricingStrategy.java')) && files.some((f) => f.endsWith('HourlyPricing.java')), `files: ${files}`);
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
