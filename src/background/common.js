// Shared by the background's side-chat features (doubts chat, code-helper chat).
import { sendWithRetry } from '../prep/side-transport.js';

export const sleep = (ms) =>
  new Promise((r) => {
    setTimeout(r, ms);
  });

/**
 * chrome.storage.local helpers for one { [lessonConv]: link } map.
 * update(fn): every change goes through one queue and re-reads the map, so two lessons (or an ask and a
 * whoami) never overwrite each other's entries. A failed read writes nothing: the map is never replaced
 * by an empty one because storage hiccuped.
 * @param {string} key
 */
export function linkStore(key) {
  /** @returns {Promise<Record<string, any>>} */
  const read = async () => (await chrome.storage.local.get(key))[key] ?? {};
  /** @type {Promise<unknown>} */
  let chain = Promise.resolve();
  return {
    async load() {
      try {
        return await read();
      } catch {
        return {};
      }
    },
    save: (all) => chrome.storage.local.set({ [key]: all }).catch(() => {}),
    /**
     * @template T
     * @param {(all: Record<string, any>) => T | Promise<T>} fn mutates `all` in place; its result is returned
     * @returns {Promise<T>}
     */
    update(fn) {
      const run = chain.then(async () => {
        const all = await read();
        const before = JSON.stringify(all);
        const result = await fn(all);
        if (JSON.stringify(all) !== before) await chrome.storage.local.set({ [key]: all });
        return result;
      });
      chain = run.catch(() => {});
      return run;
    },
  };
}

/** The path a tab shows (or is loading), '' when unknown. */
export const pathOf = (tab) => {
  try {
    return new URL(tab.url || tab.pendingUrl).pathname;
  } catch {
    return '';
  }
};

/** The tab, if it still exists and is still on claude.ai. */
export async function liveTab(id) {
  if (id == null) return null;
  try {
    const t = await chrome.tabs.get(id);
    return /^https:\/\/claude\.ai\//.test(t.url ?? t.pendingUrl ?? '') ? t : null;
  } catch {
    return null;
  }
}

/**
 * Wait until the tab's page can take a side-chat question (side:ready is answered only once its handlers exist).
 * A tab the browser unloaded to save memory is reloaded at once instead of waited on; a closed tab stops the wait.
 */
export async function waitForPage(tabId, ms = 30000) {
  const until = Date.now() + ms;
  let woke = false;
  while (Date.now() < until) {
    const tab = await chrome.tabs.get(tabId).catch(() => null);
    if (!tab) return false;
    if (tab.discarded && !woke) {
      woke = true;
      await chrome.tabs.reload(tabId).catch(() => {});
    }
    try {
      if ((await chrome.tabs.sendMessage(tabId, { type: 'side:ready' }))?.ok) return true;
    } catch {}
    await sleep(500);
  }
  return false;
}

/** Reload a tab and wait for its page again (a tab from before an extension update, or one with no message box). */
export async function reloadAndWait(tabId) {
  await chrome.tabs.reload(tabId).catch(() => {});
  return waitForPage(tabId);
}

/** One job at a time per key, a second waits for the first. Each call makes its own queue. */
export function serialQueue() {
  const queues = new Map();
  return (key, fn) => {
    const run = (queues.get(key) ?? Promise.resolve()).then(fn, fn);
    queues.set(key, run.catch(() => {}));
    return run;
  };
}

/**
 * Tab and window ids are reused after a restart: forget a link's `tabFields` when that tab closes, and them plus
 * `startupFields` on startup, so no other tab is mistaken for a side chat.
 */
export function forgetTabs(update, tabFields, startupFields = []) {
  const forget = (closedId) =>
    update((all) => {
      for (const l of Object.values(all)) {
        for (const f of tabFields) if (closedId == null || l[f] === closedId) delete l[f];
        if (closedId == null) for (const f of startupFields) delete l[f];
      }
    });
  chrome.runtime.onStartup?.addListener(() => forget(null));
  chrome.tabs.onRemoved?.addListener((id) => forget(id));
}

/**
 * Hand a message to a side-chat page, again if the page was not reachable (still loading, reloading) or the reply
 * was lost: the page ignores a question id it has already typed. Tests can drop or lose the next sends, or pause
 * after one, through globalThis.__ccpTestHooks ({ drop, lose } counts, pauseAfter ms); nothing else sets it.
 */
export function sendToPage(tabId, msg) {
  return sendWithRetry(
    async () => {
      const hooks = /** @type {any} */ (globalThis).__ccpTestHooks;
      if (hooks?.drop > 0) {
        hooks.drop -= 1;
        throw new Error('Could not establish connection. Receiving end does not exist.');
      }
      const res = await chrome.tabs.sendMessage(tabId, msg);
      if (hooks?.pauseAfter > 0) await sleep(hooks.pauseAfter); // time for a test to stop the background here
      if (hooks?.lose > 0) {
        hooks.lose -= 1;
        throw new Error('The message port closed before a response was received.');
      }
      return res;
    },
    { ready: () => waitForPage(tabId, 20000), idempotent: true },
  );
}

// Side windows (helper, doubts) being opened: their page can ask who it is before its tab id is stored.
const opening = new Set();
/** @template T @param {Promise<T>} p resolves once the new tab's id is stored */
export async function openingSide(p) {
  opening.add(p);
  try {
    return await p;
  } finally {
    opening.delete(p);
  }
}
export const sidesSettled = () => Promise.allSettled([...opening]);

/** Route runtime messages to async handlers by type. */
export function listen(handlers) {
  chrome.runtime.onMessage.addListener((msg, sender, reply) => {
    const fn = handlers[msg?.type];
    if (!fn) return false;
    fn(msg, sender).then(reply, (e) => reply({ ok: false, error: e?.message ?? String(e) }));
    return true;
  });
}
