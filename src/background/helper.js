// Background side of inline code questions: one "code helper" claude.ai chat per lesson, in a background tab
// next to the lesson, so the lesson chat never sees the question. (It used to be a minimised window, which
// Firefox could lay out at 0x0 and had to pop open; such a tab is moved next to the lesson.) This script only
// opens / reuses that chat and hands the question over; the helper tab streams Claude's reply into
// chrome.storage (replyKey(id)) where the workspace that asked is listening, so the background being stopped
// mid-answer loses nothing. The asking page keeps it awake while the handover runs (side:keepalive).
//
// ccpHelperLinks: { [lessonConv]: { helperConv, tabId, awaitingTab } }
// Safety rule: a question is only ever delivered to a tab that is showing that lesson's helper chat
// (or, before it has an address, a fresh /new page). A window you reused for another chat is never
// written to. The address is recorded only from the tab that was just handed the first question
// (helper:conv), never from a tab id alone, and never the lesson chat's own (src/prep/helper-rules.js).
import { conversationKey, conversationPath, routeOf } from '../tools/route.js';
import { helperMessage } from '../prep/helper-message.js';
import { acceptsDelivery, mayAdopt } from '../prep/helper-rules.js';
import { plainError } from '../prep/side-transport.js';
import { linkStore, liveTab, waitForPage, reloadAndWait, serialQueue, forgetTabs, sendToPage, listen, pathOf, openingSide, sidesSettled } from './common.js';

// Every change to the links goes through one queue (linkStore.update) that re-reads the map.
const { load, update } = linkStore('ccpHelperLinks');

/** Delete a lesson link's field if it still holds `value` (another step may have changed it meanwhile). */
const clearIf = (lesson, field, value) => update((all) => void (all[lesson]?.[field] === value && delete all[lesson][field]));


/** Is the tab still showing this lesson's helper chat? Before its address is known, only a /new page. */
function onHelperChat(tab, link, lesson) {
  return acceptsDelivery(routeOf(pathOf(tab)), link, lesson);
}

/**
 * The helper chat in a background tab right after the lesson tab; it never takes the lesson's place on screen.
 * Created blank, then sent to claude.ai: `remember` stores its id before its page can ask who it is.
 */
async function openBeside(url, lessonTab, remember) {
  const tab = await chrome.tabs.create({ url: 'about:blank', active: false, windowId: lessonTab?.windowId, index: lessonTab ? lessonTab.index + 1 : undefined });
  await remember(tab);
  keepLoaded(tab.id);
  try {
    return (await chrome.tabs.update(tab.id, { url })) ?? tab;
  } catch (e) {
    await chrome.tabs.remove(tab.id).catch(() => {}); // no blank tab left behind ("could not open" is reported)
    throw e;
  }
}

/** Ask the browser not to unload the helper tab to save memory (best effort: not every version supports it). */
const keepLoaded = (tabId) => chrome.tabs.update(tabId, /** @type {any} */ ({ autoDiscardable: false })).catch(() => {});

/**
 * A helper tab alone in a window of its own (older versions kept it in a minimised window, which Firefox could pop
 * open) moves next to the lesson, and that window closes. A helper tab you put among other tabs stays there. The
 * lesson tab stays the one on screen.
 */
async function bringBeside(tab, lessonTab) {
  if (!lessonTab || tab.windowId === lessonTab.windowId) return tab;
  const win = await chrome.windows.get(tab.windowId, { populate: true }).catch(() => null);
  if (win?.tabs?.length !== 1) return tab;
  const moved = await chrome.tabs.move(tab.id, { windowId: lessonTab.windowId, index: lessonTab.index + 1 }).catch(() => null);
  const t = Array.isArray(moved) ? moved[0] : moved;
  if (!t) return tab;
  if (lessonTab.active) await chrome.tabs.update(lessonTab.id, { active: true }).catch(() => {});
  keepLoaded(t.id);
  return { ...tab, ...t };
}

// One question at a time per helper chat: a second one waits for the first to be handed over.
const serial = serialQueue();

/** msg: { id, lesson, title, language, parts } — parts as for helperMessage (code or output + question). */
async function ask(msg, sender) {
  const { lesson } = msg;
  if (!lesson) return { ok: false, error: 'Send your first message in the lesson chat, then ask about your code.' };
  const lessonTab = sender?.tab;
  return serial(lesson, async () => {
    const link = { ...((await load())[lesson] ?? {}) };
    // An older version could record the lesson chat itself as its helper chat: forget that address.
    if (link.helperConv && link.helperConv === lesson) {
      delete link.helperConv;
      await clearIf(lesson, 'helperConv', lesson);
    }
    let tab = await liveTab(link.tabId);
    // Without this, a lost address meant a new helper tab for every question.
    if (tab && !link.helperConv && link.awaitingTab === tab.id) link.helperConv = await adoptFromTab(lesson, tab);
    if (tab && !onHelperChat(tab, link, lesson)) tab = null;
    let opened = false;
    if (tab) {
      const before = tab.id;
      tab = await bringBeside(tab, lessonTab);
      if (tab.id !== before) await update((all) => void ((all[lesson] ??= {}).tabId = tab.id));
    } else {
      const url = `https://claude.ai${link.helperConv ? conversationPath(link.helperConv) : '/new'}`;
      tab = await openingSide(openBeside(url, lessonTab, (t) => update((all) => void ((all[lesson] ??= {}).tabId = t.id))).catch(() => null));
      if (!tab) return { ok: false, error: 'Could not open the code-helper chat tab.' };
      opened = true;
    }
    // A tab left over from before an extension update has no content script until it reloads.
    const ready = (await waitForPage(tab.id)) || (!opened && (await reloadAndWait(tab.id)));
    if (!ready) return { ok: false, error: 'The code-helper chat did not load. Is the extension allowed on claude.ai, and are you signed in? (Show helper chat to check.)' };
    // The setup line goes into a chat that has none yet: no known address and not past /new.
    const first = !link.helperConv && routeOf(pathOf(await chrome.tabs.get(tab.id).catch(() => tab))).kind !== 'chat';
    const text = helperMessage({ ...msg.parts, first, title: msg.title, language: msg.language });
    // A first question: only this tab may report the new chat's address back (helper:conv).
    const fresh = !link.helperConv;
    if (fresh) await update((all) => void ((all[lesson] ??= {}).awaitingTab = tab.id));
    const deliver = () =>
      sendToPage(tab.id, { type: 'helper:deliver', id: msg.id, lesson, text, expectConv: link.helperConv ?? null }).then(
        (r) => r ?? { ok: false, error: 'No answer from the code-helper chat.' },
        (e) => ({ ok: false, error: plainError(e, 'code-helper chat') }),
      );
    let res = await deliver();
    // The page loaded without a usable message box (claude.ai still starting, or unloaded meanwhile): reload once.
    if (res.noComposer && (await reloadAndWait(tab.id))) res = await deliver();
    if (fresh && !res.ok) await clearIf(lesson, 'awaitingTab', tab.id);
    return { ...res, first: first || opened };
  });
}

/** Show the helper chat (the full conversation, for long answers or follow-ups by hand). */
async function show(msg, sender) {
  const link = (await load())[msg.lesson];
  let tab = await liveTab(link?.tabId);
  if (tab && link && !onHelperChat(tab, link, msg.lesson)) tab = null;
  if (!tab && link?.helperConv) {
    const lessonTab = sender?.tab;
    tab = await chrome.tabs.create({ url: `https://claude.ai${conversationPath(link.helperConv)}`, active: true, windowId: lessonTab?.windowId, index: lessonTab ? lessonTab.index + 1 : undefined }).catch(() => null);
    if (tab) await update((all) => void ((all[msg.lesson] ??= {}).tabId = tab.id));
  }
  if (!tab) return { ok: false, error: 'No helper chat yet for this lesson. Ask a question first.' };
  const win = await chrome.windows.get(tab.windowId).catch(() => null);
  if (win?.state === 'minimized') await chrome.windows.update(tab.windowId, { state: 'normal' }).catch(() => {});
  await chrome.windows.update(tab.windowId, { focused: true }).catch(() => {});
  await chrome.tabs.update(tab.id, { active: true }).catch(() => {});
  return { ok: true };
}

/**
 * The workspace waiting for an answer asks every few seconds how it is doing (helper-tab.js pollQuestion). Asking
 * the tab wakes its page even when the browser slows a hidden tab's timers. 'gone' = the helper tab was closed.
 */
async function poll(msg) {
  const link = (await load())[msg.lesson];
  const tab = await liveTab(link?.tabId);
  if (!tab) return { state: 'gone' };
  return chrome.tabs.sendMessage(tab.id, { type: 'helper:poll', id: msg.id, since: msg.since }).then(
    (r) => r ?? { state: 'unknown' },
    () => ({ state: 'unreachable' }),
  );
}

/** Is the asking tab a helper chat? (It then keeps out of the learning records.) Never records an address. */
function whoami(msg, sender) {
  const tabId = sender.tab?.id;
  return update((all) => {
    // By address once the helper chat has one; by tab only while the window opened for a first question
    // is still on /new (no address yet). A tab that moved to some other chat is not a helper.
    // (A lesson chat is never its own helper, whatever an older version stored.)
    const byConv = msg.conv ? Object.entries(all).find(([key, l]) => key !== msg.conv && l.helperConv === msg.conv) : null;
    const entry = byConv ?? (msg.conv ? null : Object.entries(all).find(([, l]) => !l.helperConv && l.tabId != null && l.tabId === tabId));
    if (!entry) return { helper: false };
    const [lesson, link] = entry;
    if (byConv && tabId != null) link.tabId = tabId;
    return { helper: true, lesson };
  });
}

/** The helper tab that was just handed a first question reports the new chat's address (helper-tab.js). */
function adopt(msg, sender) {
  const tabId = sender.tab?.id;
  return update((all) => {
    const link = all[msg.lesson];
    // Every lesson chat and every helper chat already in use: none of them may become this helper chat.
    const taken = Object.entries(all).flatMap(([key, l]) => [key, l.helperConv]).filter(Boolean);
    if (!mayAdopt(msg, link, { tabId, taken })) return { adopted: false };
    link.helperConv = msg.conv;
    link.tabId = tabId;
    delete link.awaitingTab;
    return { adopted: true };
  });
}

/** The address report from a throttled helper page can be lost: ask the tab that was handed the first question which chat it created. */
async function adoptFromTab(lesson, tab) {
  const conv = (await chrome.tabs.sendMessage(tab.id, { type: 'helper:created' }).catch(() => null))?.conv;
  return conv && (await adopt({ lesson, conv }, { tab })).adopted ? conv : null;
}

/**
 * Is the asking page a side chat (a code-helper or doubts chat)? Read-only. The workspace never opens itself
 * there: it covered Claude's answer. By tab only while the page has no address yet.
 */
async function sideRole(_msg, sender) {
  const tabId = sender.tab?.id;
  // From the page's own address: the workspace's id for /new is "new", not "no address yet".
  const conv = conversationKey(pathOf({ url: sender.url ?? sender.tab?.url }));
  await sidesSettled();
  /** @type {Record<string, any>} */
  const got = await chrome.storage.local.get(['ccpHelperLinks', 'ccpDoubtLinks']).catch(() => ({}));
  const hit = (map, convField, tabFields) =>
    Object.entries(map ?? {}).some(([lesson, l]) => lesson !== conv && (conv ? l[convField] === conv : tabId != null && tabFields.some((f) => l[f] === tabId)));
  return { side: hit(got.ccpHelperLinks, 'helperConv', ['tabId', 'awaitingTab']) || hit(got.ccpDoubtLinks, 'doubtConv', ['doubtTabId', 'awaitingTab']) };
}

export function startHelper() {
  // side:keepalive: a page waiting on a handover pings every few seconds; each message keeps Firefox's background awake.
  listen({ 'helper:ask': ask, 'helper:poll': poll, 'helper:show': show, 'helper:whoami': whoami, 'helper:conv': adopt, 'side:role': sideRole, 'side:keepalive': async () => ({ ok: true }) });
  forgetTabs(update, ['tabId', 'awaitingTab']);
}
