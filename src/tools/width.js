// Full width / Line width for the conversation column, by measurement instead of by class name.
// Pure planning helpers (unit-tested in test/unit/width.test.mjs) plus a small DOM walker that marks
// the ancestors of the message text that are narrower than the free width (data-cx-wide for Full width,
// data-cx-line for a fixed Line width). The CSS for the markers is lookWidthCss() in look.js.

import { markSurfaces, clearSurfaces } from './surface.js';

const HOST = 'claude-java-ide-host';
export const WIDE_ATTR = 'data-cx-wide';
export const LINE_ATTR = 'data-cx-line';
export const WIDTH_STATE_KEY = 'ccpWidthState';
/** Pixels of difference we accept between the column and the free width. */
export const TOLERANCE = 2;
export const SLACK = 48;
/**
 * A wrapper whose two side paddings add up to this much is a centring gutter, not decoration. claude.ai pads
 * each turn by max(16px, half the spare width): with the workspace docked that is about 44px a side.
 */
export const GUTTER_PAD = 64;

/**
 * Free width: the width left for the column. Each level is one ancestor row: {parent: content width,
 * side: width of siblings that share the row (sidebar, artifacts panel)}. Rows with a side panel win;
 * otherwise the widest content width.
 */
export function freeWidth(levels, viewport = Infinity) {
  const sided = levels.filter((l) => l.side > 0).map((l) => l.parent - l.side);
  const free = sided.length ? Math.min(...sided) : Math.max(0, ...levels.map((l) => l.parent));
  return Math.max(0, Math.min(free, viewport));
}

/** The width the column should reach: all of the free width, or the Line width when that is smaller. */
export const targetWidth = (free, { fullWidth, lineWidth }) => (fullWidth ? free : Math.min(free, lineWidth));

/** chain runs from the message text outwards: {w, padX, skip, stop}. Returns the indices to release. */
export function planWidth(chain, free, tol = TOLERANCE) {
  const out = [];
  for (let i = 0; i < chain.length; i++) {
    const e = chain[i];
    if (e.stop) break;
    if (!e.skip && e.w < free - tol) out.push({ i, kind: 'item' });
  }
  return out;
}

/** Second pass for ancestors still short of the target, or with a large side padding (a gutter). */
export function planFill(chain, target, tol = TOLERANCE) {
  const out = [];
  for (let i = 0; i < chain.length; i++) {
    const e = chain[i];
    if (e.stop) break;
    if (e.skip) continue;
    if (e.padX >= GUTTER_PAD) out.push({ i, kind: 'pad' });
    else if (e.w < target - tol) out.push({ i, kind: 'fill' });
  }
  return out;
}

/** Did the column reach the target? exact: also not wider (a fixed Line width). */
export function verdict(column, target, exact = false, slack = SLACK) {
  const short = Math.max(0, Math.round(target - column));
  const over = exact ? Math.max(0, Math.round(column - target)) : 0;
  return { ok: short <= slack && over <= slack, short, over };
}

/** The most side padding (all wrappers together) that still counts as a full-width column. */
export const PAD_ALLOWANCE = 160;

/**
 * Width that ordinary padding and borders of the wrappers inside the free area take from the text.
 * Wrappers wider than the free width (they also hold the sidebar) do not count.
 */
export function innerLoss(chain, free, tol = TOLERANCE) {
  let loss = 0;
  for (const e of chain) {
    if (e.stop) break;
    if (e.w <= free + tol) loss += (e.padX || 0) + (e.borderX || 0);
  }
  return Math.min(loss, PAD_ALLOWANCE);
}

/** A measurement older than this is taken again when the popup asks for it. */
export const FRESH_MS = 3000;
/** The popup ignores a measurement older than this. */
export const STALE_MS = 10000;

/** What the popup says under Full width, for the active tab's own state. '' when fine, unmeasured or old. */
export function widthNotice(state, fullWidth, now = Date.now()) {
  if (!fullWidth || !state || state.ok !== false || (state.mode && state.mode !== 'full')) return '';
  if (state.at && now - state.at > STALE_MS) return '';
  return 'Could not widen this page. Run Check this page and send the report.';
}

/** The "Check this page" row text for a width state. ok: true / false / null (not measured). */
export function widthRow(state) {
  if (!state || typeof state.column !== 'number') return { ok: null, detail: 'not measured (open a conversation with Look on)' };
  const line = `column ${state.column}px of ${state.free}px free`;
  if (state.ok) return { ok: true, detail: `${line}${state.mode === 'full' ? ' (full width)' : ` (line width ${state.target}px)`}` };
  return {
    ok: false,
    detail: `${line}. Could not ${state.mode === 'full' ? 'widen' : 'set the width of'} this page.${state.blockers?.length ? ` Blockers: ${state.blockers.join('; ')}` : ''}`,
  };
}

// ---- DOM side -----------------------------------------------------------------------------------

const px = (v) => parseFloat(v) || 0;
const SAMPLE_MAX = 10;
let timer = null;
let observer = null;
let onResize = null;
let sizeWatch = null;
let current = null;
let last = null;
let lastKey = '';

const describe = (el) => `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${typeof el.className === 'string' && el.className ? `.${el.className.trim().split(/\s+/).slice(0, 3).join('.')}` : ''}`;

function sampleNodes() {
  // Every <main> (claude.ai has two) and code blocks too: an answer can be code only, with no paragraph.
  const scope = document.querySelector('main') ? 'main ' : '';
  const sel = ['p', 'li', 'h1', 'h2', 'h3', 'pre', 'table', 'blockquote'].map((t) => scope + t).join(', ');
  const all = [...document.querySelectorAll(sel)].filter(
    (n) => !n.parentElement?.closest(`pre, #${HOST}, fieldset, [contenteditable="true"], [data-testid="user-message"], nav, aside`),
  );
  if (all.length <= SAMPLE_MAX) return all;
  const step = Math.ceil(all.length / SAMPLE_MAX);
  return [...all.filter((_, i) => i % step === 0), all[all.length - 1]];
}

function composerEl() {
  return document.querySelector('fieldset, .ProseMirror, [contenteditable="true"]');
}

function entryFor(el, composer) {
  const cs = getComputedStyle(el);
  const r = el.getBoundingClientRect();
  const stop = el.id === HOST || cs.position === 'fixed' || cs.position === 'absolute';
  const skip = /^(NAV|ASIDE)$/.test(el.tagName) || (!!composer && el.contains(composer));
  return { el, cs, w: r.width, left: r.left, right: r.right, padX: px(cs.paddingLeft) + px(cs.paddingRight), borderX: px(cs.borderLeftWidth) + px(cs.borderRightWidth), skip, stop };
}

function chainOf(node, composer) {
  const out = [];
  for (let e = node.parentElement; e && e !== document.body && e !== document.documentElement; e = e.parentElement) {
    const entry = entryFor(e, composer);
    out.push(entry);
    if (entry.stop) break;
  }
  return out;
}

// Siblings that share the row with `el` (sidebar, artifacts panel): in flow, side by side, sizeable.
function sideWidth(el) {
  const parent = el.parentElement;
  if (!parent) return 0;
  const r = el.getBoundingClientRect();
  let total = 0;
  for (const s of parent.children) {
    if (s === el || s.id === HOST) continue;
    const cs = getComputedStyle(s);
    if (cs.display === 'none' || /^(fixed|absolute)$/.test(cs.position)) continue;
    const sr = s.getBoundingClientRect();
    if (sr.width < 40 || sr.height < 120) continue;
    if (sr.left >= r.right - 1 || sr.right <= r.left + 1) total += sr.width;
  }
  return total;
}

// Page width in use: the body's width (a docked workspace takes a margin off the body).
const bodyWidth = () => Math.min(document.documentElement.clientWidth, document.body.getBoundingClientRect().width);

function levelsOf(chains) {
  const seen = new Set();
  const levels = [];
  for (const chain of chains)
    for (const e of chain) {
      if (e.stop || seen.has(e.el)) continue;
      seen.add(e.el);
      const cs = e.cs;
      levels.push({ parent: e.w - px(cs.paddingLeft) - px(cs.paddingRight) - e.borderX, side: 0 });
      const p = e.el.parentElement;
      if (p && p !== document.body && !seen.has(p)) {
        const side = sideWidth(e.el);
        if (side > 0) levels.push({ parent: p.clientWidth - px(getComputedStyle(p).paddingLeft) - px(getComputedStyle(p).paddingRight), side });
      }
    }
  // The viewport itself is the widest row: ancestors may all be capped, so it must count as a level.
  const top = chains.map((c) => c[c.length - 1]).find((e) => e && !e.stop);
  levels.push({ parent: bodyWidth(), side: top ? sideWidth(top.el) : 0 });
  return levels;
}

export function clearWidthMarks() {
  document.querySelectorAll(`[${WIDE_ATTR}], [${LINE_ATTR}]`).forEach((e) => {
    e.removeAttribute(WIDE_ATTR);
    e.removeAttribute(LINE_ATTR);
  });
}

// A block that overflows its wrapper (a wide code block or table) counts as wide as the wrapper, no wider.
const columnOf = (nodes) => Math.round(Math.max(0, ...nodes.map((n) => Math.min(n.getBoundingClientRect().width, n.parentElement?.clientWidth || Infinity))));

function measure(prefs) {
  const attr = prefs.fullWidth ? WIDE_ATTR : LINE_ATTR;
  clearWidthMarks();
  const nodes = sampleNodes();
  if (!nodes.length) return null;
  const composer = composerEl();
  const viewport = bodyWidth();
  const chains = nodes.map((n) => chainOf(n, composer));
  const free = Math.round(freeWidth(levelsOf(chains), viewport));
  const target = Math.round(targetWidth(free, prefs));
  // Tokens: row = flex item in a row (may grow), fill = also drop side margins, pad = also drop gutter padding.
  const mark = (plan, chain) =>
    plan.forEach(({ i, kind }) => {
      const el = chain[i].el;
      const ps = el.parentElement && getComputedStyle(el.parentElement);
      const row = ps && /flex/.test(ps.display) && !/column/.test(ps.flexDirection);
      const old = (el.getAttribute(attr) || '').split(' ').filter(Boolean);
      const next = new Set([...old, ...(kind === 'item' ? [] : [kind]), ...(row ? ['row'] : [])]);
      el.setAttribute(attr, [...next].join(' '));
    });
  chains.forEach((c) => mark(planWidth(c, free), c));
  let column = columnOf(nodes);
  let v = verdict(column, target, !prefs.fullWidth);
  if (!v.ok) {
    // Second pass on fresh measurements: whatever is still short or padded like a gutter.
    const again = nodes.map((n) => chainOf(n, composer));
    again.forEach((c) => mark(planFill(c, target), c));
    column = columnOf(nodes);
    v = verdict(column, target, !prefs.fullWidth);
  }
  if (!v.ok && prefs.fullWidth) {
    // Text is always a little narrower than the free width: the wrappers around it keep their padding.
    const widest = nodes.reduce((a, b) => (b.getBoundingClientRect().width > a.getBoundingClientRect().width ? b : a));
    v = verdict(column + innerLoss(chainOf(widest, composer), free), target);
  }
  const blockers = [];
  if (!v.ok) {
    for (const c of nodes.map((n) => chainOf(n, composer))) {
      for (const e of c) {
        if (e.stop || blockers.length >= 4) break;
        if (e.w < target - SLACK) blockers.push(`${describe(e.el)} w=${Math.round(e.w)} max-width=${e.cs.maxWidth} display=${e.cs.display}${e.skip ? ' (skipped)' : ''}`);
      }
      if (blockers.length) break;
    }
  }
  return { ok: v.ok, mode: prefs.fullWidth ? 'full' : 'line', column, free, target, blockers };
}

// The stored copy is shared by every tab: it only tells the popup something changed. The popup then
// asks its own tab (widthStateNow), so one tab never speaks for another.
function report(state) {
  last = state ? { ...state, at: Date.now() } : null;
  const key = JSON.stringify(state);
  if (key === lastKey) return;
  lastKey = key;
  try {
    chrome.storage.local.set({ [WIDTH_STATE_KEY]: last ?? { ok: null, at: Date.now() } }).catch(() => {});
  } catch {}
}

function run() {
  timer = null;
  if (!current) return;
  try {
    report(measure(current));
  } catch {
    report(null);
  }
  try {
    markSurfaces();
  } catch {}
}

function schedule(delay = 250) {
  clearTimeout(timer);
  timer = setTimeout(run, delay);
}

const ownNode = (n) => n.nodeType !== 1 || !!n.closest?.(`#${HOST}, cx-code-toolbar, cx-gutter, cx-quiz`) || n.localName?.startsWith('cx-');

function start() {
  if (observer) return;
  observer = new MutationObserver((records) => {
    if (records.every((r) => [...r.addedNodes, ...r.removedNodes].every(ownNode))) return;
    schedule(300);
  });
  observer.observe(document.body, { childList: true, subtree: true });
  onResize = () => schedule(150);
  // The docked workspace narrows the body without a window resize: watch the body's own width too.
  let bodyW = document.body.getBoundingClientRect().width;
  sizeWatch = new ResizeObserver(() => {
    const w = document.body.getBoundingClientRect().width;
    if (Math.abs(w - bodyW) < 1) return;
    bodyW = w;
    schedule(150);
  });
  sizeWatch.observe(document.body);
  window.addEventListener('resize', onResize);
  window.addEventListener('popstate', onResize);
}

function stop() {
  clearTimeout(timer);
  timer = null;
  observer?.disconnect();
  observer = null;
  sizeWatch?.disconnect();
  sizeWatch = null;
  if (onResize) {
    window.removeEventListener('resize', onResize);
    window.removeEventListener('popstate', onResize);
    onResize = null;
  }
}

/** Called with the page prefs on every apply: measures while Look is on, removes everything when it is off. */
export function syncWidth(prefs) {
  if (!prefs?.enabled) {
    current = null;
    stop();
    clearWidthMarks();
    clearSurfaces();
    report(null);
    return;
  }
  current = { fullWidth: !!prefs.fullWidth, lineWidth: Number(prefs.lineWidth) || 900 };
  start();
  schedule(50);
}

/** The last measurement, for "Check this page". */
export const lastWidthState = () => last;

/** This tab's state for the popup: measured again when a run is due or the last one is old. */
export function widthStateNow(now = Date.now()) {
  if (!current) return null;
  if (timer !== null || !last || now - last.at > FRESH_MS) {
    clearTimeout(timer);
    run();
  }
  return last;
}

/** Measure now without changing any markers' target: used by Check this page when nothing ran yet. */
export function measureNow(prefs) {
  const cur = current ?? { fullWidth: !!prefs?.fullWidth, lineWidth: Number(prefs?.lineWidth) || 900 };
  return measure(cur);
}
