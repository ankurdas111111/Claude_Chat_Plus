// Shared by the background's side-chat features (doubts chat, code-helper chat).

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

/** Wait until the extension's content script answers in the tab (page loaded and running). */
export async function waitForPage(tabId) {
  for (let i = 0; i < 60; i += 1) {
    try {
      if ((await chrome.tabs.sendMessage(tabId, { type: 'ping' }))?.ok) return true;
    } catch {}
    await sleep(500);
  }
  return false;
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
