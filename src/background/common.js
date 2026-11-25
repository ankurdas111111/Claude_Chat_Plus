// Shared by the background's side-chat features (doubts chat, code-helper chat).

export const sleep = (ms) => new Promise((r) => {
    setTimeout(r, ms);
  });

/** chrome.storage.local helpers for one { [lessonConv]: link } map. */
export function linkStore(key) {
  return {
    async load() {
      try {
        return (await chrome.storage.local.get(key))[key] ?? {};
      } catch {
        return {};
      }
    },
    save: (all) => chrome.storage.local.set({ [key]: all }).catch(() => {}),
  };
}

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

/** Route runtime messages to async handlers by type. */
export function listen(handlers) {
  chrome.runtime.onMessage.addListener((msg, sender, reply) => {
    const fn = handlers[msg?.type];
    if (!fn) return false;
    fn(msg, sender).then(reply, (e) => reply({ ok: false, error: e?.message ?? String(e) }));
    return true;
  });
}
