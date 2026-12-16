// New features end to end (fixture claude.ai, test build):
//   inline ask in the workspace (answer streams into the card, lesson chat untouched, follow-up reuses
//   the helper chat), selection lenses + Save passage + study exports, page palettes, packaged fonts,
//   one-click Quick looks in the popup.
// Usage: node build.mjs --test && NODE_PATH=<dir with playwright> node test/e2e/features.mjs
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readZip } from '../unit/zip-reader.mjs';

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
// ONLY=<text> runs just the checks whose name contains it (checks that set up shared state still need to run).
const ONLY = process.env.ONLY ?? '';
const check = async (name, fn) => {
  if (ONLY && !name.includes(ONLY)) return;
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
// WCAG ratios below 4.5 inside a shadow host: token text colours on token backgrounds, and visible chips/muted text as rendered.
const lowContrast = (page, hostId, scopeSel, texts, dark = false) =>
  page.evaluate(
    ([hostId, scopeSel, texts, dark]) => {
      const host = document.getElementById(hostId);
      const theme = host.dataset.theme;
      if (dark) host.dataset.theme = 'dark';
      const scope = host.shadowRoot.querySelector(scopeSel);
      const rgba = (s) => {
        const [r, g, b, a = 1] = (s.match(/[\d.]+/g) ?? []).map(Number);
        return [r, g, b, a];
      };
      const lum = ([r, g, b]) => {
        const f = (c) => ((c /= 255) <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
        return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
      };
      const ratio = (x, y) => {
        const [hi, lo] = [lum(x), lum(y)].sort((p, q) => q - p);
        return (hi + 0.05) / (lo + 0.05);
      };
      const over = (top, under) => top.slice(0, 3).map((c, i) => top[3] * c + (1 - top[3]) * under[i]).concat(1);
      const bgOf = (el) => {
        const layers = [];
        for (let e = el; e; e = e.parentElement ?? e.getRootNode().host) {
          const c = rgba(getComputedStyle(e).backgroundColor);
          if (c[3] > 0) layers.push(c);
          if (c[3] === 1) break;
        }
        return layers.reduceRight((acc, l) => over(l, acc), [255, 255, 255, 1]);
      };
      const probe = document.createElement('span');
      scope.append(probe);
      const val = (v) => {
        probe.style.color = `var(${v})`;
        return rgba(getComputedStyle(probe).color);
      };
      const fails = [];
      for (const t of texts)
        for (const b of ['--bg', '--bg-2', '--bg-3']) {
          const r = ratio(val(t), val(b));
          if (r < 4.5) fails.push(`${t} on ${b}: ${r.toFixed(2)}`);
        }
      probe.remove();
      for (const el of scope.querySelectorAll('.chip, .status, .muted, .empty, .meta, .hint')) {
        if (!el.getClientRects().length || !el.textContent.trim() || getComputedStyle(el).visibility === 'hidden') continue;
        const bg = bgOf(el);
        const r = ratio(over(rgba(getComputedStyle(el).color), bg), bg);
        if (r < 4.5) fails.push(`${el.className} "${el.textContent.trim().slice(0, 24)}": ${r.toFixed(2)}`);
      }
      if (dark) theme ? (host.dataset.theme = theme) : delete host.dataset.theme;
      return fails;
    },
    [hostId, scopeSel, texts, dark],
  );

const ctx = await chromium.launchPersistentContext(profile, {
  headless: false,
  viewport: { width: 1400, height: 900 },
  acceptDownloads: true,
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, '--host-resolver-rules=MAP claude.ai 127.0.0.1:9'],
});
// claude.ai's saved-chat API: answers for the helper chat when a check sets savedHelper, else 404 (fixture HTML for pages).
let savedHelper = null;
await ctx.route('https://claude.ai/**', (route) => {
  const u = new URL(route.request().url());
  if (!u.pathname.startsWith('/api/')) return route.fulfill({ contentType: 'text/html', body: fixture });
  const headers = { date: new Date().toUTCString() };
  if (u.pathname === '/api/organizations') return route.fulfill({ contentType: 'application/json', headers, body: '[{"uuid":"org-e2e"}]' });
  if (!savedHelper || !/^\/api\/organizations\/org-e2e\/chat_conversations\/doubts-/.test(u.pathname)) return route.fulfill({ status: 404, contentType: 'application/json', headers, body: '{}' });
  const root = '00000000-0000-4000-8000-000000000000';
  return route.fulfill({
    contentType: 'application/json',
    headers,
    body: JSON.stringify({
      current_leaf_message_uuid: 'a',
      chat_messages: [
        { uuid: 'h', parent_message_uuid: root, sender: 'human', content: [{ type: 'text', text: savedHelper.question }], created_at: savedHelper.at },
        { uuid: 'a', parent_message_uuid: 'h', sender: 'assistant', content: [{ type: 'thinking', thinking: 'x' }, { type: 'text', text: savedHelper.answer }], stop_reason: 'end_turn' },
      ],
    }),
  });
});
// let: a check stops the background on purpose, and later checks talk to the one that starts after it.
let sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent('serviceworker'));
const page = ctx.pages()[0] ?? (await ctx.newPage());
globalThis.__page = page;
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
const ws = page.locator('#claude-java-ide-host');
const LESSON = 'https://claude.ai/chat/0f3c2b8a-1d4e-4b7a-9a51-6c2d8e9f0a12';

await page.goto(LESSON);
await page.waitForTimeout(1800);

await check('first run: a small getting-started card shows once, names the shortcuts, and Got it removes it', async () => {
  const card = page.locator('#ccp-tools-host .welcome');
  await card.waitFor({ timeout: 4000 });
  const text = await card.innerText();
  assert(/Select any text/.test(text) && /text size/.test(text) && /line width/.test(text), text);
  await card.getByRole('button', { name: 'Got it' }).click();
  assert(!(await card.count()), 'card stayed after Got it');
  await page.reload();
  await page.waitForTimeout(1800);
  assert(!(await card.count()), 'card shown a second time');
});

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
await check('inline ask: the question went to a separate helper chat in a background tab beside the lesson, with the intro and the code', async () => {
  helperPage = ctx.pages().find((p) => p !== page && /claude\.ai\/chat\/doubts-/.test(p.url()));
  assert(helperPage, `pages: ${ctx.pages().map((p) => p.url())}`);
  const sent = await helperPage.evaluate(() => window.__sent);
  assert(sent.length === 1 && sent[0].startsWith('[Code helper]') && /code-helper chat for my lesson/.test(sent[0]) && /```java/.test(sent[0]), sent[0]);
  const where = await sw.evaluate(async (lesson) => {
    const tabs = await chrome.tabs.query({});
    const l = tabs.find((t) => t.url === lesson);
    const hp = tabs.find((t) => /doubts-/.test(t.url));
    return { minimised: (await chrome.windows.getAll()).filter((w) => w.state === 'minimized').length, sameWindow: l?.windowId === hp?.windowId, besideLesson: hp?.index === (l?.index ?? -9) + 1, helperActive: hp?.active, lessonActive: l?.active };
  }, LESSON);
  assert(!where.minimised && where.sameWindow && where.besideLesson && !where.helperActive && where.lessonActive, `helper tab: ${JSON.stringify(where)}`);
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

await check("inline ask: an answer the helper tab never draws still arrives, read from claude.ai's saved chat (no time limit)", async () => {
  const card = ws.locator('.ia-card');
  const n = await card.locator('.ia-a').count();
  await helperPage.evaluate(() => (window.__noDomReply = true));
  const k = (await helperPage.evaluate(() => window.__sent)).length;
  await card.locator('.ia-foot input').fill('Is it O(n)?');
  await card.locator('.ia-foot input').press('Enter');
  await helperPage.waitForFunction((x) => (window.__sent ?? []).length > x, k, { timeout: 15000 });
  const question = (await helperPage.evaluate(() => window.__sent)).pop();
  // Claude answers while the tab is hidden: nothing changes on its page for a while, then claude.ai has saved it
  await page.waitForTimeout(6000);
  assert(/Claude is answering/.test(await card.locator('.ia-status').last().innerText()), await card.locator('.ia-status').last().innerText());
  savedHelper = { question, at: new Date().toISOString(), answer: 'Saved answer: yes, **O(n)**, one pass.' };
  await card.locator('.ia-a').nth(n).filter({ hasText: 'Saved answer' }).waitFor({ timeout: 20000 });
  await card.locator('.ia-btn', { hasText: 'Copy answer' }).nth(n).waitFor({ timeout: 5000 });
  assert(/one pass/.test(await card.locator('.ia-a').nth(n).innerText()), await card.locator('.ia-a').nth(n).innerText());
  savedHelper = null;
  await helperPage.evaluate(() => (window.__noDomReply = false));
});

await check('inline ask: a zero-size message box (minimised Firefox window) still gets the question and Send', async () => {
  const card = ws.locator('.ia-card');
  // Firefox can lay a minimised page out at 0x0: the box and Send exist but have no size.
  const hide = await helperPage.addStyleTag({ content: '.ProseMirror, [aria-label="Send message"] { flex: none !important; width: 0 !important; height: 0 !important; min-height: 0 !important; padding: 0 !important; border: 0 !important; overflow: hidden !important; }' });
  try {
    await card.locator('.ia-foot input').fill('Is the sum an int or a long?');
    await card.locator('.ia-foot input').press('Enter');
    const sentNow = () => helperPage.evaluate(() => window.__sent);
    await card.locator('.ia-btn', { hasText: 'Copy answer' }).nth(3).waitFor({ timeout: 30000 }).catch(async (e) => {
      throw new Error(`${e.message.split('\n')[0]}\n status: ${await card.locator('.ia-status').last().innerText()}\n sent: ${JSON.stringify(await sentNow())}`);
    });
    const sent = await sentNow();
    assert(sent.length === 4 && /Question: Is the sum an int or a long\?\s*$/.test(sent[3]), JSON.stringify(sent));
    assert(!/\bnull\b/.test(await card.locator('.ia-status').last().innerText()), 'status shows "null"');
  } finally {
    await hide.evaluate((el) => el.remove());
  }
});

await check('inline ask: a handover the browser drops, or whose reply is lost, is sent again and typed once', async () => {
  const card = ws.locator('.ia-card');
  const sentNow = () => helperPage.evaluate(() => window.__sent);
  const before = (await sentNow()).length;
  // The helper page "was not listening yet", then the reply to the delivered question "was lost".
  await sw.evaluate(() => (globalThis.__ccpTestHooks = { drop: 1, lose: 1 }));
  await card.locator('.ia-foot input').fill('Could xs be null here?');
  await card.locator('.ia-foot input').press('Enter');
  await card.locator('.ia-btn', { hasText: 'Copy answer' }).nth(4).waitFor({ timeout: 45000 }).catch(async (e) => {
    throw new Error(`${e.message.split('\n')[0]}\n status: ${await card.locator('.ia-status').last().innerText()}\n sent: ${JSON.stringify(await sentNow())}`);
  });
  const sent = await sentNow();
  const hooks = await sw.evaluate(() => globalThis.__ccpTestHooks);
  assert(hooks.drop === 0 && hooks.lose === 0, `hooks not used: ${JSON.stringify(hooks)}`);
  assert(sent.length === before + 1 && /Question: Could xs be null here\?\s*$/.test(sent[sent.length - 1]), `typed ${sent.length - before} time(s): ${JSON.stringify(sent.slice(before))}`);
  assert(!/Receiving end|message port/i.test(await card.innerText()), 'raw browser error shown');
});

await check('inline ask: the background stopped mid-question (as Firefox does after 30 s) — asked again, typed once', async () => {
  const card = ws.locator('.ia-card');
  const sentNow = () => helperPage.evaluate(() => window.__sent);
  const before = (await sentNow()).length;
  const answers = await card.locator('.ia-a').count();
  const worker = ctx.serviceWorkers()[0];
  await worker.evaluate(() => (globalThis.__ccpTestHooks = { pauseAfter: 4000 }));
  await card.locator('.ia-foot input').fill('Why start the sum at 0?');
  await card.locator('.ia-foot input').press('Enter');
  // The question has been typed in the helper chat; the background is still holding the reply: stop it now.
  for (let i = 0; i < 40 && (await sentNow()).length === before; i += 1) await page.waitForTimeout(100);
  const cdp = await ctx.newCDPSession(page);
  const { targetInfos } = await cdp.send('Target.getTargets');
  const swTarget = targetInfos.find((t) => t.type === 'service_worker' && /service-worker\.js$/.test(t.url));
  assert(swTarget, `no service worker target: ${targetInfos.map((t) => `${t.type} ${t.url}`).join(', ')}`);
  await cdp.send('Target.closeTarget', { targetId: swTarget.targetId });
  await card.locator('.ia-btn', { hasText: 'Copy answer' }).nth(answers).waitFor({ timeout: 45000 }).catch(async (e) => {
    throw new Error(`${e.message.split('\n')[0]}\n status: ${await card.locator('.ia-status').last().innerText()}\n sent: ${JSON.stringify((await sentNow()).slice(before))}`);
  });
  const sent = (await sentNow()).slice(before);
  assert(sent.length === 1 && /Why start the sum at 0\?/.test(sent[0]), `typed ${sent.length} time(s): ${JSON.stringify(sent)}`);
  assert(!/Receiving end|message (port|channel)|Could not reach|broke/i.test(await card.locator('.ia-status').last().innerText()), `error shown: ${await card.locator('.ia-status').last().innerText()}`);
  sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent('serviceworker'));
  assert(await sw.evaluate(() => typeof chrome.tabs.query === 'function'), 'background did not come back');
});

await check('inline ask: a new selection keeps the open card, its answers, and asks about the new code', async () => {
  const card = ws.locator('.ia-card');
  const answers = await card.locator('.ia-a').count();
  await ws.locator('.cm-content').first().focus(); // the open card covers the middle of the editor
  await page.keyboard.press('ControlOrMeta+End');
  await page.keyboard.press('Shift+ArrowUp');
  await page.keyboard.press('ControlOrMeta+Shift+k');
  await page.waitForTimeout(300);
  assert((await card.count()) === 1, `cards: ${await card.count()}`);
  assert((await card.locator('.ia-a').count()) === answers, 'earlier answers were dropped');
  assert(await card.locator('.ia-sep').last().isVisible(), 'no marker for the new selection');
  const before = (await helperPage.evaluate(() => window.__sent)).length;
  await card.locator('.ia-foot input').fill('What does this line do?');
  await card.locator('.ia-foot input').press('Enter');
  await card.locator('.ia-btn', { hasText: 'Copy answer' }).nth(answers).waitFor({ timeout: 30000 });
  const sent = await helperPage.evaluate(() => window.__sent);
  assert(sent.length === before + 1 && /```java/.test(sent[sent.length - 1]) && /What does this line do\?/.test(sent[sent.length - 1]), `new selection not sent with the question: ${sent[sent.length - 1]}`);
});

await check('inline ask: a helper tab left alone in a (minimised) window by an older version moves beside the lesson', async () => {
  await sw.evaluate(async () => {
    const [t] = await chrome.tabs.query({ url: 'https://claude.ai/chat/doubts-*' });
    await chrome.windows.create({ tabId: t.id, state: 'minimized', focused: false });
  });
  await page.bringToFront();
  const card = ws.locator('.ia-card');
  const answers = await card.locator('.ia-a').count();
  await card.locator('.ia-foot input').fill('Is there a shorter way?');
  await card.locator('.ia-foot input').press('Enter');
  await card.locator('.ia-btn', { hasText: 'Copy answer' }).nth(answers).waitFor({ timeout: 45000 });
  const where = await sw.evaluate(async (lesson) => {
    const tabs = await chrome.tabs.query({});
    const l = tabs.find((t) => t.url === lesson);
    const hp = tabs.filter((t) => /doubts-/.test(t.url));
    return { minimised: (await chrome.windows.getAll()).filter((w) => w.state === 'minimized').length, helpers: hp.length, sameWindow: hp[0]?.windowId === l?.windowId, lessonActive: l?.active };
  }, LESSON);
  assert(!where.minimised && where.helpers === 1 && where.sameWindow && where.lessonActive, JSON.stringify(where));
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

await check('ui polish before collect: chips off the greeting and last reply; one primary per bar, 2px ring; another chat shows no run yet; dark text >= 4.5:1', async () => {
  if (await ws.locator('#panel').isVisible()) await ws.locator('#close').click();
  await page.waitForTimeout(600);
  // AC-4: scrolled to the end, the chips sit below the last reply line.
  await page.evaluate(() => {
    for (const m of [document.querySelector('main'), document.scrollingElement]) m.scrollTop = m.scrollHeight;
  });
  await page.waitForTimeout(900);
  const chips = () =>
    page.evaluate(() => {
      const q = document.querySelector('cx-quick');
      const shown = !!q && getComputedStyle(q).display !== 'none';
      const tops = [...(q?.shadowRoot.querySelectorAll('button') ?? [])].map((b) => b.getBoundingClientRect()).filter((r) => r.height).map((r) => r.top);
      const replies = document.querySelectorAll('.font-claude-response');
      const rg = document.createRange();
      if (replies.length) rg.selectNodeContents(replies[replies.length - 1]);
      // lines on screen only (the scroller clips the rest)
      const view = document.querySelector('main').getBoundingClientRect();
      const rects = [...rg.getClientRects()].filter((r) => r.height && r.bottom <= view.bottom + 0.5);
      return { shown, chipsTop: Math.min(...tops), lastLine: rects.length ? Math.max(...rects.map((r) => r.bottom)) : null };
    });
  const long = await chips();
  assert(long.shown && long.lastLine !== null && long.lastLine <= long.chipsTop, `chips cover the last reply line: ${JSON.stringify(long)}`);
  // AC-4: an empty new chat shows no chips.
  await page.evaluate(() => document.querySelector('main').replaceChildren());
  await page.waitForTimeout(1500);
  const empty = await chips();
  assert(!empty.shown || empty.chipsTop === Infinity, `chips on an empty chat: ${JSON.stringify(empty)}`);
  await page.goto(LESSON);
  await page.waitForTimeout(1800);
  // AC-6: the chat Run toolbar has one solid primary (Run again).
  await page.locator('cx-code-toolbar').last().getByRole('button', { name: '▶ Run' }).click();
  await page.locator('cx-run .box').last().locator('.status.ok, .status.err').waitFor({ timeout: 30000 });
  const runPrim = await page.locator('cx-run').last().evaluate((r) => [...r.shadowRoot.querySelectorAll('button.primary')].filter((b) => b.getClientRects().length).map((b) => b.textContent.trim()));
  assert(runPrim.length === 1 && /Run again/.test(runPrim[0]), `chat Run toolbar primaries: ${runPrim}`);
  // AC-6: the workspace toolbar has one solid primary (Run); Tab from it reaches a ghost button with a 2px solid ring.
  await page.locator('cx-code-toolbar').nth(2).getByRole('button', { name: 'Open in workspace' }).click();
  await ws.locator('#panel').waitFor({ state: 'visible' });
  await page.waitForTimeout(1200);
  const choice = ws.locator('.choice').first();
  if (await choice.isVisible().catch(() => false)) await choice.click();
  await page.waitForTimeout(600);
  const prim = await ws.locator('.code-view .toolbar .btn.primary').evaluateAll((els) => els.filter((e) => e.getClientRects().length).map((e) => e.textContent.trim()));
  assert(prim.length === 1 && /Run/.test(prim[0]), `workspace toolbar primaries: ${prim}`);
  await ws.locator('.code-view .toolbar .btn.primary').focus();
  const focused = () =>
    page.evaluate(() => {
      const a = document.getElementById('claude-java-ide-host').shadowRoot.activeElement;
      const s = getComputedStyle(a);
      return { text: a.textContent.trim().slice(0, 40), ghost: a.classList.contains('ghost'), fv: a.matches(':focus-visible'), w: s.outlineWidth, st: s.outlineStyle };
    });
  let ring = await focused();
  assert(/Run/.test(ring.text), `Run did not take focus: ${JSON.stringify(ring)}`);
  for (let i = 0; i < 6 && !ring.ghost; i += 1) {
    await page.keyboard.press('Tab');
    ring = await focused();
  }
  assert(ring.ghost && ring.fv && ring.w === '2px' && ring.st === 'solid', `focus ring: ${JSON.stringify(ring)}`);
  // AC-8: the workspace (dark) muted and chip text.
  const wsLow = await lowContrast(page, 'claude-java-ide-host', '#panel', ['--muted', '--ok', '--error', '--warn', '--text']);
  assert(!wsLow.length, `workspace contrast: ${wsLow.join('; ')}`);
  // AC-1: run in this chat, then open another chat: its Output says no run yet (not this chat's run).
  await ws.locator('.code-view .toolbar .btn.primary').click();
  await ws.locator('.run-status').waitFor({ timeout: 30000 });
  assert(/exit code/.test(await ws.locator('.bottom-body').innerText()), 'no run output in this chat');
  const go = (p) =>
    page.evaluate((p) => {
      history.pushState({}, '', p);
      document.body.append(document.createElement('div'));
    }, p);
  await go('/chat/7a1d2c3b-4e5f-4a6b-8c7d-9e0f1a2b3c4d');
  await page.waitForTimeout(2000);
  await ws.getByRole('tab', { name: 'Output' }).click();
  const other = await ws.locator('.bottom-body').innerText();
  assert(/No run yet for this chat/.test(other), `chat B Output: ${other.slice(0, 200)}`);
  await go(new URL(LESSON).pathname);
  await page.waitForTimeout(2000);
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
  // AC-3: after Collect, the first and last line numbers sit on their content lines (within 1px).
  await page.waitForTimeout(300);
  const gutter = await page.evaluate(() => {
    const ed = [...document.getElementById('claude-java-ide-host').shadowRoot.querySelectorAll('.cm-editor')].find((e) => e.getClientRects().length);
    const nums = [...ed.querySelectorAll('.cm-lineNumbers .cm-gutterElement')].filter((e) => e.offsetHeight && /^\d+$/.test(e.textContent.trim()));
    const lines = [...ed.querySelectorAll('.cm-content .cm-line')];
    const off = (g) => g.getBoundingClientRect().top - lines[Number(g.textContent) - 1].getBoundingClientRect().top;
    return { n: nums.length, lines: lines.length, first: off(nums[0]), last: off(nums[nums.length - 1]) };
  });
  assert(gutter.n > 1 && Math.abs(gutter.first) <= 1 && Math.abs(gutter.last) <= 1, `gutter vs lines: ${JSON.stringify(gutter)}`);
});

await check('problems: plain words under the error; Hint then Smallest fix are answered in the helper card by the error (hint code folded), More help steps on; never the lesson chat', async () => {
  await ws.locator('button[title="New file"], button[aria-label="New file"]').first().click();
  const box = ws.locator('input[aria-label="New file name"], .dialog input').first();
  await box.waitFor({ state: 'visible' });
  await page.evaluate(
    () =>
      new Promise((r) => {
        requestAnimationFrame(() => requestAnimationFrame(r));
      }),
  );
  await box.fill('Dog.java');
  await box.press('Enter');
  await page.waitForTimeout(300);
  await ws.locator('.cm-content').first().click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.insertText('public class Dog {\n    @Override\n    public void speak() {}\n}');
  await page.keyboard.press('ControlOrMeta+s');
  const lessonBefore = (await page.evaluate(() => window.__sent ?? [])).length;
  await ws.getByRole('button', { name: 'Compile', exact: true }).click();
  const problem = ws.locator('.problem', { hasText: 'Dog.java' }).first();
  await problem.waitFor({ timeout: 45000 });
  const plain = await problem.locator('.problem-plain').innerText();
  assert(/In plain words: @Override says this method replaces one/.test(plain), `plain words: ${plain}`);
  await problem.getByRole('button', { name: 'Hint', exact: true }).click();
  const card = ws.locator('.ia-card');
  await card.waitFor({ state: 'visible', timeout: 5000 });
  assert(/Dog\.java.*compiler error/.test(await card.locator('.where').innerText()), await card.locator('.where').innerText());
  // A second chip while the first answer is coming waits for it, and is asked after it, in the same card.
  await problem.getByRole('button', { name: 'Smallest fix' }).click();
  assert(await card.locator('.ia-sep', { hasText: 'Next: Smallest fix' }).isVisible(), 'second question not queued');
  await card.locator('.ia-btn', { hasText: 'Copy answer' }).nth(1).waitFor({ timeout: 60000 });
  const helper = ctx.pages().find((p) => p !== page && /claude\.ai\/chat\/doubts-/.test(p.url()));
  assert(helper, `no helper chat: ${ctx.pages().map((p) => p.url())}`);
  const mine = async () => (await helper.evaluate(() => window.__sent)).filter((s) => /Dog\.java|Question: (Show me the smallest|Explain in plain words)/.test(s));
  let sent = await mine();
  assert(sent.length === 2, `helper got ${sent.length}: ${JSON.stringify(sent)}`);
  assert(/The compiler reported this \(Dog\.java, line \d\):\n```\n.*method does not override/s.test(sent[0]) && /> marks the line/.test(sent[0]) && /Question: Give me one small hint/.test(sent[0]), sent[0]);
  assert(!/The compiler reported/.test(sent[1]) && /Question: Show me the smallest possible correction/.test(sent[1]), `the same error was sent again: ${sent[1]}`);
  assert(!(await card.locator('.ia-sep', { hasText: 'Next:' }).count()), 'queued note left behind');
  // The hint's code is folded away; the fix shows its code.
  const hintAnswer = card.locator('.ia-a').nth(0);
  assert((await hintAnswer.locator('details.ia-fold').count()) === 1 && !(await hintAnswer.locator('details.ia-fold').evaluate((d) => d.open)), 'hint code not folded');
  assert(!(await card.locator('.ia-a').nth(1).locator('details.ia-fold').count()), 'fix code folded');
  // After the hint: one "More help" button for the next step; after the fix: the concept.
  assert(await card.locator('.ia-more', { hasText: 'More help: Explain' }).isVisible(), 'no More help after the hint');
  assert(await card.locator('.ia-more', { hasText: 'Next: Teach the concept' }).isVisible(), 'no concept step after the fix');
  await card.locator('.ia-more', { hasText: 'More help: Explain' }).click();
  await card.locator('.ia-btn', { hasText: 'Copy answer' }).nth(2).waitFor({ timeout: 60000 });
  sent = await mine();
  assert(sent.length === 3 && /Question: Explain in plain words what this error means/.test(sent[2]), `More help sent: ${sent[2]}`);
  assert((await page.evaluate(() => window.__sent ?? [])).length === lessonBefore, 'lesson chat got the question');
  const c = await card.boundingBox();
  const e = await problem.locator('.problem-msg').boundingBox();
  const apart = c.y + c.height <= e.y + 2 || c.y >= e.y + e.height - 2 || c.x + c.width <= e.x || c.x >= e.x + e.width;
  assert(apart, `card covers the error after three answers: card ${JSON.stringify(c)}, error ${JSON.stringify(e)}`);
  await page.screenshot({ path: path.join(shots, 'problem-ask.png') });
  await card.locator('.ia-x').click();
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
  // The selection is quoted in the popup and the question box is there without another click; lenses sit behind More.
  assert((await pop.locator('.sel-quote').innerText()).length > 10 && (await pop.locator('input').isVisible()), 'quote or question box missing');
  assert(!(await pop.getByRole('button', { name: 'Simpler' }).isVisible()), 'lenses shown before More');
  const stillSelected = await page.evaluate(() => String(getSelection()).length);
  await pop.getByRole('button', { name: 'More ways to ask' }).click();
  assert((await page.evaluate(() => String(getSelection()).length)) === stillSelected && stillSelected > 10, 'pressing a popup button dropped the page selection');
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

await check('selection popup: typing a doubt (capital letter, page scrolling, long text) keeps the box open', async () => {
  const p = page.locator('main p').first();
  await p.evaluate((el) => el.scrollIntoView({ block: 'center' }));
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
  const input = pop.locator('input');
  await input.click();
  await page.keyboard.down('Shift');
  await page.keyboard.press('KeyW');
  await page.keyboard.up('Shift');
  await page.keyboard.type('hy does this work, and when would it fail in a real interview question about it');
  // Claude still writing scrolls the page under the popup.
  await page.evaluate(() => {
    window.dispatchEvent(new Event('scroll'));
    document.querySelector('main')?.dispatchEvent(new Event('scroll'));
  });
  await page.keyboard.press('Shift+ArrowLeft');
  await page.waitForTimeout(150);
  assert(await input.isVisible(), 'the doubt box closed while typing');
  const typed = await input.inputValue();
  assert(/^Why does this work/.test(typed), `typed text lost: "${typed}"`);
  await page.keyboard.press('Escape');
  assert(!(await pop.count()), 'Esc did not close the popup');
});

await check('selection popup: while not in use it follows its selection on scroll, and goes once the selection is off screen', async () => {
  const p = page.locator('main p').first();
  await p.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(200);
  await p.evaluate((el) => {
    const r = document.createRange();
    r.selectNodeContents(el);
    getSelection().removeAllRanges();
    getSelection().addRange(r);
  });
  await p.dispatchEvent('mouseup');
  const pop = page.locator('#ccp-tools-host .sel-pop');
  await pop.waitFor({ timeout: 3000 });
  const top0 = (await pop.boundingBox()).y;
  const scroller = await page.evaluate(() => {
    const el = [document.querySelector('main'), ...document.querySelectorAll('main *')].find((x) => x && x.scrollHeight > x.clientHeight + 40 && /auto|scroll/.test(getComputedStyle(x).overflowY));
    return el ? (el.setAttribute('data-test-scroller', ''), true) : false;
  });
  const scrollBy = (dy) =>
    page.evaluate((d) => {
      const el = document.querySelector('[data-test-scroller]') ?? document.scrollingElement;
      el.scrollTop += d;
      (el === document.scrollingElement ? window : el).dispatchEvent(new Event('scroll'));
    }, dy);
  await scrollBy(40);
  await page.waitForTimeout(150);
  assert(await pop.isVisible(), `a small scroll closed the popup (scroller found: ${scroller})`);
  const top1 = (await pop.boundingBox()).y;
  assert(Math.abs(top0 - 40 - top1) <= 3, `popup did not follow the selection: ${top0} -> ${top1}`);
  await scrollBy(3000);
  await page.waitForTimeout(150);
  assert(!(await pop.count()), 'popup stayed with its selection off screen');
  await page.evaluate(() => {
    getSelection().removeAllRanges();
    document.querySelector('[data-test-scroller]')?.removeAttribute('data-test-scroller');
  });
});

await check('reading shortcuts: Alt+Shift+= and - change the text size on the page, Alt+Shift+[ and ] step the line width', async () => {
  const prefs = () => sw.evaluate(async () => (await chrome.storage.local.get('chatPrefs')).chatPrefs ?? {});
  const before = await prefs();
  await sw.evaluate(async (b) => chrome.storage.local.set({ chatPrefs: { ...b, enabled: true, fontSize: 17, fullWidth: false, lineWidth: 900 } }), before);
  await page.waitForTimeout(400);
  await page.locator('main').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('Alt+Shift+Equal');
  await page.waitForTimeout(500);
  assert((await prefs()).fontSize === 18, `size after +: ${(await prefs()).fontSize}`);
  const px = await page.locator('main .font-claude-response p').first().evaluate((el) => getComputedStyle(el).fontSize);
  assert(px === '18px', `paragraph is ${px}`);
  await page.keyboard.press('Alt+Shift+Minus');
  await page.keyboard.press('Alt+Shift+Minus');
  await page.waitForTimeout(500);
  assert((await prefs()).fontSize === 16, `size after two -: ${(await prefs()).fontSize}`);
  await page.keyboard.press('Alt+Shift+BracketRight');
  await page.waitForTimeout(500);
  let p = await prefs();
  assert(p.lineWidth === 1100 && p.fullWidth === false, JSON.stringify(p));
  await page.keyboard.press('Alt+Shift+BracketRight');
  await page.waitForTimeout(500);
  p = await prefs();
  assert(p.fullWidth === true, JSON.stringify(p));
  await page.keyboard.press('Alt+Shift+BracketLeft');
  await page.waitForTimeout(500);
  p = await prefs();
  assert(p.lineWidth === 1100 && p.fullWidth === false, `narrower from Full: ${JSON.stringify(p)}`);
  // Alt+Shift+W belongs to the workspace (a browser command): the page must not also change the width with it.
  await page.keyboard.press('Alt+Shift+KeyW');
  await page.waitForTimeout(400);
  assert((await prefs()).lineWidth === 1100 && (await prefs()).fullWidth === false, 'Alt+Shift+W changed the line width');
  await sw.evaluate(async (b) => chrome.storage.local.set({ chatPrefs: b }), before);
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
  // no hints option is pre-selected: the preview asks for a choice, and Save says so inline and moves focus to the group
  assert((await record.locator('input[type="radio"]:checked').count()) === 0, 'a hints option was pre-selected');
  assert(/Choose how many hints you used\./.test(await record.locator('.pl-preview').innerText()), await record.locator('.pl-preview').innerText());
  assert((await record.getByRole('group', { name: 'Hints needed' }).count()) === 1 && (await record.getByRole('group', { name: 'What you showed' }).count()) === 1, 'evidence and hints should be labelled groups');
  await record.getByRole('button', { name: 'Save session' }).click();
  await page.waitForTimeout(300);
  assert(/Choose how many hints/.test(await record.locator('.err').innerText()), 'inline error missing');
  assert(await page.evaluate(() => /^hints-/.test(document.querySelector('#ccp-tools-host').shadowRoot.activeElement?.name ?? '')), 'focus did not move to the hints group');
  assert(!(await sw.evaluate(() => chrome.storage.local.get('ccpPlan'))).ccpPlan, 'nothing should be saved without a hints choice');
  await record.getByLabel('None', { exact: true }).check();
  assert(/Saves: Apply, back in 4 days\./.test(await record.locator('.pl-preview').innerText()), await record.locator('.pl-preview').innerText());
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

await check('plan: a half-filled record form survives a storage re-render', async () => {
  const tools = page.locator('#ccp-tools-host');
  await page.keyboard.press('Alt+Shift+L');
  await tools.getByRole('tab', { name: 'Roadmap' }).click();
  await tools.locator('.plan-topic[data-topic="composition"] .pname').click();
  const record = tools.locator('.pl-record');
  await record.locator('summary').click();
  await record.getByLabel('I explained the concept in my own words').check();
  await record.getByLabel('One', { exact: true }).check();
  await record.getByLabel('Mistake', { exact: true }).fill('half typed note');
  await sw.evaluate(() => chrome.storage.local.set({ ccpDrills: { pace: 3 } }));
  await page.waitForTimeout(700);
  const again = tools.locator('.pl-record');
  assert((await again.getAttribute('open')) !== null, 'the form closed on re-render');
  assert(await again.getByLabel('I explained the concept in my own words').isChecked(), 'the ticked box was lost on re-render');
  assert(await again.getByLabel('One', { exact: true }).isChecked(), 'the hints choice was lost on re-render');
  assert((await again.getByLabel('Mistake', { exact: true }).inputValue()) === 'half typed note', 'the typed mistake was lost on re-render');
  await page.keyboard.press('Escape');
});

await check('plan: could not recall clears the evidence and shows Relearn with its due date; Progress shows used-on-your-own and still fresh; ladder, preview and badges have names', async () => {
  const tools = page.locator('#ccp-tools-host');
  await page.keyboard.press('Alt+Shift+L');
  await tools.getByRole('tab', { name: 'Roadmap' }).click();
  await tools.locator('.plan-topic[data-topic="composition"] .pname').click();
  assert(/Mastery ladder: shown Apply/.test(await tools.locator('.pl-ladder').getAttribute('aria-label')), 'ladder has no accessible name');
  const record = tools.locator('.pl-record');
  if ((await record.getAttribute('open')) === null) await record.locator('summary').click();
  await record.getByLabel('I could not recall it').check();
  assert(/Saves: Relearn, Reproduce, back in 1 day\./.test(await record.locator('.pl-preview').innerText()), await record.locator('.pl-preview').innerText());
  await record.getByRole('button', { name: 'Save session' }).click();
  await page.waitForTimeout(600);
  const comp = (await sw.evaluate(() => chrome.storage.local.get('ccpPlan'))).ccpPlan.topicState.composition;
  assert(comp.mastery === 2 && comp.interval === 1 && Object.values(comp.evidence).every((v) => v === false), JSON.stringify(comp));
  assert(/Relearn: could not recall on/.test(await tools.locator('.view.plan').innerText()), 'Learn view should show the relearn line');
  await tools.getByRole('tab', { name: 'Today', exact: true }).click();
  const today = await tools.locator('.view.plan').innerText();
  assert(/Relearn: could not recall on .+, due /.test(today), today);
  await page.screenshot({ path: path.join(shots, 'plan-relearn.png') });
  await tools.getByRole('tab', { name: 'Roadmap' }).click();
  assert(/Relearn: could not recall on/.test(await tools.locator('.plan-topic[data-topic="composition"]').innerText()), 'Roadmap row should say Relearn');
  await tools.getByRole('tab', { name: 'Progress' }).click();
  assert(/Used on your own: \d+ of 12 · still fresh: \d+/.test(await tools.locator('.pl-counts').first().innerText()), await tools.locator('.pl-counts').first().innerText());
  assert((await tools.locator('progress.pl-bar').first().getAttribute('aria-label')).length > 10, 'track bar has no name');
  assert((await page.evaluate(() => [...document.querySelector('#ccp-tools-host').shadowRoot.querySelectorAll('[style]')].length)) === 0, 'an inline style attribute is on screen');
  await page.screenshot({ path: path.join(shots, 'plan-progress.png') });
  await page.keyboard.press('Escape');
});

await check('plan: a failed storage read shows a Retry banner and writes nothing; after Retry the real plan is back', async () => {
  const tools = page.locator('#ccp-tools-host');
  const before = JSON.stringify((await sw.evaluate(() => chrome.storage.local.get('ccpPlan'))).ccpPlan);
  const cdp = await ctx.newCDPSession(page);
  const worlds = [];
  cdp.on('Runtime.executionContextCreated', (e) => worlds.push(e.context));
  await cdp.send('Runtime.enable');
  await page.waitForTimeout(300);
  const ids = worlds.filter((w) => /^chrome-extension:/.test(w.origin)).map((w) => w.id);
  assert(ids.length, 'no extension world found');
  const evalIn = (expression) => Promise.all(ids.map((contextId) => cdp.send('Runtime.evaluate', { contextId, expression }).catch(() => null)));
  await evalIn("globalThis.__realGet = chrome.storage.local.get; chrome.storage.local.get = () => Promise.reject(new Error('storage down'))");
  try {
    await page.keyboard.press('Alt+Shift+L');
    const alert = tools.locator('.view.plan [role="alert"]');
    await alert.waitFor({ timeout: 3000 });
    assert(/Could not read your study plan/.test(await alert.innerText()) && (await tools.getByRole('tab', { name: 'Today', exact: true }).count()) === 0, 'banner missing or plan controls still shown');
    await page.screenshot({ path: path.join(shots, 'plan-read-failed.png') });
    await tools.getByRole('button', { name: 'Retry' }).click();
    await page.waitForTimeout(300);
    assert((await alert.count()) === 1, 'Retry should fail again while storage is down');
  } finally {
    await evalIn('if (globalThis.__realGet) chrome.storage.local.get = globalThis.__realGet');
  }
  await tools.getByRole('button', { name: 'Retry' }).click();
  await page.waitForTimeout(800);
  assert(await tools.getByRole('tab', { name: 'Today', exact: true }).count(), `after Retry: ${await tools.locator('.body').innerText()}`);
  assert(JSON.stringify((await sw.evaluate(() => chrome.storage.local.get('ccpPlan'))).ccpPlan) === before, 'the stored plan changed');
  await cdp.detach();
  await page.keyboard.press('Escape');
});

await check('plan: when the message box cannot be found, an error toast offers Copy prompt; nothing is sent', async () => {
  const tools = page.locator('#ccp-tools-host');
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'https://claude.ai' });
  await page.locator('main').click({ position: { x: 5, y: 5 } });
  if (!(await tools.locator('.panel').isVisible())) await page.keyboard.press('Alt+Shift+L');
  await tools.getByRole('tab', { name: 'Roadmap' }).click();
  await tools.locator('.plan-topic[data-topic="composition"] .pname').click();
  const sentBefore = (await page.evaluate(() => window.__sent ?? [])).length;
  await page.evaluate(() => {
    const box = document.querySelector('.ProseMirror');
    window.__box = { box, parent: box.parentElement, next: box.nextSibling };
    box.remove();
  });
  await tools.locator('button[data-mode="reconstruct"]').click();
  const toast = tools.locator('.toast.error');
  try {
    await toast.getByRole('button', { name: 'Copy prompt' }).waitFor({ timeout: 5000 });
    assert(/Couldn't put the prompt into Claude's message box/.test(await toast.innerText()), await toast.innerText());
    await toast.getByRole('button', { name: 'Copy prompt' }).click();
    await page.waitForTimeout(400);
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    assert(/<lesson>/.test(copied) && /Topic: Composition/.test(copied) && /Mode: Reconstruct/.test(copied), copied.slice(0, 200));
    assert((await page.evaluate(() => window.__sent ?? [])).length === sentBefore, 'something was sent');
  } finally {
    await page.evaluate(() => window.__box.parent.insertBefore(window.__box.box, window.__box.next));
  }
  await page.locator('main').click({ position: { x: 5, y: 5 } });
  if (await tools.locator('.panel').isVisible()) await page.keyboard.press('Alt+Shift+L');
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

await check('palette: finds actions with their shortcuts (prompt searches unchanged); Keyboard shortcuts shows the card', async () => {
  const tools = page.locator('#ccp-tools-host');
  await page.locator('.ProseMirror').click();
  await page.keyboard.press('Alt+Shift+KeyP');
  const input = tools.locator('.pal-input');
  await input.waitFor({ state: 'visible', timeout: 3000 });
  await input.fill('wid');
  const first = tools.locator('.pal-item').first();
  assert(/Wider lines/.test(await first.innerText()) && /Alt\s*\+\s*Shift\s*\+\s*\]/.test(await first.innerText()), await first.innerText());
  await input.fill('hint');
  assert(!(await tools.locator('.pal-item.pal-act').count()), 'an action crowds a prompt search');
  await input.fill('keyboard');
  await page.keyboard.press('Enter');
  const card = tools.locator('.welcome', { hasText: 'Keyboard shortcuts' });
  await card.waitFor({ timeout: 3000 });
  assert(/Alt\s*\+\s*Shift\s*\+\s*P\s*find any action/.test(await card.innerText()), await card.innerText());
  assert(await tools.locator('.palette-wrap').isHidden(), 'palette stayed open');
  await card.getByRole('button', { name: 'Got it' }).click();
});

// ---- UI upgrades: tab keys, palette Go to / Recent / footer, overlay focus, live regions, Run card ----
const toolsState = () =>
  page.evaluate(() => {
    const root = document.querySelector('#ccp-tools-host').shadowRoot;
    const tabs = [...root.querySelectorAll('[role="tab"]')];
    const strip = root.querySelector('.tabs').getBoundingClientRect();
    const sel = tabs.find((t) => t.getAttribute('aria-selected') === 'true');
    const act = root.activeElement;
    const box = (act ?? sel)?.getBoundingClientRect();
    return {
      selected: sel?.dataset.tab,
      tabindex: tabs.map((t) => t.tabIndex).join(','),
      labelled: root.querySelector('#ccp-panel').getAttribute('aria-labelledby'),
      active: act?.id ?? '',
      inView: !!box && box.left >= strip.left - 1 && box.right <= strip.right + 1,
      titles: tabs.map((t) => t.title),
    };
  });

await check('tools tabs: arrows reach Export inside the strip, Alt+Shift+1..8 jump, titles carry the keys', async () => {
  const tools = page.locator('#ccp-tools-host');
  await page.locator('.ProseMirror').click();
  await page.keyboard.press('Alt+Shift+KeyL');
  await tools.locator('#ccp-tab-plan').waitFor({ timeout: 3000 });
  await tools.locator('#ccp-tab-plan').focus();
  for (let i = 0; i < 7; i += 1) await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(500);
  const st = await toolsState();
  assert(st.selected === 'export' && st.active === 'ccp-tab-export' && st.inView, `after 7 x ArrowRight: ${JSON.stringify(st)}`);
  assert(st.tabindex === '-1,-1,-1,-1,-1,-1,-1,0' && st.labelled === 'ccp-tab-export', JSON.stringify(st));
  assert(st.titles[6] === 'Notes (Alt+Shift+7)' && st.titles[0] === 'Plan (Alt+Shift+1)', st.titles.join('|'));
  await page.keyboard.press('Home');
  await page.waitForTimeout(300);
  assert((await toolsState()).selected === 'plan', 'Home did not select Plan');
  // Chords match the physical digit key; plain Alt+digit and Ctrl/Meta combinations do nothing.
  await page.keyboard.press('Alt+Shift+Digit7');
  await page.waitForTimeout(400);
  assert((await toolsState()).selected === 'notes', 'Alt+Shift+7 did not open Notes');
  await page.keyboard.press('Alt+Digit2');
  await page.keyboard.press('Control+Alt+Shift+Digit2');
  await page.keyboard.press('Meta+Alt+Shift+Digit2');
  await page.waitForTimeout(300);
  assert((await toolsState()).selected === 'notes', 'a wrong chord moved the tab');
  for (const [i, id] of ['plan', 'concepts', 'interview', 'outline', 'prompts', 'bookmarks', 'notes', 'export'].entries()) {
    await page.keyboard.press(`Alt+Shift+Digit${i + 1}`);
    await page.waitForTimeout(150);
    assert((await toolsState()).selected === id, `Alt+Shift+${i + 1} -> ${(await toolsState()).selected}`);
  }
  await page.keyboard.press('Escape');
  // Closed panel: the chord opens it on that tab.
  await page.locator('.ProseMirror').click();
  await page.keyboard.press('Alt+Shift+Digit4');
  await tools.locator('.panel').waitFor({ state: 'visible', timeout: 3000 });
  assert((await toolsState()).selected === 'outline', 'chord did not open the closed panel on Outline');
  await page.keyboard.press('Escape');
});

await check('palette: Go to actions with aliases, Recent (max 3, memory only), footer hints, key cap, focus kept and returned', async () => {
  const tools = page.locator('#ccp-tools-host');
  const open = async () => {
    await page.locator('.ProseMirror').click();
    await page.keyboard.press('Alt+Shift+KeyP');
    await tools.locator('.pal-input').waitFor({ state: 'visible', timeout: 3000 });
    await page.waitForFunction(() => document.querySelector('#ccp-tools-host').shadowRoot.activeElement?.classList.contains('pal-input'), null, { timeout: 3000 });
  };
  await open();
  assert((await tools.locator('.pal-row .keycap').count()) === 1, 'no key cap in the palette input row');
  assert((await tools.locator('.palette').getAttribute('aria-label')) && (await tools.locator('.palette').getAttribute('role')) === 'dialog', 'palette is not a labelled dialog');
  for (let i = 0; i < 10; i += 1) await page.keyboard.press('Tab');
  assert(await tools.locator('.pal-input').evaluate((el) => el.getRootNode().activeElement === el), 'Tab left the palette');
  await tools.locator('.pal-input').fill('docx');
  const first = tools.locator('.pal-item').first();
  assert(/Go to Export/.test(await first.innerText()) && /docx/.test(await first.innerText()), await first.innerText());
  const foot = (await tools.locator('.pal-foot').innerText()).replace(/\s+/g, ' ');
  assert(/Enter/.test(foot) && /Esc/.test(foot) && /Alt\s*Shift\s*8/.test(foot), `footer: ${foot}`);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(400);
  assert((await toolsState()).selected === 'export', 'Go to Export did not open Export');
  await page.keyboard.press('Escape');
  await open();
  const groups = await tools.locator('.pal-group').evaluateAll((els) => els.map((e) => e.textContent));
  assert(groups[0] === 'Recent' && groups[1] === 'All actions', `groups: ${groups}`);
  assert(/Go to Export/.test(await tools.locator('.pal-item').first().innerText()), 'Recent does not start with the last action');
  await page.keyboard.press('Escape');
  for (const q of ['concepts', 'notes', 'outline']) {
    await open();
    await tools.locator('.pal-input').fill(`go to ${q}`);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(300);
    await page.keyboard.press('Escape');
  }
  await open();
  const recent = await tools.locator('.palette').evaluate((p) => {
    const kids = [...p.querySelectorAll('.pal-list > li')];
    const from = kids.findIndex((k) => k.classList.contains('pal-group') && k.textContent === 'Recent');
    const to = kids.findIndex((k, i) => i > from && k.classList.contains('pal-group'));
    return kids.slice(from + 1, to).map((k) => k.textContent.split('(')[0].trim());
  });
  assert(recent.length === 3 && /Outline/.test(recent[0]), `recent: ${recent}`);
  await page.keyboard.press('Escape');
  assert(await page.evaluate(() => document.activeElement?.classList.contains('ProseMirror')), 'focus did not return to the message box');
  const keys = await sw.evaluate(async () => Object.keys(await chrome.storage.local.get(null)));
  assert(!keys.some((k) => /recent/i.test(k)), `a recents key was stored: ${keys}`);
});

await check('keyboard shortcuts card: a labelled dialog that holds Tab, lists Alt+Shift+1..8 and gives focus back on Esc', async () => {
  const tools = page.locator('#ccp-tools-host');
  await page.locator('.ProseMirror').click();
  await page.keyboard.press('Alt+Shift+KeyP');
  await tools.locator('.pal-input').waitFor({ state: 'visible', timeout: 3000 });
  await tools.locator('.pal-input').fill('keyboard');
  await page.keyboard.press('Enter');
  const card = tools.locator('.welcome[role="dialog"]');
  await card.waitFor({ timeout: 3000 });
  assert((await card.getAttribute('aria-labelledby')) === 'ccp-card-title', 'card is not labelled');
  assert(/Alt\s*\+\s*Shift\s*\+\s*1…8/.test(await card.innerText()), await card.innerText());
  for (let i = 0; i < 4; i += 1) await page.keyboard.press('Tab');
  assert(await page.evaluate(() => document.querySelector('#ccp-tools-host').shadowRoot.activeElement?.textContent === 'Got it'), 'Tab left the card');
  await page.keyboard.press('Escape');
  assert((await card.count()) === 0, 'Esc did not close the card');
  assert(await page.evaluate(() => document.activeElement?.classList.contains('ProseMirror')), 'focus did not return to the opener');
});

await check('live regions: the alert region has no aria-live of its own; no inline style attributes in the extension shadow roots', async () => {
  await page.goto(LESSON);
  await page.waitForTimeout(1800);
  const r = await page.evaluate(() => {
    const root = document.querySelector('#ccp-tools-host').shadowRoot;
    const alert = root.querySelector('[role="alert"].sr-only');
    const status = root.querySelector('[role="status"].sr-only');
    const styled = [...document.querySelectorAll('#ccp-tools-host, cx-run')].flatMap((h) => [...(h.shadowRoot?.querySelectorAll('[style]') ?? [])].map((e) => `${h.tagName}>${e.outerHTML.slice(0, 80)}`));
    return { alertLive: alert?.hasAttribute('aria-live'), hasAlert: !!alert, hasStatus: !!status, styled };
  });
  assert(r.hasAlert && r.hasStatus && !r.alertLive, JSON.stringify(r));
  assert(!r.styled.length, `inline style attributes: ${r.styled}`);
});

await check('chat Run card: key cap, status region, Copy output (copied / blocked), Previous runs capped at 5 and cleared on chat switch, elapsed seconds', async () => {
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'https://claude.ai' });
  if (await ws.locator('#panel').isVisible()) await ws.locator('#close').click();
  const card = () => page.locator('cx-run').last();
  const read = (sel) => card().evaluate((r, sel) => r.shadowRoot.querySelector(sel)?.textContent ?? '', sel);
  await page.locator('cx-code-toolbar').last().getByRole('button', { name: '▶ Run' }).click();
  await page.locator('cx-run .box').last().locator('.status.ok, .status.err').waitFor({ timeout: 30000 });
  assert((await page.locator('cx-run').last().evaluate((r) => !!r.shadowRoot.querySelector('button.primary .keycap'))), 'Run again has no key cap');
  assert(/Ctrl|⌘/.test(await card().evaluate((r) => r.shadowRoot.querySelector('button.primary').title)), 'Run again title has no key');
  const region = await card().evaluate((r) => {
    const live = r.shadowRoot.querySelector('[role="status"]');
    return { live: live?.textContent, chip: r.shadowRoot.querySelector('.status').textContent, hasLive: live?.hasAttribute('aria-live') };
  });
  assert(region.live && region.live === region.chip && !region.hasLive, JSON.stringify(region));
  // Copy output: granted + a real click copies; an untrusted click without permission is blocked.
  const shown = await card().evaluate((r) => [...r.shadowRoot.querySelectorAll('pre')].map((p) => p.textContent).join('\n'));
  const copy = card().locator('.bar button').first();
  assert((await copy.innerText()) === 'Copy output', 'first bar button is not Copy output');
  await copy.click();
  await page.waitForTimeout(300);
  assert((await copy.innerText()) === 'Copied', `copy label: ${await copy.innerText()}`);
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  assert(clip.length > 0 && shown.includes(clip.split('\n')[0]), `clipboard ${JSON.stringify(clip)} vs ${JSON.stringify(shown)}`);
  // Denied: the clipboard call is stubbed to reject inside the extension's own (isolated) JS world.
  await page.waitForTimeout(1700);
  assert((await copy.innerText()) === 'Copy output', 'the label did not return to Copy output');
  const cdp = await ctx.newCDPSession(page);
  const worlds = [];
  cdp.on('Runtime.executionContextCreated', (e) => e.context.auxData?.type === 'isolated' && /^chrome-extension:/.test(e.context.origin) && worlds.push(e.context.id));
  await cdp.send('Runtime.enable');
  const stub = (expression) => Promise.all(worlds.map((contextId) => cdp.send('Runtime.evaluate', { contextId, expression })));
  await stub("navigator.clipboard.writeText = () => Promise.reject(new DOMException('denied', 'NotAllowedError'))");
  await copy.click();
  await page.waitForTimeout(300);
  const blocked = await copy.innerText();
  await stub('delete navigator.clipboard.writeText');
  await cdp.detach();
  assert(worlds.length > 0 && blocked === 'Copy blocked', `no Copy blocked after a denied copy (${worlds.length} worlds): ${blocked}`);
  // History: hidden after the first run, appears after the second, never more than 5.
  assert((await card().evaluate((r) => !!r.shadowRoot.querySelector('.history'))) === false, 'history shown after one run');
  for (let i = 0; i < 6; i += 1) {
    await card().evaluate((r) => r.shadowRoot.querySelector('button.primary').click());
    await page.waitForTimeout(150);
    await page.locator('cx-run .box').last().locator('.status.ok, .status.err').waitFor({ timeout: 30000 });
    await page.waitForTimeout(150);
  }
  const hist = await card().evaluate((r) => r.shadowRoot.querySelector('.history summary')?.textContent ?? '');
  assert(hist === 'Previous runs (5)', `history: ${hist}`);
  // A different chat: the same card starts over (nothing was saved).
  await page.evaluate(() => history.pushState({}, '', '/chat/aaaaaaaa-1111-4222-8333-bbbbbbbbbbbb'));
  await card().evaluate((r) => r.shadowRoot.querySelector('button.primary').click());
  await page.locator('cx-run .box').last().locator('.status.ok, .status.err').waitFor({ timeout: 30000 });
  assert((await card().evaluate((r) => !!r.shadowRoot.querySelector('.history'))) === false, 'history survived a chat switch');
  await page.evaluate((u) => history.pushState({}, '', new URL(u).pathname), LESSON);
  // Elapsed seconds on a slow run; gone when it ends.
  await page.evaluate(() => {
    const code = [...document.querySelectorAll('pre code')].pop();
    code.textContent = 'public class Main { public static void main(String[] a) throws Exception { Thread.sleep(2600); System.out.println("done"); } }';
  });
  await page.waitForTimeout(500);
  await page.locator('cx-code-toolbar').last().getByRole('button', { name: '▶ Run' }).click();
  await page.waitForFunction(() => /Running… \d+ s/.test([...document.querySelectorAll('cx-run')].pop()?.shadowRoot?.querySelector('.status')?.textContent ?? ''), null, { timeout: 8000 });
  await page.locator('cx-run .box').last().locator('.status.ok, .status.err').waitFor({ timeout: 30000 });
  assert(!/Running/.test(await read('.status')), `status after the run: ${await read('.status')}`);
});

await check('notes: word count and reading time beside the save chip, updated after typing, pictures ignored', async () => {
  const tools = page.locator('#ccp-tools-host');
  await page.keyboard.press('Alt+Shift+Digit7');
  const ta = tools.locator('.n-ta');
  await ta.waitFor({ timeout: 4000 });
  await ta.fill('');
  await ta.fill('one two three four five\n\n![Pasted image](ccp-img:abc123)\n');
  await page.waitForTimeout(700);
  const stats = await tools.locator('.n-stats').innerText();
  assert(stats === '5 words · 1 min read', `stats: ${stats}`);
  assert(!(await tools.locator('.n-stats').getAttribute('role')), 'the count is announced');
  await ta.fill('');
  await page.waitForTimeout(500);
  assert(await tools.locator('.n-stats').isHidden(), 'stats shown for an empty note');
  await page.keyboard.press('Escape');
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
  assert((await pop.locator('#lookStatus').innerText()).startsWith('Study (day): sepia, Literata, 19px, 760px wide'), await pop.locator('#lookStatus').innerText());
  assert((await pop.locator('#lookStatus').getAttribute('role')) === 'status', 'status role');
  assert((await pop.locator('#palette').inputValue()) === 'sepia' && (await pop.locator('#font').inputValue()) === 'literata', 'controls not updated');
  assert((await pop.locator('#fontSize').inputValue()) === '19' && (await pop.locator('#width-narrow').isChecked()) === true && (await pop.locator('#lineWidthRow').isHidden()), 'size / width controls');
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

await check('panel: first open lands on Plan when topics are planned or due; with nothing planned it opens Concepts; a saved choice wins', async () => {
  const tools = page.locator('#ccp-tools-host');
  const opened = async () => {
    await page.keyboard.press('Escape');
    await page.locator('main').click({ position: { x: 5, y: 5 } });
    await page.keyboard.press('Alt+Shift+O');
    await tools.locator('.panel').waitFor({ state: 'visible', timeout: 3000 });
    return tools.locator('.tab[aria-selected="true"]').getAttribute('data-tab');
  };
  const fresh = async () => {
    await page.reload();
    await page.waitForTimeout(1500);
  };
  const plan = await sw.evaluate(async () => (await chrome.storage.local.get('ccpPlan')).ccpPlan);
  await sw.evaluate(() => chrome.storage.local.remove(['ccpToolsTab', 'ccpPlan', 'ccpLearningCompanionV1']));
  await fresh();
  assert((await opened()) === 'concepts', 'empty storage should open Concepts');
  await sw.evaluate(async (p) => chrome.storage.local.set({ ccpPlan: p }), plan);
  await sw.evaluate(() => chrome.storage.local.remove('ccpToolsTab'));
  await fresh();
  assert((await opened()) === 'plan', 'a plan with started topics should open Plan');
  await sw.evaluate(() => chrome.storage.local.set({ ccpToolsTab: 'outline' }));
  await fresh();
  assert((await opened()) === 'outline', 'a saved tab choice must win');
  await sw.evaluate(() => chrome.storage.local.remove('ccpToolsTab'));
  await page.keyboard.press('Escape');
});

// ---- Rendered column width (Full width / Line width), by layout variant -------------------------------
const WIDTH_LAYOUTS = ['nested', 'capped', 'flex', 'grid', 'min', 'gutter', 'panel'];
const LIVE_LAYOUT = 'live';
const setPrefs = (patch) =>
  sw.evaluate(async (p) => {
    const { chatPrefs = {} } = await chrome.storage.local.get('chatPrefs');
    await chrome.storage.local.set({ chatPrefs: { ...chatPrefs, ...p } });
  }, patch);
const geom = (pg) =>
  pg.evaluate(() => {
    const r = (el) => (el ? el.getBoundingClientRect() : null);
    const mainEl = document.querySelector('main');
    const main = mainEl.getBoundingClientRect();
    // <main> scrolls: with classic scrollbars (a mouse plugged in on macOS) its scrollbar takes 15px from the
    // column, with overlay scrollbars none. Count it as part of the column so both give the same numbers.
    const resp = { width: document.querySelector('.font-claude-response').getBoundingClientRect().width + (mainEl.offsetWidth - mainEl.clientWidth) };
    const aside = r(document.querySelector('aside'));
    const comp = r(document.querySelector('fieldset'));
    const pre = r(document.querySelector('pre'));
    return {
      main: main.width, resp: resp.width, aside: aside && [aside.left, aside.width], comp: [comp.left, comp.width], pre: pre.width,
      marks: document.querySelectorAll('[data-cx-wide]').length, lines: document.querySelectorAll('[data-cx-line]').length,
      bodyW: document.body.getBoundingClientRect().width,
      free: document.body.getBoundingClientRect().width - (aside ? aside.width : 0),
    };
  });
const untilWide = async (pg, ok) => {
  for (let i = 0; i < 40; i++) {
    const g = await geom(pg);
    if (ok(g)) return g;
    await pg.waitForTimeout(150);
  }
  return geom(pg);
};
const openLayout = async (layout, width = 1440) => {
  const pg = await ctx.newPage();
  await pg.setViewportSize({ width, height: 900 });
  await pg.goto(`${LESSON}?layout=${layout}`);
  return pg;
};
const baseline = await sw.evaluate(async () => (await chrome.storage.local.get('chatPrefs')).chatPrefs);

await check('width: Full width fills the free width on every layout variant at 1280, 1440 and 1920', async () => {
  await setPrefs({ enabled: true, fullWidth: true, focusMode: false });
  for (const layout of WIDTH_LAYOUTS) {
    const pg = await openLayout(layout, 1280);
    for (const w of [1280, 1440, 1920]) {
      await pg.setViewportSize({ width: w, height: 900 });
      const g = await untilWide(pg, (x) => x.marks > 0 && x.resp >= x.free - 24);
      assert(g.resp >= g.free - 24, `${layout} @${w}: column ${Math.round(g.resp)}px of ${g.free}px free`);
      assert(g.marks > 0, `${layout} @${w}: no wrapper was marked`);
      assert(Math.abs(g.comp[1] - (Math.min(720, 0.9 * w) + 22)) < 2, `${layout} @${w}: composer resized to ${g.comp[1]}`);
      if (g.aside) assert(g.aside[1] === 381 && Math.abs(g.aside[0] + 381 - g.bodyW) < 2, `${layout} @${w}: panel moved ${g.aside}`);
      const touched = await pg.evaluate(() => [...document.querySelectorAll('[data-cx-wide]')].filter((e) => e.matches('aside, fieldset, pre, #claude-java-ide-host, nav') || e.closest('fieldset, pre') || e.contains(document.querySelector('fieldset'))).length);
      assert(touched === 0, `${layout} @${w}: ${touched} protected element(s) marked`);
    }
    if (layout === 'panel') await pg.screenshot({ path: path.join(shots, 'width-panel-1920.png') });
    if (layout === 'nested') await pg.screenshot({ path: path.join(shots, 'width-nested-1920.png') });
    await pg.close();
  }
});

await check('width: no class names needed; unticking Full width or turning Look off removes every marker and restores the page', async () => {
  const pg = await openLayout('nested');
  const before = await untilWide(pg, (x) => x.marks > 0 && x.resp >= x.free - 24);
  assert(before.marks > 0, 'nothing marked');
  await setPrefs({ fullWidth: false, lineWidth: 700 });
  const off = await untilWide(pg, (x) => x.marks === 0);
  assert(off.marks === 0, `${off.marks} data-cx-wide markers left after unticking`);
  assert(Math.abs(off.main - 700) <= 2, `fixed width 700 gave ${off.main}`);
  await setPrefs({ fullWidth: true, enabled: false });
  const lookOff = await untilWide(pg, (x) => x.marks === 0 && x.lines === 0);
  assert(lookOff.marks === 0 && lookOff.lines === 0, 'markers left with Look off');
  assert(Math.abs(lookOff.main - 460) <= 2, `page did not return to its own width: ${lookOff.main}`);
  await setPrefs({ enabled: true });
  const on = await untilWide(pg, (x) => x.resp >= x.free - 24);
  assert(on.resp >= on.free - 24, 'Full width did not come back');
  await pg.close();
});

await check('width: a fixed Line width works through capping wrappers (1100, both smaller and larger caps)', async () => {
  await setPrefs({ enabled: true, fullWidth: false, lineWidth: 1100 });
  for (const layout of ['capped', 'nested', 'flex', 'grid', 'min', 'panel']) {
    const pg = await openLayout(layout, 1920);
    const want = (x) => Math.min(1100, x.free);
    const g = await untilWide(pg, (x) => x.lines > 0 && Math.abs(x.main - want(x)) <= 2);
    assert(Math.abs(g.main - want(g)) <= 2, `${layout}: line width 1100 gave ${Math.round(g.main)} of ${Math.round(g.free)} free`);
    await pg.close();
  }
});

await check('width: survives a new wrapper, a streamed-in change, a resize and a reload without the popup', async () => {
  await setPrefs({ enabled: true, fullWidth: true });
  const pg = await openLayout('capped', 1280);
  await untilWide(pg, (x) => x.marks > 0 && x.resp >= x.free - 24);
  await pg.evaluate(() => {
    const m = document.querySelector('main');
    const w = Object.assign(document.createElement('div'), { id: 'injected' });
    w.style.cssText = 'max-width: 500px; margin: 0 auto';
    m.parentElement.insertBefore(w, m);
    w.append(m);
  });
  let g = await untilWide(pg, (x) => x.resp >= x.free - 24);
  assert(g.resp >= g.free - 24, `injected wrapper kept the column at ${Math.round(g.resp)}`);
  await pg.setViewportSize({ width: 1920, height: 900 });
  g = await untilWide(pg, (x) => x.resp >= x.free - 24);
  assert(g.resp >= g.free - 24, `after resize ${Math.round(g.resp)} of ${g.free}`);
  await pg.reload();
  g = await untilWide(pg, (x) => x.resp >= x.free - 24);
  assert(g.resp >= g.free - 24, `after reload ${Math.round(g.resp)} of ${g.free}`);
  await pg.close();
});

await check('width: focus mode still works with Full width on and off', async () => {
  const pg = await openLayout('flex', 1440);
  for (const full of [true, false]) {
    await setPrefs({ fullWidth: full, focusMode: false, lineWidth: 700 });
    await untilWide(pg, (x) => (full ? x.marks > 0 && x.resp >= x.free - 24 : x.lines > 0));
    await pg.locator('main').click({ position: { x: 5, y: 5 } });
    await pg.keyboard.press('Alt+Shift+F');
    await pg.waitForFunction(() => document.documentElement.hasAttribute('data-cx-focus'), null, { timeout: 4000 });
    const g = await geom(pg);
    assert(full ? g.resp >= g.free - 24 : Math.abs(g.main - 700) <= 2, `focus mode (full ${full}): column ${Math.round(g.resp)} / main ${Math.round(g.main)}`);
    await pg.keyboard.press('Alt+Shift+F');
    await pg.waitForFunction(() => !document.documentElement.hasAttribute('data-cx-focus'), null, { timeout: 4000 });
  }
  await pg.close();
});

await check('width + palette on a claude.ai-like page: code-only answers with a prose cap go full width; an opaque root takes the page colour', async () => {
  await setPrefs({ enabled: true, fullWidth: true, focusMode: false, palette: 'graphite' });
  const pg = await openLayout(LIVE_LAYOUT, 1440);
  const read = () =>
    pg.evaluate(() => {
      const prose = document.querySelector('.prose:has(pre)');
      const root = document.querySelector('.wrap-live');
      return {
        prose: prose.getBoundingClientRect().width,
        pre: prose.querySelector('pre').getBoundingClientRect().width,
        // Less the scrollbar of <main> (classic scrollbars take 15px; overlay ones take none).
        free: document.body.getBoundingClientRect().width - (document.querySelector('main').offsetWidth - document.querySelector('main').clientWidth),
        paras: document.querySelectorAll('.font-claude-response:has(pre) p').length,
        rootBg: getComputedStyle(root).backgroundColor,
        bodyBg: getComputedStyle(document.body).backgroundColor,
        surfaces: document.querySelectorAll('[data-cx-surface]').length,
      };
    });
  let g = await read();
  for (let i = 0; i < 40 && !(g.prose >= g.free - 24 && g.surfaces > 0); i++) {
    await pg.waitForTimeout(150);
    g = await read();
  }
  assert(g.paras === 0, 'the code-only answer still has paragraphs');
  assert(g.prose >= g.free - 24, `prose ${Math.round(g.prose)}px of ${Math.round(g.free)}px free`);
  assert(g.pre >= g.free - 60, `code block ${Math.round(g.pre)}px of ${Math.round(g.free)}px free`);
  assert(g.surfaces > 0 && g.rootBg === g.bodyBg, `root ${g.rootBg} vs page ${g.bodyBg} (${g.surfaces} marked)`);
  await pg.screenshot({ path: path.join(shots, 'width-live-graphite-1440.png') });
  await setPrefs({ palette: 'claude', fullWidth: false });
  await pg.waitForFunction(() => !document.querySelector('[data-cx-surface], [data-cx-wide]'), null, { timeout: 5000 });
  await pg.close();
});

await check('width: a layout that cannot be widened is reported; a working one clears it; popup and report say so', async () => {
  await setPrefs({ enabled: true, fullWidth: true, focusMode: false });
  const id = sw.url().split('/')[2];
  const bad = await openLayout('resistant', 1440);
  await bad.waitForTimeout(1500);
  const state = () => sw.evaluate(async () => (await chrome.storage.local.get('ccpWidthState')).ccpWidthState);
  let st = await state();
  assert(st && st.ok === false && st.blockers.length, JSON.stringify(st));
  // The popup is a tab here, so ?tab=<id> names the page it acts on (the real popup uses the active tab).
  const tabOf = (layout) => sw.evaluate(async (l) => (await chrome.tabs.query({ url: 'https://claude.ai/*' })).find((t) => t.url.includes(`layout=${l}`))?.id, layout);
  const popupFor = async (tabId) => {
    const p = await ctx.newPage();
    await p.goto(`chrome-extension://${id}/popup.html${tabId ? `?tab=${tabId}` : ''}`);
    await p.waitForTimeout(700);
    return p;
  };
  const tabId = await tabOf('resistant');
  const pop = await popupFor(tabId);
  assert(/^Could not widen this page\. Run Check this page/.test(await pop.locator('#widthFail').innerText()), 'failure line not shown in the popup');
  await pop.screenshot({ path: path.join(shots, 'popup-width-failed.png'), fullPage: true });
  const rep = await sw.evaluate(async (t) => chrome.tabs.sendMessage(t, { type: 'self-check' }), tabId);
  const row = rep.report.checks.find((c) => c.name === 'Column width');
  assert(row && row.ok === false && /Could not widen this page/.test(row.detail) && /Blockers/.test(row.detail), JSON.stringify(row));
  // A working tab measures last: the shared key says ok, the resistant tab's popup must not follow it.
  const good = await openLayout('nested', 1440);
  await untilWide(good, (x) => x.marks > 0 && x.resp >= x.free - 24);
  await good.waitForTimeout(900);
  st = await state();
  assert(st && st.ok === true, JSON.stringify(st));
  await pop.waitForTimeout(500);
  assert(!(await pop.locator('#widthFail').isHidden()), 'another tab cleared the failure line of the page that still fails');
  // The resistant tab measures last: the working tab's popup, and one with no claude.ai tab, stay clean.
  await bad.setViewportSize({ width: 1500, height: 900 });
  await bad.waitForTimeout(1200);
  st = await state();
  assert(st && st.ok === false, JSON.stringify(st));
  const tab2 = await tabOf('nested');
  const pop2 = await popupFor(tab2);
  assert(await pop2.locator('#widthFail').isHidden(), 'failure line shown for a page that widened');
  const pop3 = await popupFor(null);
  assert(await pop3.locator('#widthFail').isHidden(), 'failure line shown with no claude.ai tab');
  await pop3.close();
  // Toggling Full width drops the line at once; it returns after the page measured again.
  await pop.locator('#width-medium').check();
  assert(await pop.locator('#widthFail').isHidden(), 'failure line stayed with Full width off');
  await pop.waitForTimeout(900);
  const gone = await pop.evaluate(() => (document.getElementById('width-full').click(), document.getElementById('widthFail').hidden));
  assert(gone === true, 'stale failure line right after ticking Full width');
  await pop.waitForTimeout(1500);
  assert(!(await pop.locator('#widthFail').isHidden()), 'failure line did not return after the new measurement');
  assert(await pop2.locator('#widthFail').isHidden(), 'the toggle put a failure line on the working tab');
  const rep2 = await sw.evaluate(async (t) => chrome.tabs.sendMessage(t, { type: 'self-check' }), tab2);
  const row2 = rep2.report.checks.find((c) => c.name === 'Column width');
  assert(row2 && row2.ok === true && /column \d+px of \d+px free/.test(row2.detail), JSON.stringify(row2));
  await Promise.all([pop, pop2, bad, good].map((p) => p.close()));
});

await check('popup: Look tab first with Line width as named steps, Custom keeps the saved width, Setup tab holds the checks and shortcuts, Look off and site note', async () => {
  await setPrefs({ enabled: true, fullWidth: true, lineWidth: 1000, palette: 'daylight' });
  const id = sw.url().split('/')[2];
  const pop = await ctx.newPage();
  await pop.goto(`chrome-extension://${id}/popup.html`);
  await pop.waitForTimeout(700);
  // Everyday settings are the first tab; setup and troubleshooting the second.
  assert((await pop.locator('#tab-look').getAttribute('aria-selected')) === 'true' && (await pop.locator('#panel-setup').isHidden()), 'Look tab is not first');
  assert(await pop.locator('#looks').isVisible(), 'Quick looks not visible on open');
  assert((await pop.locator('#width-full').isChecked()) && (await pop.locator('#lineWidthRow').isHidden()), 'Full not selected, or the slider shows');
  assert((await pop.locator('#lookSiteNote').innerText()) === 'Changes apply to your open claude.ai tabs.', 'site note');
  await pop.screenshot({ path: path.join(shots, 'popup-width-full.png'), fullPage: true });
  await pop.locator('#width-wide').check();
  await pop.waitForTimeout(400);
  let p1 = await sw.evaluate(async () => (await chrome.storage.local.get('chatPrefs')).chatPrefs);
  assert(p1.lineWidth === 1100 && p1.fullWidth === false, JSON.stringify(p1));
  // Custom shows the slider at the saved width; arrows move it and the radio stays on Custom.
  await pop.locator('#width-custom').check();
  assert(!(await pop.locator('#lineWidthRow').isHidden()) && (await pop.locator('#lineWidthOut').innerText()) === '1100px', 'Custom did not show the slider at the saved width');
  assert((await pop.locator('#lineWidth').getAttribute('aria-valuetext')) === '1100 pixels', 'valuetext px');
  await pop.locator('#lineWidth').focus();
  await pop.keyboard.press('ArrowRight');
  await pop.waitForTimeout(500);
  p1 = await sw.evaluate(async () => (await chrome.storage.local.get('chatPrefs')).chatPrefs);
  assert(p1.lineWidth === 1120 && p1.fullWidth === false && (await pop.locator('#width-custom').isChecked()), JSON.stringify(p1));
  // Arrow keys move between the steps like any radio group.
  await pop.locator('#width-narrow').check();
  await pop.keyboard.press('ArrowRight');
  assert(await pop.locator('#width-medium').isChecked(), 'arrow key did not move to the next step');
  // Setup tab: page check, Java runner, shortcut list; arrow keys switch tabs.
  await pop.locator('#tab-look').focus();
  await pop.keyboard.press('ArrowRight');
  assert((await pop.locator('#tab-setup').getAttribute('aria-selected')) === 'true' && (await pop.locator('#panel-look').isHidden()), 'arrow did not open Setup');
  assert((await pop.locator('#runnerStatus').isVisible()) && (await pop.locator('#pageStatus').isVisible()) && (await pop.locator('.keys li').count()) >= 6, 'Setup tab content');
  await pop.screenshot({ path: path.join(shots, 'popup-setup.png'), fullPage: true });
  await pop.locator('#tab-look').click();
  assert((await pop.locator('#fontSize').getAttribute('aria-valuetext')) === `${p1.fontSize} pixels`, 'fontSize valuetext');
  await pop.locator('#enabled').uncheck();
  assert((await pop.locator('#lookOff').innerText()) === 'Look is off. The page is unchanged.', 'look off line');
  await pop.locator('#enabled').check();
  assert(await pop.locator('#lookOff').isHidden(), 'look off line stays');
  await pop.close();
});

await check('popup: Quick look lists what changed incl. width, Undo restores; Reset offers Undo', async () => {
  await setPrefs({ enabled: true, palette: 'graphite', font: 'sans', fontSize: 18, fullWidth: false, lineWidth: 1000 });
  const id = sw.url().split('/')[2];
  const pop = await ctx.newPage();
  await pop.goto(`chrome-extension://${id}/popup.html`);
  await pop.waitForTimeout(700);
  await pop.getByRole('button', { name: 'Work' }).click();
  assert(/^Work: daylight, Inter, 16px, full width/.test(await pop.locator('#lookStatus').innerText()), await pop.locator('#lookStatus').innerText());
  await pop.locator('#lookUndo').click();
  await pop.waitForTimeout(500);
  let p = await sw.evaluate(async () => (await chrome.storage.local.get('chatPrefs')).chatPrefs);
  assert(p.palette === 'graphite' && p.fontSize === 18 && p.fullWidth === false && p.lineWidth === 1000, JSON.stringify(p));
  await pop.locator('#reset').click();
  assert(/^Look reset to defaults\./.test(await pop.locator('#lookStatus').innerText()), 'reset line');
  await pop.waitForTimeout(500);
  p = await sw.evaluate(async () => (await chrome.storage.local.get('chatPrefs')).chatPrefs);
  assert(p.palette === 'claude' && p.fullWidth === true, JSON.stringify(p));
  await pop.locator('#lookUndo').click();
  await pop.waitForTimeout(500);
  p = await sw.evaluate(async () => (await chrome.storage.local.get('chatPrefs')).chatPrefs);
  assert(p.palette === 'graphite' && p.fontSize === 18 && p.lineWidth === 1000, `undo after reset: ${JSON.stringify(p)}`);
  await pop.close();
  await sw.evaluate(async (b) => chrome.storage.local.set({ chatPrefs: b }), baseline);
});

await check('notes: paste HTML and a screenshot, autosave survives a reload, .docx downloads, delete has Undo', async () => {
  await sw.evaluate(async () => chrome.storage.local.remove(['ccpNotes', 'ccpToolsTab', ...Object.keys(await chrome.storage.local.get(null)).filter((k) => k.startsWith('ccpNote'))]));
  await page.goto(LESSON);
  await page.waitForTimeout(1500);
  await page.keyboard.press('Alt+Shift+O');
  const tools = page.locator('#ccp-tools-host');
  await tools.getByRole('tab', { name: 'Notes' }).click();
  const title = tools.getByRole('textbox', { name: 'Note title' });
  const text = tools.getByRole('textbox', { name: 'Note text' });
  await text.waitFor({ timeout: 4000 });
  // AC-5: at 1280x720 the Notes tab is fully visible and the panel ends above the reply box.
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.waitForTimeout(300);
  const geo = await page.evaluate(() => {
    const root = document.getElementById('ccp-tools-host').shadowRoot;
    const tab = root.querySelector('#ccp-tab-notes').getBoundingClientRect();
    const strip = root.querySelector('#ccp-tab-notes').parentElement.getBoundingClientRect();
    const panel = root.querySelector('.panel').getBoundingClientRect();
    const box = document.querySelector('div.ProseMirror[contenteditable="true"]').closest('fieldset').getBoundingClientRect();
    return { tabIn: tab.left >= strip.left - 0.5 && tab.right <= strip.right + 0.5, panelBottom: panel.bottom, boxTop: box.top };
  });
  assert(geo.tabIn, 'Notes tab label clipped at 1280x720');
  assert(geo.panelBottom <= geo.boxTop, `panel covers the reply box: ${JSON.stringify(geo)}`);
  await page.setViewportSize({ width: 1400, height: 900 });
  assert((await title.inputValue()) === 'Sum of N numbers', `title: ${await title.inputValue()}`);
  assert((await text.getAttribute('placeholder')).startsWith('Paste text or a screenshot'), 'placeholder');
  await page.waitForTimeout(900);
  assert(!(await sw.evaluate(async () => (await chrome.storage.local.get('ccpNotes')).ccpNotes)), 'a note was created on visit');
  // HTML from a Claude reply becomes Markdown; nothing from the clipboard HTML is put into the page.
  await text.click();
  await text.evaluate((ta) => {
    const dt = new DataTransfer();
    dt.setData('text/html', '<h2>Heap</h2><p>A <strong>min-heap</strong> keeps the smallest first.</p><ul><li>push</li><li>pop</li></ul><pre><code class="language-java">int x = 1;</code></pre>');
    dt.setData('text/plain', 'Heap A min-heap keeps the smallest first. push pop int x = 1;');
    ta.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true, composed: true }));
  });
  const md = await text.inputValue();
  assert(/## Heap/.test(md) && /\*\*min-heap\*\*/.test(md) && /^- push/m.test(md) && /```java\nint x = 1;\n```/.test(md), md);
  // A picture: a 2400x1200 PNG is stored at most 1600 px wide.
  await text.evaluate(async (ta) => {
    const c = document.createElement('canvas');
    c.width = 2400;
    c.height = 1200;
    const g = c.getContext('2d');
    g.fillStyle = '#336699';
    g.fillRect(0, 0, 2400, 1200);
    g.fillStyle = '#fff';
    g.fillRect(100, 100, 800, 300);
    const blob = await new Promise((ok) => {
      c.toBlob(ok, 'image/png');
    });
    const dt = new DataTransfer();
    dt.items.add(new File([blob], 'image.png', { type: 'image/png' }));
    ta.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true, composed: true }));
  });
  await page.waitForFunction(() => document.querySelector('#ccp-tools-host')?.shadowRoot?.querySelector('textarea.n-ta')?.value.includes('ccp-img:'), null, { timeout: 8000 });
  await tools.locator('.n-thumb-img').waitFor({ timeout: 4000 });
  await page.waitForFunction(() => document.querySelector('#ccp-tools-host')?.shadowRoot?.querySelector('.n-thumb-img')?.naturalWidth > 0, null, { timeout: 4000 });
  await page.waitForTimeout(900);
  const stored = await sw.evaluate(async () => {
    const all = await chrome.storage.local.get(null);
    const key = Object.keys(all).find((k) => k.startsWith('ccpNoteImg:'));
    return { key, url: key ? all[key].slice(0, 30) : '', notes: all.ccpNotes };
  });
  assert(stored.key && stored.url.startsWith('data:image/'), `no image key: ${JSON.stringify(stored).slice(0, 200)}`);
  const ids = Object.keys(stored.notes ?? {});
  assert(ids.length === 1 && !('md' in stored.notes[ids[0]]), `the notes list should hold no text: ${JSON.stringify(stored.notes).slice(0, 200)}`);
  const body = await sw.evaluate(async (k) => (await chrome.storage.local.get(k))[k], `ccpNote:${ids[0]}`);
  assert(/## Heap/.test(body?.md ?? ''), `note text key: ${JSON.stringify(body).slice(0, 120)}`);
  const w = await sw.evaluate(async (k) => {
    const url = (await chrome.storage.local.get(k))[k];
    const bmp = await createImageBitmap(await (await fetch(url)).blob());
    return bmp.width;
  }, stored.key);
  assert(w <= 1600 && w > 1000, `stored width ${w}`);
  const st = await tools.locator('.n-status').innerText();
  assert(/Saved on this device/.test(st), `status after save: ${JSON.stringify(st)}`);
  assert((await tools.locator('.n-foot .btn.primary').allInnerTexts()).join('|') === 'Download all notes .docx', 'one primary action in the Notes footer');
  // AC-8: the tools panel in the dark theme, Notes open with its status chip.
  const toolsLow = await lowContrast(page, 'ccp-tools-host', '.panel', ['--muted', '--ok', '--error', '--warn', '--accent-text', '--text'], true);
  assert(!toolsLow.length, `tools contrast: ${toolsLow.join('; ')}`);
  // AC-7: a failed save shows Failed with Retry and stays failed; Retry after storage is back shows Saved.
  const cdp = await ctx.newCDPSession(page);
  const worlds = [];
  cdp.on('Runtime.executionContextCreated', (e) => worlds.push(e.context));
  await cdp.send('Runtime.enable');
  await page.waitForTimeout(300);
  const extWorlds = worlds.filter((w) => /^chrome-extension:/.test(w.origin)).map((w) => w.id);
  assert(extWorlds.length, 'no extension world found');
  const evalIn = (expression) => Promise.all(extWorlds.map((contextId) => cdp.send('Runtime.evaluate', { contextId, expression }).catch(() => null)));
  await evalIn("globalThis.__realSet = chrome.storage.local.set; chrome.storage.local.set = () => Promise.reject(new Error('storage down'))");
  try {
    await text.evaluate((ta) => ta.setSelectionRange(ta.value.length, ta.value.length));
    await text.focus();
    await page.keyboard.type(' x');
    await tools.locator('.n-status', { hasText: 'Failed' }).waitFor({ timeout: 5000 });
    await page.waitForTimeout(1500);
    assert((await tools.locator('.n-status').innerText()) === 'Failed', 'Failed did not persist');
    assert(await tools.locator('.n-fail', { hasText: 'Not saved' }).getByRole('button', { name: 'Retry' }).isVisible(), 'Retry not shown');
  } finally {
    await evalIn('if (globalThis.__realSet) chrome.storage.local.set = globalThis.__realSet');
  }
  await tools.locator('.n-fail', { hasText: 'Not saved' }).getByRole('button', { name: 'Retry' }).click();
  await tools.locator('.n-status', { hasText: 'Saved on this device' }).waitFor({ timeout: 5000 });
  assert(await tools.locator('.n-fail', { hasText: 'Not saved' }).isHidden(), 'failure bar stayed after a successful Retry');
  await cdp.detach();
  // Type, then reload at once: the pagehide flush keeps the last words.
  await text.evaluate((ta) => {
    ta.focus();
    ta.setSelectionRange(ta.value.length, ta.value.length);
  });
  await page.keyboard.type('\n\nlast words');
  await page.reload();
  await page.waitForTimeout(1800);
  await page.keyboard.press('Alt+Shift+O');
  await tools.getByRole('tab', { name: 'Notes' }).click();
  await text.waitFor({ timeout: 4000 });
  const after = await text.inputValue();
  assert(/last words/.test(after) && /## Heap/.test(after) && /ccp-img:/.test(after), `after reload: ${after.slice(-120)}`);
  await page.waitForFunction(() => document.querySelector('#ccp-tools-host')?.shadowRoot?.querySelector('.n-thumb-img')?.naturalWidth > 0, null, { timeout: 4000 });
  // Read view: the same Markdown drawn as headings, lists, code and the picture.
  await tools.getByRole('button', { name: 'Read', exact: true }).click();
  assert(await tools.locator('.n-md h4', { hasText: 'Heap' }).count(), 'read view heading');
  assert((await tools.locator('.n-md ul li').count()) === 2 && (await tools.locator('.n-md pre.code').count()) === 1, 'read view list or code');
  await tools.getByRole('button', { name: 'Write', exact: true }).click();
  // Keyboard: the picker opens with Enter and Escape closes it without closing the panel.
  await tools.getByRole('button', { name: /^Notes \(1\)/ }).focus();
  await page.keyboard.press('Enter');
  assert(await tools.getByRole('searchbox', { name: 'Search notes' }).isVisible(), 'picker did not open');
  assert((await tools.locator('.n-item').count()) === 1, 'picker rows');
  await page.keyboard.press('Escape');
  assert(!(await tools.getByRole('searchbox', { name: 'Search notes' }).isVisible()) && (await tools.getByRole('textbox', { name: 'Note text' }).isVisible()), 'Escape closed more than the picker');
  // Downloads: this note, all notes (Notes footer and Export tab).
  const unzip = async (dl) => Object.fromEntries(readZip(new Uint8Array(fs.readFileSync(await dl.path()))).map((f) => [f.name, new TextDecoder().decode(f.data.subarray(0, 400000))]));
  const [one] = await Promise.all([page.waitForEvent('download'), tools.getByRole('button', { name: 'Download this note .docx' }).click()]);
  assert(/\.docx$/.test(one.suggestedFilename()), one.suggestedFilename());
  const parts = await unzip(one);
  assert(/w:val="Heading1"/.test(parts['word/document.xml']) && /<w:drawing>/.test(parts['word/document.xml']) && /last words/.test(parts['word/document.xml']), `document.xml: ${parts['word/document.xml'].slice(-600)}`);
  assert(Object.keys(parts).some((n) => /^word\/media\/image1\.(png|jpeg)$/.test(n)), Object.keys(parts).join());
  const [all] = await Promise.all([page.waitForEvent('download'), tools.getByRole('button', { name: 'Download all notes .docx' }).click()]);
  assert((await all.suggestedFilename()) === 'learning-notes.docx' && /w:val="Title"/.test((await unzip(all))['word/document.xml']), 'all notes file');
  await tools.getByRole('tab', { name: 'Export' }).click();
  const [viaExport] = await Promise.all([page.waitForEvent('download'), tools.getByRole('button', { name: 'All notes .docx' }).click()]);
  assert(viaExport.suggestedFilename() === 'learning-notes.docx', 'export tab row');
  // Delete asks in the panel (no browser dialog), Undo brings the note and its picture back.
  await tools.getByRole('tab', { name: 'Notes' }).click();
  await text.waitFor();
  page.once('dialog', () => assert(false, 'a browser dialog opened'));
  await tools.getByRole('button', { name: 'Delete', exact: true }).click();
  await tools.getByText('Delete this note and its pictures?').waitFor();
  await tools.getByRole('button', { name: 'Delete', exact: true }).click();
  await page.waitForTimeout(500);
  assert(!(await sw.evaluate(async () => Object.keys(await chrome.storage.local.get(null)).some((k) => k.startsWith('ccpNoteImg:')))), 'image left after delete');
  assert(!Object.keys((await sw.evaluate(async () => (await chrome.storage.local.get('ccpNotes')).ccpNotes)) ?? {}).length, 'note left after delete');
  assert(!(await sw.evaluate(async () => Object.keys(await chrome.storage.local.get(null)).some((k) => k.startsWith('ccpNote:')))), 'note text left after delete');
  await tools.getByRole('button', { name: 'Undo' }).click();
  await page.waitForTimeout(600);
  assert(/last words/.test(await text.inputValue()), 'undo did not bring the text back');
  assert(await sw.evaluate(async () => Object.keys(await chrome.storage.local.get(null)).some((k) => k.startsWith('ccpNoteImg:'))), 'undo did not bring the picture back');
  await page.keyboard.press('Escape');
});

await check('no page errors', async () => assert(!errors.length, errors.join('\n')));
await ctx.close();
fs.rmSync(profile, { recursive: true, force: true });
console.log(failures ? `\n${failures} failed` : '\nall passed');
process.exit(failures ? 1 : 0);
