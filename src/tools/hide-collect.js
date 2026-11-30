// ⇣ Collect leaves a request + a full-code reply in the lesson. claude.ai cannot delete single messages,
// so hide that pair from view and leave a one-line marker (Show / Hide). Claude still has it in context.
import { SNAPSHOT_PROMPT } from '../prep/collect.js';
import { h } from './dom.js';

const HIDDEN = 'data-ccp-hidden';
const MARK = 'cx-collapsed';
const PREFIX = SNAPSHOT_PROMPT.slice(0, 60);
const shown = new WeakSet(); // pairs you chose to show (this page view only)

function ensureStyle() {
  if (document.getElementById('ccp-hide-style')) return;
  const s = document.createElement('style');
  s.id = 'ccp-hide-style';
  s.textContent = `[${HIDDEN}] { display: none !important; }`;
  (document.head ?? document.documentElement).append(s);
}

/** The outermost ancestor of a turn that contains no other turn: the whole message row. */
function rowOf(el, turns) {
  let row = el;
  for (let p = el.parentElement; p && p !== document.body && p.tagName !== 'MAIN'; p = p.parentElement) {
    if (turns.some((t) => t.el !== el && !el.contains(t.el) && p.contains(t.el))) break;
    row = p;
  }
  return row;
}

// The marker cannot know whether the workspace loaded the reply (the workspace says that itself), so it names the pair.
const label = (streaming) => (streaming ? '⇣ Collecting your code from Claude…' : '⇣ Collect request and Claude\'s full code (hidden)');
let css = null;

function marker(rows, streaming) {
  /** @type {HTMLElement & { rows?: Iterable<Element>, update?: (streaming: boolean) => void }} */
  const host = document.createElement(MARK);
  const root = host.attachShadow({ mode: 'open' });
  css ??= new CSSStyleSheet();
  css.replaceSync(`:host { display: block; margin: 8px 0; font: 12.5px/1.4 system-ui, -apple-system, "Segoe UI", sans-serif; color: inherit; }
.m { display: flex; align-items: center; gap: 8px; padding: 6px 12px; border: 1px dashed rgba(127,127,127,.5); border-radius: 999px; opacity: .8; width: fit-content; max-width: 100%; }
button { font: inherit; color: inherit; background: transparent; border: 0; text-decoration: underline; cursor: pointer; padding: 0; }
button:focus-visible { outline: 2px solid #0b57d0; outline-offset: 2px; }`);
  root.adoptedStyleSheets = [css];
  const text = h('span', {}, label(streaming));
  const btn = h('button', { type: 'button', 'aria-expanded': 'false' }, 'Show');
  btn.addEventListener('click', () => {
    const open = btn.getAttribute('aria-expanded') !== 'true';
    for (const r of host.rows) {
      r.toggleAttribute(HIDDEN, !open);
      open ? shown.add(r) : shown.delete(r);
    }
    btn.setAttribute('aria-expanded', String(open));
    btn.textContent = open ? 'Hide' : 'Show';
  });
  root.append(h('div', { class: 'm' }, text, btn));
  host.update = (s) => (text.textContent = label(s));
  return host;
}

export const isHidden = (el) => !!el.closest(`[${HIDDEN}]`);

/** Run after every page update. turns: listTurns() output (page order). */
export function hideCollectTurns(turns, streaming) {
  turns.forEach((t, i) => {
    if (t.role !== 'user' || !(t.el.textContent ?? '').trim().startsWith(PREFIX)) return;
    const reply = turns[i + 1]?.role === 'assistant' ? turns[i + 1] : null;
    // Only the newest reply can still be streaming; older Collect markers always read "collected".
    const live = streaming && !!reply && i + 1 === turns.length - 1;
    const rows = [rowOf(t.el, turns), ...(reply ? [rowOf(reply.el, turns)] : [])];
    if (rows.some((r) => shown.has(r))) return;
    ensureStyle();
    for (const r of rows) if (!r.hasAttribute(HIDDEN)) r.setAttribute(HIDDEN, '');
    let m = rows[0].previousElementSibling;
    if (m?.tagName?.toLowerCase() !== MARK) {
      m = marker(rows, live);
      rows[0].before(m);
    } else m.update?.(live);
    m.rows = rows; // the reply row appears after the marker: Show must reveal it too
  });
}
