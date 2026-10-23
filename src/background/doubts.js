// Background side of the doubts chat: one side chat per lesson, opened beside the lesson window,
// remembered across restarts, with one-click switching both ways.
//
// ccpDoubtLinks: { [lessonConv]: { title, doubtConv, lessonTabId, doubtTabId, doubtWindowId, count, updatedAt } }
import { doubtMessage } from '../prep/doubt-message.js';

const KEY = 'ccpDoubtLinks';
const SIDE_SHARE = 0.4; // doubts window: right 40% of the lesson window's area
const MIN_SIDE = 420;

async function links() {
  try {
    return (await chrome.storage.local.get(KEY))[KEY] ?? {};
  } catch {
    return {};
  }
}
const save = (all) => chrome.storage.local.set({ [KEY]: all }).catch(() => {});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function liveTab(id) {
  if (id == null) return null;
  try {
    const t = await chrome.tabs.get(id);
    return /^https:\/\/claude\.ai\//.test(t.url ?? t.pendingUrl ?? '') ? t : null;
  } catch {
    return null;
  }
}

async function focusTab(tab) {
  await chrome.windows.update(tab.windowId, { focused: true }).catch(() => {});
  await chrome.tabs.update(tab.id, { active: true }).catch(() => {});
}

/** Open the doubts window to the right of the lesson window, shrinking the lesson to the left part. */
async function openSide(lessonWindowId, url) {
  let b = null;
  try {
    b = await chrome.windows.get(lessonWindowId);
  } catch {}
  if (!b || b.state === 'minimized') return chrome.windows.create({ url, type: 'popup', width: 520, height: 900, focused: true });
  if (b.state === 'maximized' || b.state === 'fullscreen') {
    await chrome.windows.update(lessonWindowId, { state: 'normal' }).catch(() => {});
  }
  const side = Math.max(MIN_SIDE, Math.round(b.width * SIDE_SHARE));
  const main = Math.max(480, b.width - side);
  await chrome.windows.update(lessonWindowId, { left: b.left, top: b.top, width: main, height: b.height }).catch(() => {});
  return chrome.windows.create({ url, type: 'popup', left: b.left + main, top: b.top, width: side, height: b.height, focused: true });
}

async function waitForPage(tabId) {
  for (let i = 0; i < 60; i += 1) {
    try {
      const r = await chrome.tabs.sendMessage(tabId, { type: 'ping' });
      if (r?.ok) return true;
    } catch {}
    await sleep(500);
  }
  return false;
}

async function ask(msg, sender) {
  const lesson = msg.primary?.conv;
  if (!lesson) return { ok: false, error: 'Send your first message in this chat, then ask doubts about it.' };
  const all = await links();
  const link = (all[lesson] ??= { count: 0 });
  link.title = msg.primary.title;
  link.lessonTabId = sender.tab?.id ?? link.lessonTabId;
  const first = !link.doubtConv;
  let tab = await liveTab(link.doubtTabId);
  if (!tab) {
    const url = link.doubtConv ? `https://claude.ai/chat/${encodeURIComponent(link.doubtConv)}` : 'https://claude.ai/new';
    const win = await openSide(sender.tab.windowId, url);
    tab = win.tabs?.[0];
    link.doubtWindowId = win.id;
  }
  link.doubtTabId = tab.id;
  link.updatedAt = Date.now();
  all[lesson] = link;
  await save(all);
  if (!(await waitForPage(tab.id))) return { ok: false, error: 'The doubts chat did not load. Is the extension allowed on claude.ai?' };
  await focusTab(tab);
  let res;
  try {
    res = await chrome.tabs.sendMessage(tab.id, { type: 'doubt:deliver', text: doubtMessage({ quote: msg.quote, question: msg.question, lessonTitle: link.title, first }) });
  } catch (e) {
    res = { ok: false, error: e.message };
  }
  if (res?.ok) {
    const fresh = await links();
    if (fresh[lesson]) {
      fresh[lesson].count = (fresh[lesson].count ?? 0) + 1;
      await save(fresh);
    }
  }
  return res ?? { ok: false, error: 'No answer from the doubts chat.' };
}

async function whoami(msg, sender) {
  const all = await links();
  const tabId = sender.tab?.id;
  for (const [lesson, link] of Object.entries(all)) {
    if (link.doubtTabId === tabId || (msg.conv && link.doubtConv === msg.conv)) {
      if (link.doubtTabId !== tabId) {
        link.doubtTabId = tabId;
        await save(all);
      }
      return { role: 'doubts', primary: { conv: lesson, title: link.title }, needsConv: !link.doubtConv };
    }
  }
  if (msg.conv && all[msg.conv]) {
    if (all[msg.conv].lessonTabId !== tabId) {
      all[msg.conv].lessonTabId = tabId;
      await save(all);
    }
    return { role: 'primary', count: all[msg.conv].count ?? 0 };
  }
  return { role: null };
}

async function setConv(msg, sender) {
  const all = await links();
  const entry = Object.values(all).find((l) => l.doubtTabId === sender.tab?.id);
  if (entry && msg.conv && entry.doubtConv !== msg.conv) {
    entry.doubtConv = msg.conv;
    await save(all);
  }
  return { ok: !!entry };
}

async function switchTo(msg, sender) {
  const all = await links();
  if (msg.to === 'doubts') {
    const link = all[msg.conv];
    if (!link) return { ok: false };
    const tab = await liveTab(link.doubtTabId);
    if (tab) return focusTab(tab).then(() => ({ ok: true }));
    if (!link.doubtConv) return { ok: false };
    const win = await openSide(sender.tab.windowId, `https://claude.ai/chat/${encodeURIComponent(link.doubtConv)}`);
    link.doubtTabId = win.tabs?.[0]?.id;
    link.doubtWindowId = win.id;
    await save(all);
    return { ok: true };
  }
  const entry = Object.entries(all).find(([, l]) => l.doubtTabId === sender.tab?.id);
  if (!entry) return { ok: false };
  const [lesson, link] = entry;
  const tab = await liveTab(link.lessonTabId);
  if (tab) return focusTab(tab).then(() => ({ ok: true }));
  const t = await chrome.tabs.create({ url: `https://claude.ai/chat/${encodeURIComponent(lesson)}` });
  link.lessonTabId = t.id;
  await save(all);
  return { ok: true };
}

const HANDLERS = { 'doubt:ask': ask, 'doubt:whoami': whoami, 'doubt:conv': setConv, 'doubt:switch': switchTo };

export function startDoubts() {
  chrome.runtime.onMessage.addListener((msg, sender, reply) => {
    const fn = HANDLERS[msg?.type];
    if (!fn) return false;
    fn(msg, sender).then(reply, (e) => reply({ ok: false, error: e?.message ?? String(e) }));
    return true;
  });
  chrome.commands?.onCommand.addListener(async (cmd) => {
    if (cmd !== 'switch-doubts') return;
    const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    if (tab?.id != null) chrome.tabs.sendMessage(tab.id, { type: 'doubt:switch-key' }).catch(() => {});
  });
}
