// Background side of inline code questions: one "code helper" claude.ai chat per lesson, kept in a
// minimised window so the lesson chat never sees the question. This script only opens / reuses that
// chat and hands the question over; the helper tab streams Claude's reply into chrome.storage
// (replyKey(id)) where the workspace that asked is listening. Nothing waits here for minutes, so the
// service worker being stopped mid-answer loses nothing.
//
// ccpHelperLinks: { [lessonConv]: { helperConv, tabId, awaitingTab } }
// Safety rule: a question is only ever delivered to a tab that is showing that lesson's helper chat
// (or, before it has an address, a fresh /new page). A window you reused for another chat is never
// written to. The address is recorded only from the tab that was just handed the first question
// (helper:conv), never from a tab id alone, and never the lesson chat's own (src/prep/helper-rules.js).
import { conversationKey, conversationPath, routeOf } from '../tools/route.js';
import { helperMessage } from '../prep/helper-message.js';
import { acceptsDelivery, mayAdopt } from '../prep/helper-rules.js';
import { sleep, linkStore, liveTab, waitForPage, listen, pathOf, openingSide, sidesSettled } from './common.js';

// Every change to the links goes through one queue (linkStore.update) that re-reads the map.
const { load, update } = linkStore('ccpHelperLinks');

/** Delete a lesson link's field if it still holds `value` (another step may have changed it meanwhile). */
const clearIf = (lesson, field, value) => update((all) => void (all[lesson]?.[field] === value && delete all[lesson][field]));


/** Is the tab still showing this lesson's helper chat? Before its address is known, only a /new page. */
function onHelperChat(tab, link, lesson) {
  return acceptsDelivery(routeOf(pathOf(tab)), link, lesson);
}

/** A helper window kept out of the way. Firefox may reject state:'minimized' on create; keepAside minimises then. */
async function openAside(url) {
  try {
    return await chrome.windows.create({ url, focused: false, state: 'minimized' });
  } catch {
    const win = await chrome.windows.create({ url, focused: false });
    keepAside(win.id).catch(() => {});
    return win;
  }
}

// macOS drops a minimise sent while a new window is still opening, so it is repeated once the page loads.
async function keepAside(windowId) {
  for (let i = 0; i < 5; i += 1) {
    const w = await chrome.windows.get(windowId).catch(() => null);
    if (!w || w.state === 'minimized') return;
    await chrome.windows.update(windowId, { state: 'minimized' }).catch(() => {});
    await sleep(300);
  }
}

// One question at a time per helper chat: a second one waits for the first to be handed over.
const queues = new Map();
function serial(key, fn) {
  const run = (queues.get(key) ?? Promise.resolve()).then(fn, fn);
  queues.set(key, run.catch(() => {}));
  return run;
}

/** msg: { id, lesson, title, language, parts } — parts as for helperMessage (code or output + question). */
async function ask(msg) {
  const { lesson } = msg;
  if (!lesson) return { ok: false, error: 'Send your first message in the lesson chat, then ask about your code.' };
  return serial(lesson, async () => {
    const link = { ...((await load())[lesson] ?? {}) };
    // An older version could record the lesson chat itself as its helper chat: forget that address.
    if (link.helperConv && link.helperConv === lesson) {
      delete link.helperConv;
      await clearIf(lesson, 'helperConv', lesson);
    }
    let tab = await liveTab(link.tabId);
    // Without this, a lost address meant a new minimised window for every question.
    if (tab && !link.helperConv && link.awaitingTab === tab.id) link.helperConv = await adoptFromTab(lesson, tab);
    if (tab && !onHelperChat(tab, link, lesson)) tab = null;
    let opened = false;
    if (!tab) {
      const url = `https://claude.ai${link.helperConv ? conversationPath(link.helperConv) : '/new'}`;
      tab = await openingSide(
        (async () => {
          const t = (await openAside(url)).tabs?.[0];
          if (t) await update((all) => void ((all[lesson] ??= {}).tabId = t.id));
          return t;
        })(),
      );
      if (!tab) return { ok: false, error: 'Could not open the helper chat window.' };
      opened = true;
    }
    let ready = await waitForPage(tab.id);
    // A tab left over from before an extension reload has no content script until it reloads.
    if (!ready && !opened) {
      await chrome.tabs.reload(tab.id).catch(() => {});
      ready = await waitForPage(tab.id);
    }
    if (!ready) return { ok: false, error: 'The helper chat did not load. Is the extension allowed on claude.ai, and are you signed in?' };
    await keepAside(tab.windowId);
    // The setup line goes into a chat that has none yet: no known address and not past /new.
    const first = !link.helperConv && routeOf(pathOf(await chrome.tabs.get(tab.id).catch(() => tab))).kind !== 'chat';
    const text = helperMessage({ ...msg.parts, first, title: msg.title, language: msg.language });
    // A first question: only this tab may report the new chat's address back (helper:conv).
    const fresh = !link.helperConv;
    if (fresh) await update((all) => void ((all[lesson] ??= {}).awaitingTab = tab.id));
    const deliver = async () => {
      try {
        return (await chrome.tabs.sendMessage(tab.id, { type: 'helper:deliver', id: msg.id, lesson, text, expectConv: link.helperConv ?? null })) ?? { ok: false, error: 'No answer from the helper chat.' };
      } catch (e) {
        return { ok: false, error: e.message };
      }
    };
    let res = await deliver();
    // Firefox can leave a minimised page without a usable message box: show the window (unfocused), try once more.
    if (res.noComposer) {
      await chrome.windows.update(tab.windowId, { state: 'normal', focused: false }).catch(() => {});
      await sleep(800);
      res = await deliver();
      await keepAside(tab.windowId);
    }
    if (fresh && !res.ok) await clearIf(lesson, 'awaitingTab', tab.id);
    return { ...res, first: first || opened };
  });
}

/** Show the helper chat (the full conversation, for long answers or follow-ups by hand). */
async function show(msg) {
  const link = (await load())[msg.lesson];
  let tab = await liveTab(link?.tabId);
  if (tab && link && !onHelperChat(tab, link, msg.lesson)) tab = null;
  if (!tab && link?.helperConv) tab = (await chrome.windows.create({ url: `https://claude.ai${conversationPath(link.helperConv)}`, focused: true })).tabs?.[0];
  if (!tab) return { ok: false, error: 'No helper chat yet for this lesson. Ask a question first.' };
  await chrome.windows.update(tab.windowId, { state: 'normal', focused: true }).catch(() => {});
  await chrome.tabs.update(tab.id, { active: true }).catch(() => {});
  return { ok: true };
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

/** Tab ids are reused after a restart: forget them so no other tab is mistaken for a helper chat. */
function forgetTabs(closedId) {
  return update((all) => {
    for (const l of Object.values(all)) for (const f of ['tabId', 'awaitingTab']) if (closedId == null || l[f] === closedId) delete l[f];
  });
}

export function startHelper() {
  listen({ 'helper:ask': ask, 'helper:show': show, 'helper:whoami': whoami, 'helper:conv': adopt, 'side:role': sideRole });
  chrome.runtime.onStartup?.addListener(() => forgetTabs(null));
  chrome.tabs.onRemoved?.addListener((id) => forgetTabs(id));
}
