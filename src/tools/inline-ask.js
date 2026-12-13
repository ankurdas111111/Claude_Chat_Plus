// Inline questions about your own code, inside the workspace: select code in the editor (or text in the
// Output panel) → Ask → Claude's answer streams into a card next to the code. The question goes to a
// separate "code helper" chat (src/background/helper.js), never to the lesson chat.
import { ASK_CHIPS, mdToHtml, replyKey, lineRange } from '../prep/helper-message.js';
import { conversationId, conversationTitle, copyText, isDarkPage } from './page.js';
import { h } from './dom.js';
import { plainError } from '../prep/side-transport.js';
import { askBackground } from './side-ask.js';

const POLL_MS = 5000; // how often a waiting card asks the helper chat how its question is doing
const MISSES = 6; // that many polls in a row without contact (30 s) = say so; no other time limit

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
.ia-sep { padding-top: 8px; border-top: 1px dashed var(--ia-border); color: var(--ia-muted); font-size: 11.5px; }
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
.ia-more { border-color: var(--ia-accent); color: var(--ia-accent); }
.ia-fold { margin: 0 0 8px; border: 1px dashed var(--ia-border); border-radius: 8px; padding: 4px 8px; }
.ia-fold > summary { cursor: pointer; color: var(--ia-muted); font-size: 12px; }
.ia-fold[open] > summary { margin-bottom: 6px; }
:host { --ia-bg: #ffffff; --ia-bg2: #f2f2f4; --ia-code: #f6f6f8; --ia-text: #1d1d1f; --ia-muted: #5f6066; --ia-border: #d6d6db; --ia-accent: #c2552f; --ia-send: var(--ia-accent); --ia-err: #b42318; }
:host([data-ia-theme="dark"]) { --ia-bg: #232428; --ia-bg2: #2d2f34; --ia-code: #1a1b1e; --ia-text: #ececee; --ia-muted: #a1a3a9; --ia-border: #3a3c42; --ia-accent: #e08a6a; --ia-send: #b04a28; --ia-err: #ff8a80; }
`;

/** Put a floating element below the anchor rect, or above it when there is no room; always on screen. Returns below. */
function place(node, rect, gap = 8) {
  const { width, height } = node.getBoundingClientRect();
  const below = rect.bottom + gap + height <= innerHeight;
  node.style.left = `${Math.max(12, Math.min(rect.left, innerWidth - width - 12))}px`;
  node.style.top = `${Math.min(Math.max(12, below ? rect.bottom + gap : rect.top - height - gap), Math.max(12, innerHeight - height - 12))}px`;
  return below;
}

/**
 * Keep a fixed element (already given an inline left/top) fully inside the window, 12px margin. Reads the
 * inline values, not the on-screen rect, which includes the open animation's 4px offset.
 */
function keepOnScreen(node) {
  node.style.left = `${Math.max(12, Math.min(parseFloat(node.style.left), innerWidth - node.offsetWidth - 12))}px`;
  node.style.top = `${Math.max(12, Math.min(parseFloat(node.style.top), innerHeight - node.offsetHeight - 12))}px`;
}

/**
 * A hint stays a hint: code blocks in the answer are folded behind "Show code" (the model adds code even when
 * asked not to: CS50 duck, CodeHelp). `html` comes from mdToHtml, so every <pre> in it is one of its own.
 */
const foldCode = (html) => html.replace(/<pre/g, '<details class="ia-fold"><summary>Show code (gives part of the answer away)</summary><pre').replace(/<\/pre>/g, '</pre></details>');

// Where you last dragged a card to (this page only): the next card opens there instead of at the selection.
let dragged = null;

/** Drag `card` by `handle` (buttons in the handle still click); Alt+arrow keys move it 24px. */
function makeDraggable(card, handle) {
  const remember = () => {
    dragged = { left: card.style.left, top: card.style.top };
    card.__moved?.();
  };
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
 * Returns { askAbout } for the workspace's own buttons (compiler errors, crashes, failing tests), or null.
 */
export function attachInlineAsk({ host, output, editor, file, language = 'java', dark = false }) {
  const root = host.getRootNode();
  if (!(root instanceof ShadowRoot)) return null;
  if (root.__ccpInlineAsk) return root.__ccpInlineAsk;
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

  /** "Main.java" + " lines 1–5" for code, "Output" + ", 3 lines" for program output, "Dog.java" + " line 6 · compiler error". */
  const label = (what) => {
    if (what.kind === 'problem') return { where: what.file || 'Your program', range: `${what.line ? ` line ${what.line}` : ''} · ${what.tag || 'error'}` };
    const lines = what.kind === 'output' ? what.output.split('\n').length : 0;
    return { where: what.kind === 'code' ? what.file || 'Code' : 'Output', range: what.kind === 'code' ? ` ${lineRange(what.from, what.to)}` : `, ${lines} line${lines === 1 ? '' : 's'}` };
  };

  const placeholder = (what) => (what.kind === 'problem' ? 'Ask about this error… (Enter)' : 'Ask about this code… (Enter)');

  /**
   * Open the card (or point the open one at `what`); returns it. anchored: opened from what it is about (an
   * error row), so it goes beside that even when you dragged an earlier card elsewhere.
   */
  function openCard(what, rect, anchored = false) {
    syncTheme();
    // A card is already open: it takes the new selection and keeps its questions and answers (one still being
    // written goes on), instead of being replaced by an empty card.
    const open = root.querySelector('.ia-card');
    if (open?.__retarget) {
      open.__retarget(what);
      return open;
    }
    const { where, range } = label(what);
    const body = h('div', { class: 'ia-body' });
    const input = h('input', { type: 'text', placeholder: placeholder(what), 'aria-label': 'Your question about the selected code' });
    const send = h('button', { type: 'button', class: 'ia-send' }, 'Ask');
    const chips = h(
      'div',
      { class: 'ia-chips', role: 'group', 'aria-label': 'Quick questions' },
      ASK_CHIPS.map((c) => h('button', { type: 'button', class: 'ia-chip', title: c.question, onClick: () => ask(c.question, c.label, { hideCode: !!c.hideCode }) }, c.label)),
    );
    const whereParts = (l) => [`✦ ${l.where}`, h('small', {}, l.range), h('small', {}, ' · answered here, not in your chat')];
    const whereEl = h('span', { class: 'where' }, ...whereParts({ where, range }));
    const card = h(
      'section',
      { class: 'ia-card', role: 'dialog', 'aria-label': `Ask Claude about ${where}` },
      h('div', { class: 'ia-head', title: 'Drag to move (or Alt+arrow keys)' }, whereEl, h('button', { type: 'button', class: 'ia-x', title: 'Close (Esc)', 'aria-label': 'Close', onClick: () => close() }, '✕')),
      chips,
      body,
      h('div', { class: 'ia-foot' }, input, send),
    );
    let asked = 0;
    let contextSent = false; // the selected code (or output) went with a question already
    let active = null; // the question being answered: { cancel }
    let queued = null; // [question, label, note, opts] asked from a workspace button while an answer was still coming
    card.__retarget = (next) => {
      // The same error or code again (a second chip on one compiler error): the helper chat already has it.
      if (JSON.stringify(next) === JSON.stringify(what)) return;
      what = next;
      contextSent = false;
      // The help ladder offered under an earlier answer was about the old error or code: it would ask about this one.
      body.querySelectorAll('.ia-more').forEach((b) => b.remove());
      const l = label(next);
      whereEl.replaceChildren(...whereParts(l));
      card.setAttribute('aria-label', `Ask Claude about ${l.where}`);
      if (asked) {
        body.append(h('div', { class: 'ia-sep', role: 'note' }, `Now about ${l.where}${l.range}`));
        body.scrollTop = body.scrollHeight;
      }
      chips.hidden = !!active;
      input.placeholder = placeholder(next);
      fit();
      input.focus();
    };
    // A workspace button's question: asked now, or right after the answer being written (the helper chat
    // answers one at a time). A newer one replaces a question still waiting.
    card.__ask = (question, label, opts) => {
      if (!active) return ask(question, label, opts);
      queued?.[2].remove();
      const note = h('div', { class: 'ia-sep', role: 'note' }, `Next: ${label ?? question} (asked when this answer is done)`);
      body.append(note);
      body.scrollTop = body.scrollHeight;
      queued = [question, label, note, opts];
      return undefined;
    };
    // The card opens small and grows as the answer streams in: keep it inside the window as it grows
    // (and when the window shrinks), so its bottom never runs off screen. A card opened above what it is about
    // (an error in the bottom panel, code near the window's foot) grows upward, so it never covers it.
    let bottomAt = null;
    card.__moved = () => (bottomAt = null);
    const fit = () => {
      if (bottomAt != null) card.style.top = `${bottomAt - card.offsetHeight}px`;
      keepOnScreen(card);
    };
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
    if (dragged && !anchored) {
      card.style.left = dragged.left;
      card.style.top = dragged.top;
      fit();
    } else if (!place(card, rect)) bottomAt = parseFloat(card.style.top) + card.offsetHeight;
    makeDraggable(card, card.querySelector('.ia-head'));
    grow.observe(card);
    addEventListener('resize', fit);
    input.focus();

    /**
     * opts.hideCode folds code in the answer; opts.more: the next steps of a help ladder ({ question, label,
     * help, hideCode, next }: next = a follow-up rather than more help), offered one at a time after the
     * answer; opts.onHelp: called when a step that gives part
     * of the answer away is asked from here.
     */
    async function ask(question, label, opts = {}) {
      const q = String(question ?? '').trim();
      // One question at a time (Enter as well as the button): the helper chat answers in order. An empty
      // question means "explain this", which needs the selection to go with it.
      if (active || (!q && contextSent)) return;
      input.value = '';
      send.disabled = true;
      chips.hidden = true;
      const lesson = conversationId();
      const fileNow = file();
      const parts = contextSent
        ? { question: q }
        : { ...what, question: q, fileCode: what.kind === 'output' ? (fileNow?.content ?? '').slice(0, 6000) : '' };
      asked += 1;
      contextSent = true;
      if (opts.countHelp) opts.onHelp?.();
      body.append(h('div', { class: 'ia-q' }, label ?? (q || 'Explain this.')));
      const answer = h('div', { class: 'ia-a', 'aria-busy': 'true' });
      const status = h('div', { class: 'ia-status', role: 'status' }, h('span', { class: 'ia-dot', 'aria-hidden': 'true' }), 'Asking Claude in your code-helper chat…');
      body.append(answer, status);
      body.scrollTop = body.scrollHeight;
      const id = crypto.randomUUID();
      const key = replyKey(id);
      let done = false;
      let timer = null;
      let misses = 0;
      const askedAt = Date.now();
      // No deadline: the card waits as long as Claude takes, and asks the helper chat every few seconds how the
      // question is doing (that also wakes a background tab the browser slows down). It says so only when the
      // helper tab is closed or cannot be reached.
      const pollOnce = async () => {
        if (done) return;
        let r;
        try {
          r = await chrome.runtime.sendMessage({ type: 'helper:poll', id, lesson, since: askedAt });
        } catch {
          r = null;
        }
        if (done) return;
        const state = r?.state ?? 'unreachable';
        if (state === 'gone') return finish('The code-helper chat tab was closed, so its answer cannot come back. Ask again to reopen it.');
        misses = state === 'unreachable' || state === 'unknown' ? misses + 1 : 0;
        if (misses >= MISSES) {
          return finish(
            state === 'unknown'
              ? "The code-helper chat no longer has this question (its page reloaded). Show helper chat to see Claude's answer there, or ask again."
              : "Can't reach the code-helper chat tab. Show helper chat to read the answer there.",
          );
        }
        const min = Math.floor((Date.now() - askedAt) / 60000);
        if (!answer.textContent) status.lastChild.textContent = `Claude is answering…${min ? ` (${min} min so far)` : ''}`;
        timer = setTimeout(pollOnce, POLL_MS);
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
        const html = mdToHtml(r.markdown ?? ''); // escaped by mdToHtml: only its own tags reach the DOM
        // A "Show code" fold opened while the answer streams stays open when the answer is redrawn.
        const open = [...answer.querySelectorAll('details.ia-fold')].map((d) => /** @type {HTMLDetailsElement} */ (d).open);
        answer.innerHTML = opts.hideCode ? foldCode(html) : html;
        answer.querySelectorAll('details.ia-fold').forEach((d, i) => open[i] && (/** @type {HTMLDetailsElement} */ (d).open = true));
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
            // The next step of a help ladder: one button, so going further is a choice and not the default.
            !error &&
              (opts.more?.length ?? 0) > 0 &&
              h(
                'button',
                {
                  type: 'button',
                  class: 'ia-btn ia-more',
                  title: opts.more[0].question,
                  onClick: (e) => {
                    const [step, ...rest] = opts.more;
                    e.currentTarget.remove();
                    // Counted when it is actually asked: a step still waiting can be replaced by a newer question.
                    card.__ask(step.question, step.label, { hideCode: step.hideCode, more: rest, onHelp: opts.onHelp, countHelp: !!step.help });
                  },
                },
                `${opts.more[0].next ? 'Next' : 'More help'}: ${opts.more[0].label} →`,
              ),
            !error && h('button', { type: 'button', class: 'ia-btn', onClick: async () => (note.textContent = (await copyText(answer.innerText)) ? 'Copied. ' : 'Copy failed. ') }, 'Copy answer'),
            h('button', { type: 'button', class: 'ia-btn', title: 'Open the full helper conversation', onClick: () => chrome.runtime.sendMessage({ type: 'helper:show', lesson }).catch(() => {}) }, 'Show helper chat'),
          ),
        );
        if (!error) input.placeholder = 'Follow-up question… (Enter)';
        input.focus();
        if (queued) {
          const [q, l, n, o] = queued;
          queued = null;
          n.remove();
          ask(q, l, o);
        }
      };
      chrome.storage.onChanged.addListener(onChange);
      active = { id, cancel: stop };
      let res;
      try {
        res = await askBackground({ type: 'helper:ask', id, lesson, title: conversationTitle(), language, parts });
      } catch (e) {
        res = { ok: false, error: plainError(e, 'code-helper chat') };
      }
      if (!res?.ok) return finish(plainError(res?.error ?? 'Could not reach the code-helper chat.', 'code-helper chat'));
      if (done) return;
      status.lastChild.textContent = res.first ? 'Opened your code-helper chat in a background tab. Claude is answering…' : 'Claude is answering…';
      timer = setTimeout(pollOnce, POLL_MS);
    }
    return card;
  }

  const api = {
    /**
     * A workspace button (Explain simply, Smallest fix… on a compiler error, a crash or a failing test): ask in
     * the code-helper chat, answer in the card by the button, never in the lesson chat.
     * @param {{ kind: 'problem', tag?: string, lead?: string, file?: string, line?: number, problem: string, code?: string, files?: { name: string, content: string }[] }} what
     * @param {{ question: string, label?: string, hideCode?: boolean, more?: any[], onHelp?: () => void }} q
     * @param {Element} [anchor] what it is about (the error row): the card opens beside it
     */
    askAbout(what, { question, label: chip, ...opts }, anchor) {
      hideFab();
      const r = (anchor ?? host).getBoundingClientRect();
      openCard(what, { left: r.left, top: r.top, bottom: r.bottom }, true).__ask(question, chip, opts);
    },
  };
  root.__ccpInlineAsk = api;
  return api;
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
