// New features end to end (fixture claude.ai, test build):
//   inline ask in the workspace (answer streams into the card, lesson chat untouched, follow-up reuses
//   the helper chat), selection lenses + Save passage + study exports, page palettes, packaged fonts,
//   one-click Quick looks in the popup.
// Usage: node build.mjs --test && NODE_PATH=<dir with playwright> node test/e2e/features.mjs
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire((process.env.NODE_PATH ?? '.') + '/');
const { chromium } = require('playwright');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const ext = path.join(root, 'build-test');
const profile = fs.mkdtempSync(path.join(root, '.dev/e2e-run-'));
// the Java runner's host manifest (installed for the e2e profile, see run.mjs)
fs.cpSync(path.join(root, '.dev/e2e-profile/NativeMessagingHosts'), path.join(profile, 'NativeMessagingHosts'), { recursive: true });
const shots = path.join(root, '.dev/e2e-shots');
fs.mkdirSync(shots, { recursive: true });
const fixture = fs.readFileSync(path.join(root, 'test/e2e/fixture.html'), 'utf8');

let failures = 0;
const check = async (name, fn) => {
  try {
    await fn();
    console.log(`✔ ${name}`);
  } catch (e) {
    failures += 1;
    console.log(`✖ ${name}\n    ${String(e.message ?? e).split('\n').slice(0, 20).join('\n    ')}`);
    // A failing check leaves a picture of the lesson page for diagnosis.
    await globalThis.__page?.screenshot({ path: path.join(shots, `fail-${failures}.png`) }).catch(() => {});
  }
};
const assert = (c, m) => {
  if (!c) throw new Error(m);
};

const ctx = await chromium.launchPersistentContext(profile, {
  headless: false,
  viewport: { width: 1400, height: 900 },
  acceptDownloads: true,
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, '--host-resolver-rules=MAP claude.ai 127.0.0.1:9'],
});
await ctx.route('https://claude.ai/**', (route) => route.fulfill({ contentType: 'text/html', body: fixture }));
const sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent('serviceworker'));
const page = ctx.pages()[0] ?? (await ctx.newPage());
globalThis.__page = page;
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
const ws = page.locator('#claude-java-ide-host');
const LESSON = 'https://claude.ai/chat/0f3c2b8a-1d4e-4b7a-9a51-6c2d8e9f0a12';

await page.goto(LESSON);
await page.waitForTimeout(1800);

await check('inline ask: select code, ⌘⇧K, chip → answer streams into the card; lesson chat untouched', async () => {
  await page.locator('cx-code-toolbar').nth(2).getByRole('button', { name: 'Open in workspace' }).click();
  await ws.locator('#panel').waitFor({ state: 'visible' });
  await page.waitForTimeout(1200);
  const choice = ws.locator('.choice').first();
  if (await choice.isVisible().catch(() => false)) await choice.click();
  await ws.locator('.cm-content').first().click();
  await page.keyboard.press('ControlOrMeta+Home');
  await page.keyboard.press('Shift+ArrowDown');
  await page.keyboard.press('Shift+ArrowDown');
  await page.keyboard.press('ControlOrMeta+Shift+k');
  const card = ws.locator('.ia-card');
  await card.waitFor({ state: 'visible', timeout: 5000 });
  assert(/lines 1–3/.test(await card.locator('.where').innerText()), await card.locator('.where').innerText());
  await card.getByRole('button', { name: 'Explain' }).click();
  await card.locator('.ia-a pre').waitFor({ timeout: 30000 });
  await card.locator('.ia-btn', { hasText: 'Copy answer' }).waitFor({ timeout: 15000 });
  const answer = await card.locator('.ia-a').innerText();
  assert(/Answer 1: the loop adds each x to sum/.test(answer) && /O\(n\)/.test(answer), answer);
  const lessonSent = await page.evaluate(() => window.__sent ?? []);
  assert(!lessonSent.length, `lesson chat got: ${JSON.stringify(lessonSent)}`);
  await page.screenshot({ path: path.join(shots, 'inline-ask.png') });
});

let helperPage = null;
await check('inline ask: the question went to a separate, minimised helper chat with the intro and the code', async () => {
  helperPage = ctx.pages().find((p) => p !== page && /claude\.ai\/chat\/doubts-/.test(p.url()));
  assert(helperPage, `pages: ${ctx.pages().map((p) => p.url())}`);
  const sent = await helperPage.evaluate(() => window.__sent);
  assert(sent.length === 1 && sent[0].startsWith('[Code helper]') && /code-helper chat for my lesson/.test(sent[0]) && /```java/.test(sent[0]), sent[0]);
  const state = await sw.evaluate(async () => {
    const [w] = (await chrome.windows.getAll({ populate: true })).filter((w) => w.tabs.some((t) => /doubts-/.test(t.url)));
    return w?.state;
  });
  assert(state === 'minimized', `helper window state ${state}`);
  // The workspace is open in the lesson, and that choice is remembered, but it must not open itself in the helper chat.
  const wsOpen = await helperPage.evaluate(() => {
    const p = document.getElementById('claude-java-ide-host')?.shadowRoot?.getElementById('panel');
    return { panel: !!p && !p.hidden, docked: document.documentElement.hasAttribute('data-cx-docked') };
  });
  assert(!wsOpen.panel && !wsOpen.docked, `workspace opened in the helper chat: ${JSON.stringify(wsOpen)}`);
  assert(await ws.locator('#panel').isVisible(), 'workspace closed in the lesson');
});

await check('inline ask: a follow-up reuses the helper chat, no intro, answer appended in the same card', async () => {
  const card = ws.locator('.ia-card');
  await card.locator('.ia-foot input').fill('And for an empty array?');
  await card.locator('.ia-foot input').press('Enter');
  await card.locator('.ia-a').nth(1).locator('pre').waitFor({ timeout: 30000 });
  await card.locator('.ia-btn', { hasText: 'Copy answer' }).nth(1).waitFor({ timeout: 15000 });
  assert(/Answer 2/.test(await card.locator('.ia-a').nth(1).innerText()), 'second answer missing');
  const sent = await helperPage.evaluate(() => window.__sent);
  assert(sent.length === 2 && !/code-helper chat for my lesson/.test(sent[1]) && /Question: And for an empty array\?$/.test(sent[1]), sent[1]);
  assert(!(await page.evaluate(() => window.__sent ?? [])).length, 'lesson chat got the follow-up');
  const leftovers = await sw.evaluate(async () => Object.keys(await chrome.storage.local.get(null)).filter((k) => k.startsWith('ccpHelperReply:')));
  assert(!leftovers.length, `reply keys left behind: ${leftovers}`);
});

await check('inline ask: a zero-size message box (minimised Firefox window) still gets the question and Send', async () => {
  const card = ws.locator('.ia-card');
  // Firefox can lay a minimised page out at 0x0: the box and Send exist but have no size.
  const hide = await helperPage.addStyleTag({ content: '.ProseMirror, [aria-label="Send message"] { flex: none !important; width: 0 !important; height: 0 !important; min-height: 0 !important; padding: 0 !important; border: 0 !important; overflow: hidden !important; }' });
  try {
    await card.locator('.ia-foot input').fill('Is the sum an int or a long?');
    await card.locator('.ia-foot input').press('Enter');
    const sentNow = () => helperPage.evaluate(() => window.__sent);
    await card.locator('.ia-btn', { hasText: 'Copy answer' }).nth(2).waitFor({ timeout: 30000 }).catch(async (e) => {
      throw new Error(`${e.message.split('\n')[0]}\n status: ${await card.locator('.ia-status').last().innerText()}\n sent: ${JSON.stringify(await sentNow())}`);
    });
    const sent = await sentNow();
    assert(sent.length === 3 && /Question: Is the sum an int or a long\?\s*$/.test(sent[2]), JSON.stringify(sent));
    assert(!/\bnull\b/.test(await card.locator('.ia-status').last().innerText()), 'status shows "null"');
  } finally {
    await hide.evaluate((el) => el.remove());
  }
});

await check('inline ask: the card stays on screen as answers grow, drags by its header, and cannot be dragged off screen', async () => {
  const card = ws.locator('.ia-card');
  try {
  const vp = page.viewportSize();
  const inside = (b) => b.x >= 11 && b.y >= 11 && b.x + b.width <= vp.width - 11 && b.y + b.height <= vp.height - 11;
  const before = await card.boundingBox();
  assert(inside(before), `card runs off screen after two answers: ${JSON.stringify(before)} in ${vp.width}x${vp.height}`);
  const head = await card.locator('.ia-head .where').boundingBox();
  const grabX = head.x + 20, grabY = head.y + head.height / 2;
  await page.mouse.move(grabX, grabY);
  await page.mouse.down();
  await page.mouse.move(340, 220, { steps: 8 });
  await page.mouse.up();
  const moved = await card.boundingBox();
  const wantX = 340 - (grabX - before.x), wantY = 220 - (grabY - before.y);
  assert(Math.abs(moved.x - wantX) < 6 && Math.abs(moved.y - wantY) < 6, `drag: card at ${moved.x},${moved.y}, expected ${wantX},${wantY}`);
  const head2 = await card.locator('.ia-head .where').boundingBox();
  await page.mouse.move(head2.x + 20, head2.y + head2.height / 2);
  await page.mouse.down();
  await page.mouse.move(vp.width - 2, vp.height - 2, { steps: 8 });
  await page.mouse.up();
  assert(inside(await card.boundingBox()), `dragged off screen: ${JSON.stringify(await card.boundingBox())}`);
  } finally {
    // close it even when an assertion failed, so the open card cannot block the editor for later checks
    if (await card.isVisible().catch(() => false)) await card.locator('.ia-x').click();
  }
});

await check('inline ask: if the helper window was used for another chat, nothing is sent there; the helper chat reopens', async () => {
  const helperUrl = helperPage.url();
  await helperPage.goto('https://claude.ai/chat/0aaaaaaa-1111-4222-8333-944444444444'); // you reused that window
  await helperPage.waitForTimeout(1500);
  await page.bringToFront();
  await ws.locator('.cm-content').first().click();
  await page.keyboard.press('ControlOrMeta+Home');
  await page.keyboard.press('Shift+ArrowDown');
  await page.keyboard.press('ControlOrMeta+Shift+k');
  const card = ws.locator('.ia-card');
  await card.getByRole('button', { name: 'Complexity' }).click();
  await card.locator('.ia-btn', { hasText: 'Copy answer' }).waitFor({ timeout: 45000 });
  assert(!(await helperPage.evaluate(() => window.__sent ?? [])).length, 'question was typed into the other chat');
  const reopened = ctx.pages().find((p) => p !== helperPage && p.url() === helperUrl);
  assert(reopened, `helper chat not reopened at ${helperUrl}: ${ctx.pages().map((p) => p.url())}`);
  const sent = await reopened.evaluate(() => window.__sent ?? []);
  assert(sent.length === 1 && /Question: What is the time and space complexity/.test(sent[0]) && !/code-helper chat for my lesson/.test(sent[0]), JSON.stringify(sent));
  await card.locator('.ia-x').click();
});

await check('collect: Claude\'s latest files win over a broken extra file and a file re-declaring their classes; it compiles', async () => {
  const typeFile = async (name, code) => {
    await ws.locator('button[title="New file"], button[aria-label="New file"]').first().click();
    const box = ws.locator('input[aria-label="New file name"], .dialog input').first();
    // The dialog selects "NewClass" one animation frame after it opens: fill only after that frame, so the
    // selection cannot land on (and splice) the name being typed.
    await box.waitFor({ state: 'visible' });
    await page.evaluate(
      () =>
        new Promise((r) => {
          requestAnimationFrame(() => requestAnimationFrame(r));
        }),
    );
    await box.fill(name);
    assert((await box.inputValue()) === name, `file name box holds "${await box.inputValue()}"`);
    await box.press('Enter');
    await page.waitForTimeout(300);
    await ws.locator('.cm-content').first().click();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.insertText(code);
  };
  // your work: an old class with a type error, and one file holding Shape + Circle + Square together
  await typeFile('Broken.java', 'public class Broken { int x = "not a number"; }');
  await typeFile('Shapes.java', 'interface Shape { double area(); }\nclass Circle implements Shape { public double area() { return 0; } }\nclass Square { }');
  await page.keyboard.press('ControlOrMeta+s');
  await page.waitForTimeout(500);
  const n = (await page.evaluate(() => window.__sent ?? [])).length;
  await ws.locator('button', { hasText: 'Collect' }).first().click();
  await page.waitForFunction((k) => (window.__sent ?? []).length > k, n, { timeout: 5000 });
  // Claude answers with the corrected, complete code: Shape and Circle now in their own files
  await page.evaluate(() => {
    const m = document.createElement('div');
    m.className = 'font-claude-response';
    m.setAttribute('data-is-streaming', 'false');
    const pre = document.createElement('pre');
    const c = document.createElement('code');
    c.className = 'language-java';
    c.textContent = '// File: Shape.java\npublic interface Shape {\n    double area();\n}\n\n// File: Circle.java\npublic class Circle implements Shape {\n    private final double r;\n    public Circle(double r) { this.r = r; }\n    public double area() { return Math.PI * r * r; }\n}\n\n// File: Main.java\npublic class Main {\n    public static void main(String[] args) {\n        System.out.printf("%.2f%n", new Circle(1).area());\n    }\n}';
    pre.append(c);
    m.append(pre);
    const u = document.createElement('div');
    u.setAttribute('data-testid', 'user-message');
    u.textContent = window.__sent[window.__sent.length - 1];
    document.querySelector('main').append(u, m);
  });
  await page.waitForFunction(() => /^(Compiled|\d+ (error|problem))/i.test(document.querySelector('#claude-java-ide-host').shadowRoot.querySelector('.chip')?.textContent?.trim() ?? ''), null, { timeout: 45000 });
  const chip = await ws.locator('.chip').first().innerText();
  const files = (await ws.locator('.file-list:not(.refs) .file-name').allInnerTexts()).map((x) => x.trim());
  const refs = (await ws.locator('.file-list.refs .file-name').allInnerTexts()).map((x) => x.trim());
  assert(/^Compiled/.test(chip), `compile: ${chip} · files ${files} · problems: ${(await ws.locator('.bottom-body').innerText()).slice(0, 400)}`);
  assert(!files.some((f) => f.includes('Broken')), `Broken.java still in the build: ${files}`);
  assert(refs.some((r) => r.includes("Broken (not in Claude's latest)")), `refs: ${refs}`);
  assert(refs.some((r) => r.includes('Shapes (before Collect)')), `refs: ${refs}`);
  assert(files.some((f) => f.includes('Shapes.java')), 'Shapes.java (still holds Square) should stay');
});

await check('selection popup: lenses and Save; passage shows in Saved; study exports download', async () => {
  await ws.locator('#panel').evaluate(() => {}); // workspace may stay open; select text in the chat
  await page.keyboard.press('Escape');
  const p = page.locator('main p').first();
  await p.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  // Scrolling closes the popup by design, and the scroll event for scrollIntoView arrives a frame later:
  // let it pass before selecting, or it closes the popup this check is about to use.
  await page.evaluate(() => new Promise((r) => {
    requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 100)));
  }));
  await p.evaluate((el) => {
    const r = document.createRange();
    r.selectNodeContents(el);
    getSelection().removeAllRanges();
    getSelection().addRange(r);
  });
  await p.dispatchEvent('mouseup');
  const pop = page.locator('#ccp-tools-host .sel-pop');
  await pop.waitFor({ timeout: 3000 });
  for (const l of ['Simpler', 'Java example', 'LLD angle', 'Interview Q', 'Common mistake']) assert(await pop.getByRole('button', { name: l }).isVisible(), `lens ${l} missing`);
  await pop.getByRole('button', { name: 'Save', exact: true }).click();
  await page.waitForTimeout(400);
  const marks = await sw.evaluate(async () => (await chrome.storage.local.get('ccpBookmarks')).ccpBookmarks ?? []);
  assert(marks.some((b) => b.kind === 'passage' && b.snippet.length > 10), JSON.stringify(marks));
  await page.keyboard.press('Alt+Shift+O');
  const tools = page.locator('#ccp-tools-host');
  await tools.getByRole('tab', { name: 'Saved' }).click();
  assert(await tools.locator('.jump.passage').count(), 'passage not listed in Saved');
  await tools.getByRole('tab', { name: 'Export' }).click();
  const [md] = await Promise.all([page.waitForEvent('download'), tools.getByRole('button', { name: 'Study notes .md' }).click()]);
  const text = fs.readFileSync(await md.path(), 'utf8');
  assert(/^# Study notes/.test(text) && /^> /m.test(text), text.slice(0, 300));
  const [csv] = await Promise.all([page.waitForEvent('download'), tools.getByRole('button', { name: 'Anki deck .csv' }).click()]);
  const rows = fs.readFileSync(await csv.path(), 'utf8').split('\r\n');
  assert(rows[0] === '#separator:comma' && rows.some((r) => /claude-chat-plus passage/.test(r)), rows.slice(0, 5).join('\n'));
});

await check('plan: Alt+Shift+L opens it, v1 progress is migrated, next lesson on Today, Roadmap search keeps focus, a session prompt is inserted not sent, recorded evidence schedules and counts', async () => {
  // progress left by the bolted-on companion script (same add-on, its own key)
  await sw.evaluate(async () => {
    await chrome.storage.local.remove('ccpPlan');
    await chrome.storage.local.set({ ccpLearningCompanionV1: { version: 1, dailyMinutes: 60, activeTrack: 'java-lld', topicState: { classes: { stage: 2, attempts: 3, good: 2, lastAt: 1 } }, sessions: [] } });
  });
  const tools = page.locator('#ccp-tools-host');
  await page.keyboard.press('Escape');
  await page.locator('main').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('Alt+Shift+L');
  const planTab = tools.getByRole('tab', { name: 'Plan', exact: true });
  await planTab.waitFor({ timeout: 3000 });
  assert((await planTab.getAttribute('aria-selected')) === 'true', 'Plan tab not selected');
  await tools.getByRole('tab', { name: 'Today', exact: true }).click();
  const next = tools.locator('.pl-next');
  await next.waitFor({ timeout: 3000 });
  assert(/Java Essentials/.test(await next.innerText()) && (await next.getByRole('button', { name: 'Start with Claude' }).count()) === 1, `Today: ${await next.innerText()}`);
  assert((await tools.locator('.pl-step').count()) === 4 && /Current/.test(await tools.locator('.pl-step.cur').innerText()), 'learning path missing');
  await tools.getByRole('tab', { name: 'Roadmap' }).click();
  const row = tools.locator('.plan-topic[data-topic="classes"]');
  assert(/Developing \(earlier\)/.test(await row.innerText()), `companion progress not adopted as an earlier self-grade: ${await row.innerText()}`);
  const search = tools.locator('input[aria-label="Find a topic"]');
  await search.click();
  await page.keyboard.type('inject', { delay: 40 });
  assert((await search.inputValue()) === 'inject', `search lost focus while typing: "${await search.inputValue()}"`);
  const names = await tools.locator('.plan-topic .pname').allInnerTexts();
  assert(names.length === 1 && /Composition & constructor injection/.test(names[0]), `filtered: ${names}`);
  await tools.locator('.plan-topic .pname').first().click();
  await page.screenshot({ path: path.join(shots, 'plan-topic.png') });
  const sentBefore = (await page.evaluate(() => window.__sent ?? [])).length;
  // a draft already in the message box is kept: the prompt goes after it
  await page.evaluate(() => (document.querySelector('.ProseMirror').textContent = 'my draft'));
  await tools.locator('button[data-mode="understand"]').click();
  await page.waitForTimeout(400);
  const box = await page.locator('.ProseMirror').innerText();
  assert(/^my draft/.test(box) && /<lesson>/.test(box) && /Topic: Composition & constructor injection/.test(box) && /Mode: Understand/.test(box) && /Begin with the first question only\./.test(box), box.slice(0, 400));
  assert((await page.evaluate(() => window.__sent ?? [])).length === sentBefore, 'the prompt was sent; it should only be inserted');
  await page.evaluate(() => (document.querySelector('.ProseMirror').textContent = ''));
  // the record form is open for the session just started
  const record = tools.locator('.pl-record');
  assert((await record.getAttribute('open')) !== null, 'record form did not open after starting a session');
  await record.getByLabel('I wrote the code without looking').check();
  await record.getByLabel('Mistake', { exact: true }).fill('injected a concrete class instead of the interface');
  await record.getByRole('button', { name: 'Save session' }).click();
  await page.waitForTimeout(600);
  const { ccpPlan, ccpEvidence } = await sw.evaluate(() => chrome.storage.local.get(['ccpPlan', 'ccpEvidence']));
  const comp = ccpPlan?.topicState?.composition;
  assert(comp?.mastery === 3 && comp.evidence?.reconstruct === true && comp.dueAt > Date.now() && comp.mistakes?.[0]?.cat === 'syntax' && /concrete class/.test(comp.mistakes[0].note), JSON.stringify(comp));
  assert(ccpPlan.version === 2 && ccpPlan.topicState.classes?.stage === 2 && ccpPlan.topicState.classes.mastery === 0 && ccpPlan.dailyMinutes === 60, 'migrated v1 progress was not kept when saving');
  assert((ccpEvidence ?? []).some((e) => e.concept === 'composition' && e.kind === 'review-right'), 'evidence did not reach the concept map');
  assert(/Apply/.test(await tools.locator('.pl-ladder').innerText()) && (await tools.locator('.pl-rung.on').count()) === 3, 'mastery ladder not updated');
  assert(/Saved: Apply · next review in 4 days/.test(await record.innerText()), 'saved summary missing');
  const inPanel = await page.evaluate(() => !!document.querySelector('#ccp-tools-host').shadowRoot.activeElement);
  assert(inPanel, 'focus fell out of the panel after saving');
  await page.keyboard.press('Escape');
});

await check('keyboard: arrows move between panel tabs, focus stays on the pressed chip, Undo restores a removed saved item', async () => {
  const tools = page.locator('#ccp-tools-host');
  const activeIn = () => page.evaluate(() => {
    const a = document.querySelector('#ccp-tools-host').shadowRoot.activeElement;
    return a ? `${a.id || a.textContent.trim()}|${a.getAttribute('aria-selected')}` : 'none';
  });
  await page.keyboard.press('Alt+Shift+L');
  const planTab = tools.locator('#ccp-tab-plan');
  await planTab.waitFor({ timeout: 3000 });
  await planTab.focus();
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(300);
  assert((await activeIn()) === 'ccp-tab-concepts|true', `after ArrowRight: ${await activeIn()}`);
  assert((await planTab.getAttribute('tabindex')) === '-1', 'unselected tab is still in the Tab order');
  await page.keyboard.press('ArrowLeft');
  await page.waitForTimeout(300);
  const topics = tools.getByRole('tab', { name: 'Roadmap' });
  await topics.focus();
  await page.keyboard.press('Enter');
  await page.waitForTimeout(400);
  assert((await activeIn()) === 'Roadmap|true', `focus after pressing a chip: ${await activeIn()}`);
  await tools.locator('#ccp-tab-bookmarks').click();
  const items = tools.locator('.bm');
  await items.first().waitFor({ timeout: 3000 });
  const n = await items.count();
  await tools.getByRole('button', { name: 'Remove from Saved' }).first().click();
  await page.waitForTimeout(300);
  assert((await items.count()) === n - 1, 'item was not removed');
  await tools.locator('.toast').getByRole('button', { name: 'Undo' }).click();
  await page.waitForTimeout(400);
  assert((await items.count()) === n, `Undo did not restore it (${await items.count()} of ${n})`);
  const stored = await sw.evaluate(async () => (await chrome.storage.local.get('ccpBookmarks')).ccpBookmarks.length);
  assert(stored === n, `storage holds ${stored}, panel ${n}`);
  await page.keyboard.press('Escape');
});

await check('palette: a modal combobox; arrows move the active option; Escape returns focus to the message box', async () => {
  const tools = page.locator('#ccp-tools-host');
  await page.locator('.ProseMirror').click();
  await page.keyboard.press('Alt+Shift+KeyP');
  const input = tools.locator('.pal-input');
  await input.waitFor({ state: 'visible', timeout: 3000 });
  // The palette focuses its input on the next animation frame: keys pressed before that land elsewhere.
  await page.waitForFunction(() => document.querySelector('#ccp-tools-host').shadowRoot.activeElement?.classList.contains('pal-input'), null, { timeout: 3000 });
  assert((await tools.locator('.palette').getAttribute('aria-modal')) === 'true', 'not modal');
  assert((await input.getAttribute('role')) === 'combobox', 'input is not a combobox');
  assert((await input.getAttribute('aria-activedescendant')) === 'ccp-pal-opt-0', await input.getAttribute('aria-activedescendant'));
  await page.keyboard.press('ArrowDown');
  assert((await input.getAttribute('aria-activedescendant')) === 'ccp-pal-opt-1', await input.getAttribute('aria-activedescendant'));
  await page.keyboard.press('Tab');
  assert(await input.evaluate((el) => el.getRootNode().activeElement === el), 'Tab left the palette');
  await page.keyboard.press('Escape');
  assert(await page.evaluate(() => document.activeElement?.classList.contains('ProseMirror')), 'focus did not return to the message box');
});

await check('palettes: Graphite repaints the page and code blocks; self-check confirms on the fixture', async () => {
  await sw.evaluate(async () => {
    const { chatPrefs = {} } = await chrome.storage.local.get('chatPrefs');
    await chrome.storage.local.set({ chatPrefs: { ...chatPrefs, palette: 'graphite', codeFont: 'jetbrains' } });
  });
  await page.waitForTimeout(800);
  assert((await page.evaluate(() => document.documentElement.getAttribute('data-cx-palette'))) === 'graphite', 'palette attribute missing');
  assert((await page.evaluate(() => getComputedStyle(document.body).backgroundColor)) === 'rgb(27, 28, 31)', 'body not repainted');
  assert((await page.evaluate(() => getComputedStyle(document.querySelector('pre.cx-pre')).backgroundColor)) === 'rgb(21, 22, 25)', 'code block not repainted');
  assert(/JetBrains Mono/.test(await page.evaluate(() => getComputedStyle(document.querySelector('pre.cx-pre')).fontFamily)), 'code font not applied');
  assert((await page.evaluate(() => document.documentElement.getAttribute('data-cx-theme'))) === null, 'contrast theme should step aside');
  await page.screenshot({ path: path.join(shots, 'palette-graphite.png') });
  const { report } = await sw.evaluate(async () => {
    const [tab] = await chrome.tabs.query({ url: 'https://claude.ai/chat/0f3c*' });
    return chrome.tabs.sendMessage(tab.id, { type: 'self-check', save: false });
  });
  const c = report.checks.find((x) => x.name === 'Page colours applied');
  assert(c?.ok === true, JSON.stringify(c));
});

await check('fonts: the selected reading font and code font load from the extension and apply to <main> text and code', async () => {
  await sw.evaluate(async () => {
    const { chatPrefs = {} } = await chrome.storage.local.get('chatPrefs');
    await chrome.storage.local.set({ chatPrefs: { ...chatPrefs, font: 'literata', codeFont: 'jetbrains' } });
  });
  await page.waitForFunction(() => document.fonts.check('16px "CCP Literata"') && document.fonts.check('16px "CCP JetBrains Mono"'), null, { timeout: 5000 });
  const fam = await page.evaluate(() => getComputedStyle(document.querySelector('main p')).fontFamily);
  assert(fam.startsWith('"CCP Literata"'), `main p font-family: ${fam}`);
  assert(await page.evaluate(() => document.fonts.check('16px "CCP Literata"') && document.fonts.check('italic 16px "CCP Literata"')), 'Literata regular/italic not registered');
  // only the selected fonts are registered: Lexend / Atkinson / Inter are not loaded for this page
  const loaded = await page.evaluate(() => [...document.fonts].filter((f) => f.family.includes('CCP') && f.status === 'loaded').map((f) => f.family.replace(/"/g, '')));
  assert(!loaded.some((f) => /Lexend|Atkinson|Inter/.test(f)), `unselected fonts loaded: ${[...new Set(loaded)]}`);
  assert(/CCP JetBrains Mono/.test(await page.evaluate(() => getComputedStyle(document.querySelector('pre.cx-pre')).fontFamily)), 'code font stack');
  await page.screenshot({ path: path.join(shots, 'font-literata.png') });
  // text size above the old 24 px limit is kept (14-32)
  await sw.evaluate(async () => {
    const { chatPrefs = {} } = await chrome.storage.local.get('chatPrefs');
    await chrome.storage.local.set({ chatPrefs: { ...chatPrefs, fontSize: 30, codeFontSize: 22 } });
  });
  await page.waitForFunction(() => getComputedStyle(document.querySelector('main p')).fontSize === '30px', null, { timeout: 5000 });
  assert((await page.evaluate(() => getComputedStyle(document.querySelector('pre.cx-pre code')).fontSize)) === '22px', 'code size 22 px not applied');
});

await check('popup: palette, accent and code font pickers render and save', async () => {
  const id = sw.url().split('/')[2];
  const pop = await ctx.newPage();
  await pop.goto(`chrome-extension://${id}/popup.html`);
  await pop.waitForTimeout(600);
  assert((await pop.locator('#palette option').count()) === 9, 'palette options');
  assert((await pop.locator('#codeFont option').count()) === 5, 'code font options');
  assert((await pop.locator('#palette').inputValue()) === 'graphite', 'popup does not show the saved palette');
  assert(await pop.locator('#swatches span').count(), 'no swatches');
  await pop.selectOption('#palette', 'paper');
  await pop.waitForTimeout(300);
  const prefs = await sw.evaluate(async () => (await chrome.storage.local.get('chatPrefs')).chatPrefs);
  assert(prefs.palette === 'paper' && prefs.codeFont === 'jetbrains', JSON.stringify(prefs));
  await pop.screenshot({ path: path.join(shots, 'popup-look.png'), fullPage: true });
  await pop.close();
});

await check('popup: a Quick look button applies its palette + font + sizes, updates the controls and announces it', async () => {
  const id = sw.url().split('/')[2];
  const pop = await ctx.newPage();
  await pop.goto(`chrome-extension://${id}/popup.html`);
  await pop.waitForTimeout(600);
  assert((await pop.locator('#looks button').allInnerTexts()).join('|') === 'Study (day)|Study (night)|Work|Code review', 'quick look buttons');
  assert((await pop.locator('#fontSize').getAttribute('max')) === '32' && (await pop.locator('#codeFontSize').getAttribute('max')) === '24', 'range maxima');
  await pop.getByRole('button', { name: 'Study (day)' }).click();
  assert((await pop.locator('#lookStatus').innerText()) === 'Applied: Study (day)', await pop.locator('#lookStatus').innerText());
  assert((await pop.locator('#lookStatus').getAttribute('role')) === 'status', 'status role');
  assert((await pop.locator('#palette').inputValue()) === 'sepia' && (await pop.locator('#font').inputValue()) === 'literata', 'controls not updated');
  assert((await pop.locator('#fontSize').inputValue()) === '19' && (await pop.locator('#fullWidth').isChecked()) === false, 'size / width controls');
  assert((await pop.locator('#fontPreview').evaluate((el) => getComputedStyle(el).fontFamily)).startsWith('"CCP Literata"'), 'preview font');
  await pop.waitForTimeout(400);
  const prefs = await sw.evaluate(async () => (await chrome.storage.local.get('chatPrefs')).chatPrefs);
  assert(prefs.palette === 'sepia' && prefs.font === 'literata' && prefs.fontSize === 19 && prefs.lineWidth === 760 && prefs.fullWidth === false && prefs.accent === '' && prefs.lineNumbers === true, JSON.stringify(prefs));
  await page.waitForFunction(() => document.documentElement.getAttribute('data-cx-palette') === 'sepia', null, { timeout: 5000 });
  assert((await page.evaluate(() => getComputedStyle(document.body).backgroundColor)) === 'rgb(244, 236, 216)', 'sepia not painted');
  assert((await page.evaluate(() => getComputedStyle(document.querySelector('main p')).fontFamily)).startsWith('"CCP Literata"'), 'page font');
  await pop.screenshot({ path: path.join(shots, 'popup-quick-looks.png'), fullPage: true });
  await pop.getByRole('button', { name: 'Code review' }).click();
  await pop.waitForTimeout(400);
  const p2 = await sw.evaluate(async () => (await chrome.storage.local.get('chatPrefs')).chatPrefs);
  assert(p2.palette === 'graphite' && p2.codeFont === 'jetbrains' && p2.fullWidth === true && p2.font === 'modern', JSON.stringify(p2));
  await page.waitForFunction(() => document.fonts.check('16px "CCP Inter"'), null, { timeout: 5000 });
  await pop.close();
});

await check('no page errors', async () => assert(!errors.length, errors.join('\n')));
await ctx.close();
fs.rmSync(profile, { recursive: true, force: true });
console.log(failures ? `\n${failures} failed` : '\nall passed');
process.exit(failures ? 1 : 0);
