// Background side of the doubts chat: one doubts chat per lesson, in its own full-size window (the lesson
// window is never resized or minimised), remembered across restarts, with one-click switching both ways.
//
// ccpDoubtLinks: { [lessonConv]: { title, doubtConv, lessonTabId, doubtTabId, doubtWindowId, awaitingTab, count, updatedAt } }
//
// Safety rule (same as the code-helper chat): a doubt is only typed into a tab that shows this lesson's doubts
// chat, or a fresh /new page before that chat has an address. A doubts window you have since used for another
// chat is never written to; a new doubts window opens instead. The doubts chat's address is recorded only from the
// tab that was just handed the first doubt (awaitingTab), never re-bound once known, and never another
// lesson's or doubts chat's address (src/prep/helper-rules.js).
import { doubtMessage } from '../prep/doubt-message.js';
import { openState, showState } from '../prep/doubt-window.js';
import { acceptsDelivery, mayAdopt } from '../prep/helper-rules.js';
import { conversationPath, routeOf } from '../tools/route.js';
import { linkStore, liveTab, waitForPage, listen, pathOf, openingSide } from './common.js';

const KEY = 'ccpDoubtLinks';

const { load: links, update } = linkStore(KEY);

/** Is the tab still showing this lesson's doubts chat? Before its address is known, only a /new page. */
const onDoubtChat = (tab, link, lesson) => acceptsDelivery(routeOf(pathOf(tab)), { helperConv: link.doubtConv }, lesson);

/** A window's state, or undefined when the window is gone. */
const windowState = async (id) => (id == null ? undefined : (await chrome.windows.get(id).catch(() => null))?.state);

/** Bring a chat's window to the front, full size like the other chat's: never minimised or part-width. */
async function show(tab, otherWindowId) {
  const state = showState(await windowState(tab.windowId), await windowState(otherWindowId));
  if (state) {
    // A resize makes claude.ai jump to the last message: the page holds its reading position first.
    await chrome.tabs.sendMessage(tab.id, { type: 'doubt:hold' }).catch(() => {});
    await chrome.windows.update(tab.windowId, { state }).catch(() => {});
  }
  await chrome.windows.update(tab.windowId, { focused: true }).catch(() => {});
  await chrome.tabs.update(tab.id, { active: true }).catch(() => {});
}

/** Open a chat full size in its own window. The window it was opened from is left exactly as it is. */
async function openWindow(fromWindowId, url) {
  const state = openState(await windowState(fromWindowId));
  // A browser may refuse or ignore a state on create: the window is sized right after instead.
  const win = await chrome.windows.create({ url, focused: true, state }).catch(() => chrome.windows.create({ url, focused: true }));
  if (win.state !== state) await chrome.windows.update(win.id, { state }).catch(() => {});
  return win;
}


async function ask(msg, sender) {
  const lesson = msg.primary?.conv;
  if (!lesson) return { ok: false, error: 'Send your first message in this chat, then ask doubts about it.' };
  const link = await update((all) => {
    const l = (all[lesson] ??= { count: 0 });
    l.title = msg.primary.title;
    l.lessonTabId = sender.tab?.id ?? l.lessonTabId;
    return { ...l };
  });
  let tab = await liveTab(link.doubtTabId);
  // The page's address report can be lost: ask the tab that got the first doubt which chat it created, or every doubt opened a new window.
  const conv = tab && !link.doubtConv && link.awaitingTab === tab.id ? (await chrome.tabs.sendMessage(tab.id, { type: 'doubt:created' }).catch(() => null))?.conv : null;
  if (conv && (await setConv({ conv }, { tab })).ok) link.doubtConv = conv;
  const first = !link.doubtConv;
  // A doubts window you have since used for another chat is left alone: a fresh one opens instead.
  if (tab && !onDoubtChat(tab, link, lesson)) tab = null;
  let windowId = link.doubtWindowId;
  const remember = (t) =>
    update((all) => {
      const l = (all[lesson] ??= { count: 0 });
      l.doubtTabId = t.id;
      l.doubtWindowId = windowId;
      l.updatedAt = Date.now();
      if (!l.doubtConv) l.awaitingTab = t.id;
    });
  if (tab) await remember(tab);
  else {
    const url = link.doubtConv ? `https://claude.ai${conversationPath(link.doubtConv)}` : 'https://claude.ai/new';
    tab = await openingSide(
      (async () => {
        const win = await openWindow(sender.tab.windowId, url);
        windowId = win.id;
        const t = win.tabs?.[0];
        if (t) await remember(t);
        return t;
      })(),
    );
    if (!tab) return { ok: false, error: 'Could not open the doubts window.' };
  }
  if (!(await waitForPage(tab.id))) return { ok: false, error: 'The doubts chat did not load. Is the extension allowed on claude.ai?' };
  await show(tab, sender.tab.windowId);
  let res;
  try {
    const text = doubtMessage({ quote: msg.quote, question: msg.question, lessonTitle: link.title, first });
    res = await chrome.tabs.sendMessage(tab.id, { type: 'doubt:deliver', text, doubtConv: link.doubtConv ?? null, lesson });
  } catch (e) {
    res = { ok: false, error: e.message };
  }
  if (res?.ok) await update((all) => void (all[lesson] && (all[lesson].count = (all[lesson].count ?? 0) + 1)));
  return res ?? { ok: false, error: 'No answer from the doubts chat.' };
}

function whoami(msg, sender) {
  const tabId = sender.tab?.id;
  return update((all) => {
    // By address once the doubts chat has one; by tab only while it has none (on /new, or just handed its
    // first doubt). A doubts window that moved on to some other chat is no longer the doubts chat.
    const byConv = msg.conv ? Object.entries(all).find(([key, l]) => key !== msg.conv && l.doubtConv === msg.conv) : null;
    const entry = byConv ?? Object.entries(all).find(([, l]) => !l.doubtConv && tabId != null && l.doubtTabId === tabId && (!msg.conv || l.awaitingTab === tabId));
    if (entry) {
      const [lesson, link] = entry;
      link.doubtTabId = tabId;
      return { role: 'doubts', primary: { conv: lesson, title: link.title }, needsConv: !link.doubtConv };
    }
    if (msg.conv && all[msg.conv]) {
      all[msg.conv].lessonTabId = tabId;
      return { role: 'primary', count: all[msg.conv].count ?? 0 };
    }
    return { role: null };
  });
}

function setConv(msg, sender) {
  const tabId = sender.tab?.id;
  return update((all) => {
    const entry = Object.values(all).find((l) => tabId != null && l.awaitingTab === tabId);
    if (!entry) return { ok: false };
    const taken = Object.entries(all).flatMap(([key, l]) => [key, l.doubtConv].filter(Boolean));
    if (!mayAdopt(msg, { helperConv: entry.doubtConv, awaitingTab: entry.awaitingTab }, { tabId, taken })) return { ok: entry.doubtConv === msg.conv };
    entry.doubtConv = msg.conv;
    delete entry.awaitingTab;
    return { ok: true };
  });
}

async function switchTo(msg, sender) {
  if (msg.to === 'doubts') {
    const link = (await links())[msg.conv];
    if (!link) return { ok: false };
    const tab = await liveTab(link.doubtTabId);
    if (tab && onDoubtChat(tab, link, msg.conv)) return show(tab, sender.tab?.windowId).then(() => ({ ok: true }));
    if (!link.doubtConv) return { ok: false };
    const win = await openWindow(sender.tab.windowId, `https://claude.ai${conversationPath(link.doubtConv)}`);
    await update((all) => {
      if (!all[msg.conv]) return;
      all[msg.conv].doubtTabId = win.tabs?.[0]?.id;
      all[msg.conv].doubtWindowId = win.id;
    });
    return { ok: true };
  }
  const entry = Object.entries(await links()).find(([, l]) => l.doubtTabId === sender.tab?.id);
  if (!entry) return { ok: false };
  const [lesson, link] = entry;
  const tab = await liveTab(link.lessonTabId);
  if (tab) return show(tab, sender.tab?.windowId).then(() => ({ ok: true }));
  // The lesson was closed: it comes back in its own window too, not as a tab of the doubts window.
  const win = await openWindow(sender.tab?.windowId, `https://claude.ai${conversationPath(lesson)}`);
  await update((all) => void (all[lesson] && (all[lesson].lessonTabId = win.tabs?.[0]?.id)));
  return { ok: true };
}

const HANDLERS = { 'doubt:ask': ask, 'doubt:whoami': whoami, 'doubt:conv': setConv, 'doubt:switch': switchTo };

export function startDoubts() {
  listen(HANDLERS);
  chrome.commands?.onCommand.addListener(async (cmd) => {
    if (cmd !== 'switch-doubts') return;
    const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    if (tab?.id != null) chrome.tabs.sendMessage(tab.id, { type: 'doubt:switch-key' }).catch(() => {});
  });
}
