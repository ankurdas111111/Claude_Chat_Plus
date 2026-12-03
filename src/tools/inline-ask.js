// Inline questions about your own code, inside the workspace: select code in the editor (or text in the
// Output panel) → Ask → Claude's answer streams into a card next to the code. The question goes to a
// separate "code helper" chat (src/background/helper.js), never to the lesson chat.
import { ASK_CHIPS, mdToHtml, replyKey, lineRange } from '../prep/helper-message.js';
import { conversationId, conversationTitle, copyText, isDarkPage } from './page.js';
import { h } from './dom.js';

const NO_REPLY_MS = 120000;

const CSS = `
/* The workspace host is pointer-events: none (only its panels take clicks); these float above it. */
.ia-fab, .ia-card { pointer-events: auto; }
.ia-fab { position: fixed; z-index: 30; display: inline-flex; align-items: center; gap: 5px; padding: 5px 10px; border-radius: 999px; border: 1px solid var(--ia-border); background: var(--ia-bg); color: var(--ia-text); font: 600 12px/1 system-ui, -apple-system, "Segoe UI", sans-serif; box-shadow: 0 4px 14px rgba(0,0,0,.18); cursor: pointer; }
.ia-fab:hover, .ia-fab:focus-visible { border-color: var(--ia-accent); color: var(--ia-accent); outline: none; }
.ia-fab kbd { font: 500 10.5px/1 ui-monospace, monospace; opacity: .65; }
.ia-card { position: fixed; z-index: 31; width: min(480px, calc(100vw - 24px)); max-height: min(62vh, 560px); display: flex; flex-direction: column; border-radius: 12px; border: 1px solid var(--ia-border); background: var(--ia-bg); color: var(--ia-text); box-shadow: 0 12px 36px rgba(0,0,0,.28); font: 13px/1.5 system-ui, -apple-system, "Segoe UI", sans-serif; animation: ia-in 140ms ease-out; }
@keyframes ia-in { from { opacity: 0; transform: translateY(4px); } }
@media (prefers-reduced-motion: reduce) { .ia-card, .ia-dot { animation: none; } }
.ia-sr { position: absolute; width: 1px; height: 1px; margin: -1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0; }
.ia-head { display: flex; align-items: center; gap: 8px; padding: 8px 10px 6px 12px; border-bottom: 1px solid var(--ia-border); cursor: grab; touch-action: none; user-select: none; }
.ia-card.ia-dragging, .ia-card.ia-dragging .ia-head { cursor: grabbing; user-select: none; }
.ia-card.ia-dragging { box-shadow: 0 18px 48px rgba(0,0,0,.36); }
.ia-head .where { flex: 1; min-width: 0; font-weight: 600; font-size: 12px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ia-head .where small { font-weight: 400; color: var(--ia-muted); }
.ia-x { border: 0; background: none; color: var(--ia-muted); font-size: 15px; line-height: 1; padding: 4px 6px; border-radius: 6px; cursor: pointer; }
.ia-x:hover { background: var(--ia-bg2); color: var(--ia-text); }
.ia-body { overflow: auto; padding: 8px 12px; display: flex; flex-direction: column; gap: 10px; }
.ia-q { align-self: flex-end; max-width: 85%; padding: 6px 10px; border-radius: 10px 10px 2px 10px; background: var(--ia-bg2); white-space: pre-wrap; overflow-wrap: anywhere; }
.ia-a { overflow-wrap: anywhere; }
.ia-a p, .ia-a ul, .ia-a ol { margin: 0 0 8px; }
.ia-a ul, .ia-a ol { padding-left: 20px; }
.ia-a h4 { margin: 10px 0 4px; font-size: 13px; }
.ia-a code { font: 12px/1.4 ui-monospace, "JetBrains Mono", Menlo, Consolas, monospace; background: var(--ia-bg2); padding: 1px 4px; border-radius: 4px; }
.ia-a pre { margin: 0 0 8px; padding: 8px 10px; border-radius: 8px; background: var(--ia-code); border: 1px solid var(--ia-border); overflow: auto; }
.ia-a pre code { background: none; padding: 0; white-space: pre; }
.ia-status { color: var(--ia-muted); font-size: 12px; display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.ia-status.err { color: var(--ia-err); }
.ia-dot { width: 6px; height: 6px; border-radius: 50%; background: var(--ia-accent); animation: ia-pulse 1s ease-in-out infinite alternate; }
@keyframes ia-pulse { to { opacity: .25; } }
.ia-chips { display: flex; flex-wrap: wrap; gap: 5px; padding: 0 12px 6px; }
.ia-chip, .ia-btn { border: 1px solid var(--ia-border); background: transparent; color: inherit; border-radius: 999px; padding: 3px 9px; font: 12px/1.4 inherit; font-family: inherit; cursor: pointer; }
.ia-chip:hover, .ia-btn:hover, .ia-chip:focus-visible, .ia-btn:focus-visible { border-color: var(--ia-accent); color: var(--ia-accent); outline: none; }
.ia-foot { display: flex; gap: 6px; padding: 8px 10px 10px; border-top: 1px solid var(--ia-border); }
.ia-foot input { flex: 1; min-width: 0; padding: 6px 10px; border-radius: 8px; border: 1px solid var(--ia-border); background: var(--ia-bg2); color: inherit; font: inherit; }
.ia-foot input:focus { outline: 2px solid var(--ia-accent); outline-offset: -1px; }
.ia-send { border: 0; border-radius: 8px; padding: 6px 12px; background: var(--ia-send); color: #fff; font: 600 12.5px/1 inherit; font-family: inherit; cursor: pointer; }
.ia-send:disabled { opacity: .5; cursor: default; }
.ia-tools { display: flex; gap: 6px; flex-wrap: wrap; }
:host { --ia-bg: #ffffff; --ia-bg2: #f2f2f4; --ia-code: #f6f6f8; --ia-text: #1d1d1f; --ia-muted: #5f6066; --ia-border: #d6d6db; --ia-accent: #c2552f; --ia-send: var(--ia-accent); --ia-err: #b42318; }
:host([data-ia-theme="dark"]) { --ia-bg: #232428; --ia-bg2: #2d2f34; --ia-code: #1a1b1e; --ia-text: #ececee; --ia-muted: #a1a3a9; --ia-border: #3a3c42; --ia-accent: #e08a6a; --ia-send: #b04a28; --ia-err: #ff8a80; }
`;

/** Put a floating element below the anchor rect, or above it when there is no room; always on screen. */
function place(node, rect, gap = 8) {
  const { width, height } = node.getBoundingClientRect();
  const below = rect.bottom + gap + height <= innerHeight;
  node.style.left = `${Math.max(12, Math.min(rect.left, innerWidth - width - 12))}px`;
  node.style.top = `${Math.min(Math.max(12, below ? rect.bottom + gap : rect.top - height - gap), Math.max(12, innerHeight - height - 12))}px`;
}

/**
 * Keep a fixed element (already given an inline left/top) fully inside the window, 12px margin. Reads the
 * inline values, not the on-screen rect, which includes the open animation's 4px offset.
 */
function keepOnScreen(node) {
  node.style.left = `${Math.max(12, Math.min(parseFloat(node.style.left), innerWidth - node.offsetWidth - 12))}px`;
  node.style.top = `${Math.max(12, Math.min(parseFloat(node.style.top), innerHeight - node.offsetHeight - 12))}px`;
}

// Where you last dragged a card to (this page only): the next card opens there instead of at the selection.
let dragged = null;

/** Drag `card` by `handle` (buttons in the handle still click); Alt+arrow keys move it 24px. */
function makeDraggable(card, handle) {
  const remember = () => (dragged = { left: card.style.left, top: card.style.top });
  handle.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || e.target.closest('button')) return;
    e.preventDefault();
    const dx = e.clientX - parseFloat(card.style.left);
    const dy = e.clientY - parseFloat(card.style.top);
    card.classList.add('ia-dragging');
    // Moves are followed on the window, not through pointer capture: capture on this shadow-DOM header
    // inside the pointer-events:none workspace host does not reliably take (seen in the e2e run), and the
    // window sees every move and release wherever the pointer goes on the page.
    const move = (ev) => {
      card.style.left = `${ev.clientX - dx}px`;
      card.style.top = `${ev.clientY - dy}px`;
      keepOnScreen(card);
    };
    const drag = new AbortController();
    const end = () => {
      drag.abort();
      card.classList.remove('ia-dragging');
      remember();
    };
    const opts = { capture: true, signal: drag.signal };
    addEventListener('pointermove', move, opts);
    addEventListener('pointerup', end, opts);
    addEventListener('pointercancel', end, opts);
    addEventListener('blur', end, opts);
  });
  card.addEventListener('keydown', (e) => {
    const step = { ArrowLeft: [-24, 0], ArrowRight: [24, 0], ArrowUp: [0, -24], ArrowDown: [0, 24] }[e.key];
    // Not inside the question box: there Alt+arrow moves the caret by word (macOS).
    if (!step || !e.altKey || e.target.closest('input')) return;
    e.preventDefault();
    card.style.left = `${parseFloat(card.style.left) + step[0]}px`;
    card.style.top = `${parseFloat(card.style.top) + step[1]}px`;
    keepOnScreen(card);
    remember();
  });
}

/**
 * host: the editor's container; output: the Output panel body; editor: the workspace editor API
 * ({ view, selection() }); file(): the open file { name, content }; language: 'java' by default;
 * dark: always use the dark card (the workspace is dark whatever the page is).
 */
export function attachInlineAsk({ host, output, editor, file, language = 'java', dark = false }) {
  const root = host.getRootNode();
  if (!(root instanceof ShadowRoot) || root.__ccpInlineAsk) return;
  root.__ccpInlineAsk = true;
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(CSS);
  root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet];
  const shell = /** @type {HTMLElement} */ (root.host);
  // `dark` forces the dark card: inside the dark workspace a white card would glare over the editor.
  const syncTheme = () => (shell.dataset.iaTheme = dark || isDarkPage() ? 'dark' : 'light');
  syncTheme();
  sweepReplies();

  let fab = null;
  const hideFab = () => {
    fab?.remove();
    fab = null;
  };

  const fromEditor = () => {
    const s = editor.selection?.();
    if (!s || !s.code.trim()) return null;
    return { kind: 'code', code: s.code, from: s.from, to: s.to, file: file()?.name ?? '' };
  };
  const fromOutput = () => {
    const sel = root.getSelection?.() ?? document.getSelection();
    const text = String(sel ?? '').trim();
    if (!text || !sel.anchorNode || !output.contains(sel.anchorNode)) return null;
    return { kind: 'output', output: text.slice(0, 4000), file: file()?.name ?? '' };
  };
  const anchorRect = (what, ev) => {
    if (what.kind === 'code' && editor.view) {
      const r = editor.view.coordsAtPos(editor.view.state.selection.main.to) ?? editor.view.coordsAtPos(editor.view.state.selection.main.head);
      if (r) return { left: r.left, top: r.top, bottom: r.bottom };
    }
    return ev ? { left: ev.clientX, top: ev.clientY, bottom: ev.clientY + 4 } : host.getBoundingClientRect();
  };

  const offer = (what, ev) => {
    hideFab();
    if (!what) return;
    const r = anchorRect(what, ev);
    fab = h('button', { type: 'button', class: 'ia-fab', title: 'Ask Claude about this (answer appears here, not in the chat)', onMousedown: (e) => e.preventDefault(), onClick: () => (hideFab(), openCard(what, r)) }, '✦ Ask', h('kbd', {}, '⌘⇧K'));
    root.append(fab);
    place(fab, r, 6);
  };

  host.addEventListener('mouseup', (e) => setTimeout(() => offer(fromEditor(), e), 0));
  host.addEventListener('keyup', (e) => e.shiftKey && setTimeout(() => offer(fromEditor()), 0));
  output.addEventListener('mouseup', (e) => setTimeout(() => offer(fromOutput(), e), 0));
  host.addEventListener('mousedown', hideFab);
  output.addEventListener('mousedown', hideFab);
  root.addEventListener('scroll', hideFab, true);
  root.addEventListener(
    'keydown',
    (/** @type {KeyboardEvent} */ e) => {
      if (e.key.toLowerCase() === 'k' && e.shiftKey && (e.metaKey || e.ctrlKey) && !e.altKey) {
        const what = fromEditor() ?? fromOutput();
        e.preventDefault();
        e.stopPropagation();
        if (what) openCard(what, anchorRect(what));
        else toastIn(host, 'Select some code (or output) first, then press ⌘/Ctrl+Shift+K.');
      } else if (e.key === 'Escape') hideFab();
    },
    true,
  );

  function openCard(what, rect) {
    syncTheme();
    root.querySelector('.ia-card')?.__close?.();
    const where = what.kind === 'code' ? what.file || 'Code' : 'Output';
    const lines = what.kind === 'output' ? what.output.split('\n').length : 0;
    const range = what.kind === 'code' ? ` ${lineRange(what.from, what.to)}` : `, ${lines} line${lines === 1 ? '' : 's'}`;
    const body = h('div', { class: 'ia-body' });
    const input = h('input', { type: 'text', placeholder: 'Ask about this code… (Enter)', 'aria-label': 'Your question about the selected code' });
    const send = h('button', { type: 'button', class: 'ia-send' }, 'Ask');
    const chips = h(
      'div',
      { class: 'ia-chips', role: 'group', 'aria-label': 'Quick questions' },
      ASK_CHIPS.map((c) => h('button', { type: 'button', class: 'ia-chip', title: c.question, onClick: () => ask(c.question, c.label) }, c.label)),
    );
    const card = h(
      'section',
      { class: 'ia-card', role: 'dialog', 'aria-label': `Ask Claude about ${where}` },
      h('div', { class: 'ia-head', title: 'Drag to move (or Alt+arrow keys)' }, h('span', { class: 'where' }, `✦ ${where}`, h('small', {}, range), h('small', {}, ' · answered here, not in your chat')), h('button', { type: 'button', class: 'ia-x', title: 'Close (Esc)', 'aria-label': 'Close', onClick: () => close() }, '✕')),
      chips,
      body,
      h('div', { class: 'ia-foot' }, input, send),
    );
    let asked = 0;
    let active = null; // the question being answered: { cancel }
    // The card opens small and grows as the answer streams in: keep it inside the window as it grows
    // (and when the window shrinks), so its bottom never runs off screen.
    const fit = () => keepOnScreen(card);
    const grow = new ResizeObserver(fit);
    const close = () => {
      active?.cancel();
      grow.disconnect();
      removeEventListener('resize', fit);
      card.remove();
      editor.focus?.();
    };
    card.__close = close;
    card.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape') close();
    });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.isComposing) {
        e.preventDefault();
        ask(input.value);
      }
    });
    send.addEventListener('click', () => ask(input.value));
    root.append(card);
    if (dragged) {
      card.style.left = dragged.left;
      card.style.top = dragged.top;
      fit();
    } else place(card, rect);
    makeDraggable(card, card.querySelector('.ia-head'));
    grow.observe(card);
    addEventListener('resize', fit);
    input.focus();

    async function ask(question, label) {
      const q = String(question ?? '').trim();
      // One question at a time (Enter as well as the button): the helper chat answers in order.
      if (active || (!q && asked)) return;
      input.value = '';
      send.disabled = true;
      chips.hidden = true;
      const lesson = conversationId();
      const fileNow = file();
      const parts = asked
        ? { question: q }
        : { ...what, question: q, fileCode: what.kind === 'output' ? (fileNow?.content ?? '').slice(0, 6000) : '' };
      asked += 1;
      body.append(h('div', { class: 'ia-q' }, label ?? (q || 'Explain this.')));
      const answer = h('div', { class: 'ia-a', 'aria-busy': 'true' });
      const status = h('div', { class: 'ia-status', role: 'status' }, h('span', { class: 'ia-dot', 'aria-hidden': 'true' }), 'Asking Claude in your code-helper chat…');
      body.append(answer, status);
      body.scrollTop = body.scrollHeight;
      const id = crypto.randomUUID();
      const key = replyKey(id);
      let done = false;
      let timer = null;
      // A watchdog for progress, not a deadline: long answers keep it alive while they stream.
      const arm = () => {
        clearTimeout(timer);
        timer = setTimeout(() => finish('No reply for 2 minutes. Claude may be busy or the helper window was closed.'), NO_REPLY_MS);
      };
      const stop = () => {
        done = true;
        clearTimeout(timer);
        chrome.storage.onChanged.removeListener(onChange);
        chrome.storage.local.remove(key).catch(() => {});
        if (active?.id === id) active = null;
      };
      const onChange = (changes, area) => {
        if (area !== 'local' || !changes[key]?.newValue) return;
        const r = changes[key].newValue;
        if (r.error) return finish(r.error);
        arm();
        answer.innerHTML = mdToHtml(r.markdown ?? ''); // escaped by mdToHtml: only its own tags reach the DOM
        body.scrollTop = body.scrollHeight;
        if (r.done) finish();
      };
      const finish = (error) => {
        if (done) return;
        stop();
        send.disabled = false;
        answer.removeAttribute('aria-busy');
        status.className = `ia-status${error ? ' err' : ''}`;
        if (error) status.setAttribute('role', 'alert');
        const note = h('span', {}, error ? `${error} ` : '');
        // replaceChildren (unlike h) would print a null child as the text "null".
        status.replaceChildren(
          ...(error ? [] : [h('span', { class: 'ia-sr' }, 'Answer ready. ')]),
          note,
          h(
            'span',
            { class: 'ia-tools' },
            !error && h('button', { type: 'button', class: 'ia-btn', onClick: async () => (note.textContent = (await copyText(answer.innerText)) ? 'Copied. ' : 'Copy failed. ') }, 'Copy answer'),
            h('button', { type: 'button', class: 'ia-btn', title: 'Open the full helper conversation', onClick: () => chrome.runtime.sendMessage({ type: 'helper:show', lesson }).catch(() => {}) }, 'Show helper chat'),
          ),
        );
        if (!error) input.placeholder = 'Follow-up question… (Enter)';
        input.focus();
      };
      chrome.storage.onChanged.addListener(onChange);
      active = { id, cancel: stop };
      let res;
      try {
        res = await chrome.runtime.sendMessage({
          type: 'helper:ask',
          id,
          lesson,
          title: conversationTitle(),
          language,
          parts,
        });
      } catch (e) {
        res = { ok: false, error: e.message };
      }
      if (!res?.ok) return finish(res?.error ?? 'Could not reach the helper chat.');
      if (done) return;
      status.lastChild.textContent = res.first ? 'Opened your code-helper chat (minimised window). Claude is answering…' : 'Claude is answering…';
      arm();
    }
  }

}

/** Reply entries nobody is reading any more (card closed, tab gone, answer finished after a timeout). */
async function sweepReplies() {
  try {
    /** @type {Record<string, any>} */
    const all = await chrome.storage.local.get(null);
    const old = Object.keys(all).filter((k) => k.startsWith(replyKey('')) && !(Date.now() - (all[k]?.at ?? 0) < 10 * 60 * 1000));
    if (old.length) await chrome.storage.local.remove(old);
  } catch {}
}

function toastIn(host, text) {
  const t = h('div', { class: 'ia-fab', role: 'status', style: 'cursor:default' }, text);
  host.getRootNode().append(t);
  const r = host.getBoundingClientRect();
  t.style.left = `${r.left + 12}px`;
  t.style.top = `${r.top + 12}px`;
  setTimeout(() => t.remove(), 2600);
}
