// Tiny DOM + storage helpers shared by the chat tools.
export function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'value') el.value = v;
    else if (k === 'hidden') el.hidden = !!v;
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of kids.flat(Infinity)) if (c != null && c !== false) el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return el;
}

export const store = {
  /**
   * The stored value (or `fallback` when absent). Unlike get(), a failed read THROWS: use it for
   * read-modify-write, so a storage hiccup never turns into "write a list of one" over the real history.
   */
  async read(key, fallback) {
    return (await chrome.storage.local.get(key))[key] ?? fallback;
  },
  async get(key, fallback) {
    try {
      return (await chrome.storage.local.get(key))[key] ?? fallback;
    } catch {
      return fallback;
    }
  },
  async set(key, value) {
    try {
      await chrome.storage.local.set({ [key]: value });
      return true;
    } catch {
      return false;
    }
  },
};

/** The message box was not found: say so and offer the prompt text (Copy prompt), then carry on as if inserted. */
export function insertFailed(actions, text, proceed = null) {
  actions.toast("Couldn't put the prompt into Claude's message box. Run Check this page from the extension popup.", 'error', false, {
    label: 'Copy prompt',
    run: async () => {
      const ok = await actions.copy(text);
      actions.toast(ok ? 'Copied. Paste it into Claude and send.' : 'Could not copy the prompt.', ok ? 'ok' : 'error');
      if (ok) proceed?.();
    },
  });
}

// ---------- keyboard focus across re-renders ----------

const KEY_ATTRS = ['data-tab', 'data-topic', 'data-grade', 'data-k', 'aria-label', 'id'];

/**
 * Describe the focused control so the same control can be found after its view is rebuilt: a stable attribute
 * when it has one, its text otherwise, plus its position among controls with the same description.
 * @param {Element | null} el
 * @param {ParentNode} scope the container that is about to be rebuilt
 */
export function focusKey(el, scope) {
  if (!el || !scope.contains?.(el)) return null;
  const attr = KEY_ATTRS.find((a) => el.getAttribute(a)) ?? null;
  const value = attr ? el.getAttribute(attr) : (el.textContent ?? '').trim().slice(0, 80);
  const same = (x) => (attr ? x.getAttribute(attr) === value : (x.textContent ?? '').trim().slice(0, 80) === value);
  const matches = [...scope.querySelectorAll(el.tagName)].filter(same);
  return { tag: el.tagName, attr, value, index: Math.max(0, matches.indexOf(el)), same };
}

/** Focus the control `key` described, in the rebuilt `scope` (caret at the end of a text box). */
export function restoreFocus(key, scope) {
  if (!key) return false;
  const matches = [...scope.querySelectorAll(key.tag)].filter(key.same);
  const el = /** @type {HTMLElement | undefined} */ (matches[key.index] ?? matches[0]);
  if (!el) return false;
  el.focus({ preventScroll: true });
  if (el instanceof HTMLInputElement && /^(text|search)$/.test(el.type)) el.setSelectionRange(el.value.length, el.value.length);
  return true;
}

// ---------- tab lists (WAI-ARIA tabs pattern) ----------

/** Only the selected tab is in the Tab order; arrow keys move between tabs (rovingTabs + onTablistKey). */
export function rovingTabs(tablist) {
  const tabs = [...tablist.querySelectorAll('[role="tab"]')];
  const selected = tabs.find((t) => t.getAttribute('aria-selected') === 'true') ?? tabs[0];
  for (const t of tabs) /** @type {HTMLElement} */ (t).tabIndex = t === selected ? 0 : -1;
  return tablist;
}

/** Arrow Left/Right, Home and End move to a tab and activate it (automatic activation). */
export function onTablistKey(e) {
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
  const tabs = /** @type {HTMLElement[]} */ ([...e.currentTarget.querySelectorAll('[role="tab"]')]);
  const i = tabs.indexOf(e.target.closest('[role="tab"]'));
  if (i < 0) return;
  e.preventDefault();
  const n = e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : (i + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
  tabs[n].focus();
  tabs[n].click();
}

/**
 * Is this content script still connected to the extension? After an update or reload the old script keeps
 * running in open tabs, but chrome.runtime.id is gone and every chrome.* call throws.
 */
export function extensionAlive() {
  try {
    return !!chrome.runtime?.id;
  } catch {
    return false;
  }
}

/** Stable short hash (FNV-1a) for de-duplicating messages and evidence. */
export function hash(s) {
  let x = 2166136261;
  for (let i = 0; i < s.length; i += 1) {
    x ^= s.charCodeAt(i);
    x = Math.imul(x, 16777619);
  }
  return (x >>> 0).toString(36);
}
