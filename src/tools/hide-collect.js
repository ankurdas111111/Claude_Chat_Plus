// ⇣ Collect leaves a request + a full-code reply in the lesson. claude.ai cannot delete single messages,
// so hide that pair from view and leave a one-line marker (Show / Hide). Claude still has it in context.
import { isSnapshotRequest } from '../prep/collect.js';
import { isTestsRequest } from '../prep/dsa.js';
import { isTaskRequest } from '../prep/sql.js';
import { h } from './dom.js';

const HIDDEN = 'data-ccp-hidden';
const MARK = 'cx-collapsed';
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

/** @typedef {'asked' | 'writing' | 'loading' | 'done'} Stage */
// The pair is hidden, so the marker is the only sign Collect is working: it names each stage.
const LABELS = {
  asked: '⇣ Collect sent. Waiting for Claude to start…',
  writing: '⇣ Collecting: Claude is writing your full code…',
  loading: '⇣ Claude finished. Loading the code into the workspace…',
  done: '⇣ Collect request and Claude\'s full code (hidden)',
};
// The C++ practice panel's "Get test cases" exchange: hidden the same way.
const TEST_LABELS = {
  asked: '⇣ Test cases asked. Waiting for Claude to start…',
  writing: '⇣ Claude is writing the test cases…',
  loading: '⇣ Claude finished. Loading the tests into C++ practice…',
  done: '⇣ Test cases for C++ practice (hidden)',
};
const TASK_LABELS = {
  asked: '⇣ SQL task asked. Waiting for Claude to start…',
  writing: '⇣ Claude is writing the SQL task…',
  loading: '⇣ Claude finished. Loading the task into SQL practice…',
  done: '⇣ SQL practice task (hidden)',
};
const KINDS = [
  { id: 'collect', match: isSnapshotRequest, labels: LABELS, count: true },
  { id: 'tests', match: isTestsRequest, labels: TEST_LABELS, count: false },
  { id: 'task', match: isTaskRequest, labels: TASK_LABELS, count: false },
];
let css = null;

/** Code lines Claude has written so far in a reply (its code blocks only). */
export const codeLines = (el) => [...(el?.querySelectorAll?.('pre') ?? [])].reduce((n, p) => n + (p.textContent ?? '').split('\n').filter((l) => l.trim()).length, 0);

/** Which stage the newest Collect is in. streaming: Claude is answering; pending: the workspace still waits for it. */
export function stageOf({ newest, hasReply, live, streaming, pending }) {
  if (!newest) return 'done';
  if (live) return 'writing';
  if (!hasReply) return streaming || pending ? 'asked' : 'done';
  return pending ? 'loading' : 'done';
}

function marker(labels) {
  /** @type {HTMLElement & { rows?: Iterable<Element>, update?: (stage: Stage, lines: number) => void, stage?: Stage }} */
  const host = document.createElement(MARK);
  const root = host.attachShadow({ mode: 'open' });
  css ??= new CSSStyleSheet();
  css.replaceSync(`:host { display: block; margin: 8px 0; font: 12.5px/1.4 system-ui, -apple-system, "Segoe UI", sans-serif; color: inherit; }
.m { display: flex; align-items: center; gap: 8px; padding: 6px 12px; border: 1px dashed rgba(127,127,127,.5); border-radius: 999px; opacity: .8; width: fit-content; max-width: 100%; }
.m.busy { border-style: solid; border-color: rgba(11,87,208,.55); opacity: 1; }
.dot { display: none; width: 8px; height: 8px; border-radius: 50%; background: #0b57d0; flex: none; }
.m.busy .dot { display: inline-block; animation: pulse 1.1s ease-in-out infinite; }
.n { opacity: .7; font-variant-numeric: tabular-nums; }
.n:empty { display: none; }
@keyframes pulse { 50% { opacity: .25; } }
@media (prefers-reduced-motion: reduce) { .m.busy .dot { animation: none; } }
button { font: inherit; color: inherit; background: transparent; border: 0; text-decoration: underline; cursor: pointer; padding: 0; }
button:focus-visible { outline: 2px solid #0b57d0; outline-offset: 2px; }`);
  root.adoptedStyleSheets = [css];
  const dot = h('span', { class: 'dot', 'aria-hidden': 'true' });
  // Only the stage is announced; the line count changes too often to read out.
  const text = h('span', { role: 'status' }, '');
  const count = h('span', { class: 'n', 'aria-hidden': 'true' }, '');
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
  const box = h('div', { class: 'm' }, dot, text, count, btn);
  root.append(box);
  host.update = (stage, lines) => {
    if (host.stage !== stage) text.textContent = labels[stage];
    host.stage = stage;
    box.classList.toggle('busy', stage !== 'done');
    count.textContent = stage === 'writing' && lines ? `${lines} line${lines === 1 ? '' : 's'} so far` : '';
  };
  return host;
}

export const isHidden = (el) => !!el.closest(`[${HIDDEN}]`);

/**
 * Run after every page update. turns: listTurns() output (page order); pending: the workspace still waits for the
 * newest Collect; waits: { tests, task } the C++ / SQL practice waits for its hidden answer. Returns true while one is still in
 * progress (the caller re-runs this to move the stage on).
 */
export function hideCollectTurns(turns, streaming, pending = false, waits = {}) {
  let busy = false;
  for (const kind of KINDS) {
    const asks = turns.map((t, i) => (t.role === 'user' && kind.match(t.el.textContent) ? i : -1)).filter((i) => i >= 0);
    const newestAsk = asks[asks.length - 1];
    const waiting = kind.id === 'collect' ? pending : !!waits[kind.id];
    for (const i of asks) {
      const t = turns[i];
      const reply = turns[i + 1]?.role === 'assistant' ? turns[i + 1] : null;
      // Only the newest reply can still be streaming; older markers always read "done".
      const live = streaming && !!reply && i + 1 === turns.length - 1;
      const newest = i === newestAsk && i >= turns.length - 2;
      const stage = stageOf({ newest, hasReply: !!reply, live, streaming, pending: waiting });
      busy ||= stage !== 'done';
      const rows = [rowOf(t.el, turns), ...(reply ? [rowOf(reply.el, turns)] : [])];
      if (rows.some((r) => shown.has(r))) continue;
      ensureStyle();
      for (const r of rows) if (!r.hasAttribute(HIDDEN)) r.setAttribute(HIDDEN, '');
      let m = /** @type {any} */ (rows[0].previousElementSibling);
      if (m?.tagName?.toLowerCase() !== MARK) {
        m = marker(kind.labels);
        rows[0].before(m);
      }
      m.update?.(stage, live && kind.count ? codeLines(reply?.el) : 0);
      m.rows = rows; // the reply row appears after the marker: Show must reveal it too
    }
  }
  return busy;
}
