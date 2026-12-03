// "Retype" on a code block in the chat: the code is hidden, you type it from memory, and the two are compared
// line by line (spacing, blank lines and comments are ignored). Reading code feels like knowing it; typing it
// shows what you actually remember. Comparison: prep/drills.js compareCode.
import { compareCode } from '../prep/drills.js';

const TAG = 'cx-retype';
const HIDE = 'data-cx-retyping';
const CSS = `
:host { display: block; margin: 6px 0 14px; font: 12.5px/1.45 system-ui, -apple-system, "Segoe UI", sans-serif; color: inherit; }
.box { border: 1px solid rgba(127,127,127,.45); border-radius: 10px; overflow: hidden; background: rgba(127,127,127,.05); }
.bar { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; padding: 6px 10px; }
.bar.top { border-bottom: 1px solid rgba(127,127,127,.25); }
.title { font-weight: 600; }
.spacer { flex: 1; }
.note { opacity: .8; font-size: 12px; }
button { font: inherit; font-size: 12px; color: inherit; background: transparent; border: 1px solid rgba(127,127,127,.5); border-radius: 6px; padding: 3px 9px; cursor: pointer; }
button:hover { border-color: rgba(127,127,127,1); }
button.primary { border-color: currentColor; font-weight: 600; }
button:focus-visible, textarea:focus-visible { outline: 2px solid #0b57d0; outline-offset: 1px; }
textarea { display: block; box-sizing: border-box; width: calc(100% - 20px); margin: 8px 10px; resize: vertical; padding: 8px 10px; border-radius: 6px; border: 1px solid rgba(127,127,127,.45); background: transparent; color: inherit; font: 12.5px/1.5 ui-monospace, Menlo, Consolas, monospace; white-space: pre; tab-size: 4; }
.res { padding: 0 10px 8px; }
.res p { margin: 4px 0; }
.ok { color: #1e7a3c; font-weight: 600; } .bad { color: #b42318; font-weight: 600; }
:host([data-dark]) .ok { color: #7fcf8d; } :host([data-dark]) .bad { color: #f19a9a; }
ul { margin: 4px 0; padding-left: 18px; font: 12px/1.5 ui-monospace, Menlo, Consolas, monospace; overflow-wrap: anywhere; }
pre { margin: 0 10px 8px; padding: 8px 10px; border-radius: 6px; background: rgba(127,127,127,.12); font: 12.5px/1.5 ui-monospace, Menlo, Consolas, monospace; white-space: pre; overflow: auto; max-height: 320px; }
`;

let sheet = null;
const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};

function ensureHideStyle() {
  if (document.getElementById('ccp-retype-style')) return;
  const s = document.createElement('style');
  s.id = 'ccp-retype-style';
  s.textContent = `pre[${HIDE}] { display: none !important; }`;
  (document.head ?? document.documentElement).append(s);
}

/** The retype card for this block, if one is open (it sits after the block, or after the block's run result). */
function existing(pre) {
  for (let n = pre.nextElementSibling, i = 0; n && i < 2; n = n.nextElementSibling, i += 1) if (n.tagName.toLowerCase() === TAG) return n;
  return null;
}

/**
 * pre: the <pre> in the chat. deps: { dark, record(clean: boolean) } (record is called once, on the first check)
 */
export function retypeBlock(pre, code, deps = {}) {
  const open = existing(pre);
  if (open) return /** @type {HTMLTextAreaElement | null} */ (open.shadowRoot.querySelector('textarea'))?.focus();
  ensureHideStyle();
  const host = document.createElement(TAG);
  const root = host.attachShadow({ mode: 'open' });
  if (!sheet) {
    sheet = new CSSStyleSheet();
    sheet.replaceSync(CSS);
  }
  root.adoptedStyleSheets = [sheet];
  for (const t of ['keydown', 'keypress', 'keyup']) host.addEventListener(t, (e) => e.stopPropagation());
  host.toggleAttribute('data-dark', !!deps.dark);

  const lines = code.split('\n').length;
  let peeks = 0;
  let recorded = false;
  const input = /** @type {HTMLTextAreaElement} */ (el('textarea'));
  input.rows = Math.min(22, Math.max(4, lines + 1));
  input.spellcheck = false;
  input.setAttribute('autocomplete', 'off');
  input.setAttribute('autocapitalize', 'off');
  input.setAttribute('aria-label', 'Type the hidden code from memory');
  input.placeholder = 'Type the code from memory. Spacing, blank lines and comments do not matter.';
  const res = el('div', 'res');
  res.setAttribute('role', 'status');
  const peeked = el('pre');
  peeked.hidden = true;
  const done = () => {
    pre.removeAttribute(HIDE);
    host.remove();
  };
  let peekTimer = 0;
  const check = () => {
    const c = compareCode(code, input.value);
    if (!recorded && input.value.trim()) {
      recorded = true;
      deps.record?.(c.score === 1 && !c.extra.length && peeks === 0);
    }
    res.replaceChildren();
    if (!input.value.trim()) return res.append(el('p', 'bad', 'Type something first.'));
    if (c.score === 1 && !c.extra.length) {
      res.append(el('p', 'ok', peeks ? `All ${c.total} lines match (after ${peeks} peek${peeks === 1 ? '' : 's'}). Try it again tomorrow without peeking.` : `All ${c.total} lines match, from memory.`));
      return;
    }
    res.append(el('p', 'bad', `${c.matched} of ${c.total} lines match.`));
    if (c.extra.length) {
      res.append(el('p', 'note', 'Your lines that are not in the original:'));
      const ul = el('ul');
      for (const x of c.extra.slice(0, 8)) ul.append(el('li', '', `line ${x.line}: ${x.text}`));
      res.append(ul);
    }
    if (c.missing.length) {
      const show = el('button', '', `Show the ${c.missing.length} original line${c.missing.length === 1 ? '' : 's'} you missed`);
      show.onclick = () => {
        peeks += 1;
        const ul = el('ul');
        for (const x of c.missing.slice(0, 12)) ul.append(el('li', '', `line ${x.line}: ${x.text}`));
        show.replaceWith(ul);
      };
      res.append(el('p', 'note', `${c.missing.length} original line${c.missing.length === 1 ? ' is' : 's are'} missing or different.`), show);
    }
  };
  input.addEventListener('keydown', (e) => {
    if (e.isComposing || e.keyCode === 229) return;
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') return e.preventDefault(), check();
    if (e.key === 'Tab' && !e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey && !host.dataset.tabOut) {
      e.preventDefault();
      input.setRangeText('    ', input.selectionStart, input.selectionEnd, 'end');
      return;
    }
    if (e.key === 'Escape') host.dataset.tabOut = '1';
    else delete host.dataset.tabOut;
  });
  const btn = (label, cls, title, fn) => {
    const b = el('button', cls, label);
    b.type = 'button';
    b.title = title;
    b.onclick = fn;
    return b;
  };
  const top = el('div', 'bar top');
  top.append(el('span', 'title', `Retype from memory (${lines} line${lines === 1 ? '' : 's'})`), el('span', 'spacer'), btn('Show code and close', '', 'Bring the code back', done));
  const bottom = el('div', 'bar');
  bottom.append(
    btn('Check', 'primary', 'Compare with the original (Ctrl/⌘+Enter)', check),
    btn('Peek for 3 seconds', '', 'Shows the original briefly; counted as a peek', () => {
      peeks += 1;
      peeked.textContent = code;
      peeked.hidden = false;
      clearTimeout(peekTimer);
      peekTimer = setTimeout(() => (peeked.hidden = true), 3000);
    }),
    el('span', 'note', 'Tab indents (Esc, then Tab, leaves the box).'),
  );
  const box = el('div', 'box');
  box.setAttribute('role', 'region');
  box.setAttribute('aria-label', 'Retype this code from memory');
  box.append(top, peeked, input, bottom, res);
  root.append(box);
  pre.setAttribute(HIDE, '');
  const anchor = pre.nextElementSibling?.tagName === 'CX-RUN' ? pre.nextElementSibling : pre;
  anchor.after(host);
  input.focus();
}
