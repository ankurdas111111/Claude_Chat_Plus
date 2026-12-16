// C++ practice: a panel docked to the right of the chat (the chat moves over, nothing is covered). You read the
// problem in the chat; the panel is for writing the C++ solution, running the sample tests and your own cases,
// and submitting to Claude. "Get test cases" asks Claude for the problem's tests and a starter in a ```dsa-problem
// block; that exchange is hidden like a Collect (hide-collect.js). Submit sends the code for a review that
// teaches; the mistakes its ```dsa-review block names go to the review notebook and can be recorded in the plan.
import { h, store } from './dom.js';
import { CSS } from './style.js';
import { isDarkPage, conversationId, isStreaming, assistantTurns } from './page.js';
import { keyText, trackElapsed } from './ux.js';
import { addDsaMistakes } from './learn.js';
import { PLAN_KEY, loadPlan, recordSession } from '../prep/plan.js';
import * as D from '../prep/dsa.js';

const FILE = 'main.cpp';
const RUN_KEYS = keyText('Mod', 'Shift', 'Enter');
const SUBMIT_KEYS = keyText('Mod', 'Enter');
const STATUS = { passed: 'Passed', wrong: 'Wrong answer', error: 'Runtime error', timeout: 'Time limit exceeded', skipped: 'Not run', ran: 'Ran' };
const MIN_W = 420;
const widthFor = (w) => Math.max(MIN_W, Math.min(w || Math.round(window.innerWidth * 0.46), window.innerWidth - 360));

const DSA_CSS = `
.dsa { position: fixed; top: 0; right: 0; bottom: 0; width: var(--dsa-w, 560px); z-index: 2147483001; display: flex; flex-direction: column; background: var(--bg); color: var(--text); font: 13px/1.5 var(--sans); border-left: 1px solid var(--border); box-shadow: var(--shadow); }
.grip { position: absolute; left: -4px; top: 0; bottom: 0; width: 8px; cursor: col-resize; z-index: 3; }
.grip:hover, .grip:focus-visible { background: color-mix(in srgb, var(--accent) 35%, transparent); outline: none; }
.d-head { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; padding: 8px 12px; border-bottom: 1px solid var(--border); background: var(--bg-2); }
.d-head h2 { margin: 0 4px 0 0; font-size: 13.5px; font-weight: 650; white-space: nowrap; }
.d-head select { max-width: 220px; }
.spacer { flex: 1; }
.btn { display: inline-flex; align-items: center; gap: 6px; min-height: 30px; padding: 4px 10px; border: 1px solid var(--border); border-radius: 8px; background: var(--bg); cursor: pointer; font-size: 12.5px; white-space: nowrap; }
.btn:hover:not(:disabled) { border-color: var(--accent); }
.btn:disabled { opacity: .5; cursor: default; }
.btn.primary { background: var(--accent); border-color: var(--accent); color: var(--on-accent); font-weight: 600; }
.btn.primary:hover:not(:disabled) { background: var(--accent-2); }
.btn.ghost { border-color: transparent; background: transparent; }
.x { border: 0; background: none; width: 30px; height: 30px; border-radius: 8px; cursor: pointer; font-size: 15px; color: var(--muted); }
.x:hover { background: var(--bg-3); color: var(--text); }
.link { border: 0; background: none; padding: 0; color: var(--accent-text); text-decoration: underline; cursor: pointer; font-size: inherit; }
kbd { font: 11px/1 ui-monospace, monospace; padding: 2px 4px; border: 1px solid var(--border); border-radius: 4px; background: var(--bg-2); color: var(--muted); }
.btn.primary kbd { background: transparent; color: inherit; border-color: color-mix(in srgb, currentColor 40%, transparent); }
select, input[type=text], textarea { border: 1px solid var(--border); border-radius: 8px; background: var(--bg); padding: 4px 8px; min-height: 30px; }
textarea { width: 100%; font: 12.5px/1.45 ui-monospace, "JetBrains Mono", monospace; resize: vertical; }
.d-form { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; padding: 10px 12px; border-bottom: 1px solid var(--border); background: var(--bg-2); }
.d-form label { display: inline-flex; align-items: center; gap: 6px; }
.d-edbar { display: flex; align-items: center; gap: 8px; padding: 6px 12px; border-bottom: 1px solid var(--border); min-height: 40px; flex-wrap: wrap; }
.d-edbar .name { font-weight: 650; }
.diff { font-weight: 600; font-size: 12px; }
.diff.Easy { color: var(--ok); } .diff.Medium { color: var(--warn); } .diff.Hard { color: var(--error); }
.chip { display: inline-block; padding: 1px 8px; border-radius: 999px; background: var(--bg-3); font-size: 11.5px; }
.muted { color: var(--muted); }
.small { font-size: 12px; }
.d-editor { flex: 1 1 50%; min-height: 120px; overflow: hidden; display: flex; }
.d-editor > * { flex: 1; min-width: 0; }
.d-editor .cm-editor { height: 100%; outline: none; }
.d-editor .cm-scroller { font-family: ui-monospace, "JetBrains Mono", monospace; line-height: 1.6; }
.d-editor .cm-gutters, .d-editor .cm-content { line-height: 1.6; }
.d-console { flex: 1 1 42%; min-height: 160px; display: flex; flex-direction: column; border-top: 1px solid var(--border); }
.tabs { display: flex; flex: none; gap: 2px; padding: 0 8px; border-bottom: 1px solid var(--border); }
.tabs button { border: 0; background: none; padding: 7px 9px; cursor: pointer; color: var(--muted); border-bottom: 2px solid transparent; font-size: 12.5px; }
.tabs button[aria-selected="true"] { color: var(--text); border-bottom-color: var(--accent); font-weight: 600; }
.scroll { flex: 1; overflow: auto; min-height: 0; padding: 10px 12px; }
.d-foot { display: flex; align-items: center; gap: 8px; padding: 8px 12px; border-top: 1px solid var(--border); background: var(--bg-2); flex-wrap: wrap; }
.cases { display: flex; gap: 6px; flex-wrap: wrap; margin-bottom: 10px; }
.cases button { border: 1px solid var(--border); background: var(--bg); border-radius: 8px; padding: 3px 10px; cursor: pointer; font-size: 12px; }
.cases button[aria-pressed="true"] { border-color: var(--accent); background: var(--bg-3); font-weight: 600; }
.cases button.passed { color: var(--ok); } .cases button.bad { color: var(--error); }
pre.io { background: var(--bg-2); border: 1px solid var(--border); border-radius: 8px; padding: 6px 10px; overflow: auto; font: 12.5px/1.45 ui-monospace, "JetBrains Mono", monospace; white-space: pre-wrap; margin: 2px 0 8px; max-height: 160px; }
.lbl { display: block; font-size: 11.5px; color: var(--muted); font-weight: 600; }
.verdict { font-size: 14.5px; font-weight: 650; margin: 0 0 8px; }
.verdict.ok { color: var(--ok); } .verdict.bad { color: var(--error); }
.diag { display: block; width: 100%; text-align: left; border: 0; background: var(--bg-2); border-radius: 6px; padding: 6px 8px; margin: 0 0 6px; cursor: pointer; font: 12px/1.45 ui-monospace, monospace; color: var(--error); white-space: pre-wrap; }
.empty { max-width: 380px; margin: 32px auto; text-align: center; padding: 0 12px; }
.empty p { color: var(--muted); }
.empty .row { display: flex; gap: 8px; justify-content: center; flex-wrap: wrap; margin-top: 12px; }
.card { border: 1px solid var(--border); border-radius: 10px; padding: 8px 10px; margin: 0 0 8px; background: var(--bg); }
.card h4 { margin: 0 0 4px; font-size: 13px; }
.card.chat { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; justify-content: space-between; margin: 8px 0; color: var(--text); font: 13px/1.5 var(--sans); background: var(--bg-2); }
.card ul { margin: 6px 0 0; padding-left: 18px; }
.busy { display: inline-flex; align-items: center; gap: 6px; color: var(--muted); font-size: 12px; }
.pulse { display: inline-block; width: 8px; height: 8px; border-radius: 50%; background: var(--accent); animation: pulse 1.1s ease-in-out infinite; }
@keyframes pulse { 50% { opacity: .25; } }
@media (prefers-reduced-motion: reduce) { .pulse { animation: none; } }
.confirm { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; padding: 8px 10px; border: 1px solid var(--warn); border-radius: 8px; margin-bottom: 8px; }
.d-toast { position: absolute; left: 12px; right: 12px; bottom: 60px; z-index: 2; display: flex; gap: 10px; align-items: center; padding: 10px 12px; border-radius: 10px; background: var(--text); color: var(--bg); box-shadow: var(--shadow); }
.d-toast.error { background: var(--error); color: #fff; }
`;

let sheets = null;
const styleSheets = () => {
  if (sheets) return sheets;
  const a = new CSSStyleSheet();
  // Only the colour tokens and resets: the tools panel's class rules (.tabs, .card, .btn…) are not for this panel.
  a.replaceSync(CSS.split('.fab {')[0]);
  const b = new CSSStyleSheet();
  b.replaceSync(DSA_CSS);
  return (sheets = [a, b]);
};

/** Make room for the panel: the page's body narrows by its width (as the workspace does). 0 = undock. */
function dockPage(width) {
  const root = document.documentElement;
  if (!document.getElementById('ccp-dsa-dock')) {
    const s = document.createElement('style');
    s.id = 'ccp-dsa-dock';
    s.textContent = 'html[data-ccp-dsa] body { margin-right: var(--ccp-dsa-w, 0px) !important; } [data-ccp-dsa-block] { display: none !important; }';
    (document.head ?? root).append(s);
  }
  if (!width || window.innerWidth <= 760) return root.removeAttribute('data-ccp-dsa');
  root.style.setProperty('--ccp-dsa-w', `${width}px`);
  root.setAttribute('data-ccp-dsa', '');
}

/** The block around a code element as claude.ai draws it (label + Copy + <pre>), but never the whole message. */
function blockOf(code) {
  let el = code.closest('pre') ?? code;
  const len = (code.textContent ?? '').length;
  for (let p = el.parentElement; p && !p.matches('[data-testid="user-message"], .font-claude-response, [data-is-streaming]'); p = p.parentElement) {
    if ((p.textContent ?? '').length - len > 80) break;
    el = p;
  }
  return el;
}

export class DsaPractice {
  /**
   * @param {any} api the content script's api: insert, send, runner, createEditor, workspace
   * @param {{ toast: (text: string, tone?: string, float?: boolean, action?: any) => void, openReview: () => void, askDoubt: (d: { quote: string, question: string }) => void }} actions
   */
  constructor(api, actions) {
    this.api = api;
    this.actions = actions;
    this.state = D.emptyDsa();
    this.loaded = false;
    this.consoleTab = 'cases';
    this.caseIdx = 0;
    /** @type {any} last run of the current code: { code, verdicts, summary, compile } */
    this.last = null;
    this.running = false;
    this.form = null; // 'problem' | 'doubt' | null
    this.ask = { topic: '', difficulty: 'Medium' };
    this.decorated = new WeakSet();
    this.saveTimer = 0;
    this.width = 0;
    /** @type {HTMLElement | null} */
    this.host = null;
  }

  get isOpen() {
    return !!this.host && !this.host.hidden;
  }

  /** A message: inside the panel while it is open (it covers the page's toasts there), else the chat tools' toast. */
  say(text, tone = 'ok', action = null) {
    if (!this.isOpen) return this.actions.toast(text, tone, true, action);
    const el = this.ui.toast;
    el.className = `d-toast ${tone}`;
    el.replaceChildren(text, action ? h('button', { type: 'button', class: 'btn', onClick: () => ((el.hidden = true), action.run()) }, action.label) : '');
    el.hidden = false;
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => (el.hidden = true), action ? 9000 : 6000);
  }

  async load() {
    try {
      this.state = D.normalizeDsa(await store.read(D.DSA_KEY, null));
      this.width = this.state.width ?? 0;
      this.loaded = true;
    } catch {
      this.say('Could not read your C++ practice: browser storage is unavailable.', 'error');
    }
  }

  /** Read-modify-write, so another claude.ai tab's changes are kept. */
  async update(fn) {
    let cur = this.state;
    try {
      cur = D.normalizeDsa(await store.read(D.DSA_KEY, null));
    } catch {
      /* keep what is in memory */
    }
    const next = fn(cur);
    this.state = next;
    if (!(await store.set(D.DSA_KEY, next))) this.say('Not saved: browser storage is unavailable or full.', 'error');
    return next;
  }

  problem() {
    return this.state.current ? this.state.problems[this.state.current] : null;
  }

  // ---------- open / close ----------

  async toggle() {
    return this.isOpen ? this.close() : this.open();
  }

  async open() {
    if (!this.loaded) await this.load();
    if (!this.host) this.build();
    // One panel on the right at a time: the code workspace steps aside.
    const ws = this.api.workspace;
    if (ws?.panel && !ws.panel.hidden) ws.togglePanel?.();
    this.host.dataset.theme = isDarkPage() ? 'dark' : 'light';
    this.host.hidden = false;
    this.applyWidth();
    this.opener = document.activeElement;
    this.render();
    this.editor?.view?.requestMeasure(); // it was measured while hidden
    const p = this.problem();
    if (p && !D.workOf(this.state, p.id).startedAt) await this.update((s) => D.setWork(s, p.id, { startedAt: Date.now() }));
    (p ? this.editor?.view : this.root.querySelector('.empty .btn'))?.focus();
  }

  close() {
    if (!this.host) return;
    this.flushCode();
    this.host.hidden = true;
    dockPage(0);
    /** @type {any} */ (this.opener)?.focus?.();
  }

  applyWidth() {
    const w = widthFor(this.width);
    this.host.style.setProperty('--dsa-w', `${w}px`);
    dockPage(w);
  }

  build() {
    this.host = document.createElement('cx-dsa');
    this.host.id = 'ccp-dsa-host';
    this.host.hidden = true;
    const root = this.host.attachShadow({ mode: 'open' });
    root.adoptedStyleSheets = styleSheets();
    // claude.ai sends typing to its own message box: keep keys inside this panel.
    for (const t of ['keydown', 'keypress', 'keyup']) this.host.addEventListener(t, (e) => e.stopPropagation());
    this.host.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !e.defaultPrevented) {
        e.preventDefault();
        if (this.form) this.setForm(null);
        else this.close();
      }
    });
    this.root = root;
    const grip = h('div', { class: 'grip', role: 'separator', 'aria-orientation': 'vertical', 'aria-label': 'Resize C++ practice (arrow keys)', tabindex: '0' });
    this.bindGrip(grip);
    this.ui = {
      pick: h('select', { 'aria-label': 'Problem', onChange: (e) => this.select(e.target.value) }),
      form: h('div', { class: 'd-form', hidden: true }),
      edbar: h('div', { class: 'd-edbar' }),
      edHost: h('div', { class: 'd-editor' }),
      empty: h('div', { class: 'scroll' }),
      console: h('div', { class: 'd-console' }),
      toast: h('div', { class: 'd-toast', role: 'status', hidden: true }),
    };
    const head = h(
      'header',
      { class: 'd-head' },
      h('h2', { id: 'dsa-title' }, 'C++ practice'),
      this.ui.pick,
      h('span', { class: 'spacer' }),
      h('button', { type: 'button', class: 'btn', title: "Ask Claude for this chat's problem: its sample tests and a starter (hidden from the chat, like Collect)", onClick: () => this.requestTests() }, '⇣ Get test cases'),
      h('button', { type: 'button', class: 'btn', onClick: () => this.setForm(this.form === 'problem' ? null : 'problem') }, 'New problem'),
      h('button', { type: 'button', class: 'btn', onClick: () => this.setForm(this.form === 'doubt' ? null : 'doubt') }, 'Doubt'),
      h('button', { type: 'button', class: 'x', 'aria-label': 'Close C++ practice', title: 'Close (Esc)', onClick: () => this.close() }, '✕'),
    );
    root.append(h('aside', { class: 'dsa', role: 'complementary', 'aria-labelledby': 'dsa-title' }, grip, head, this.ui.form, this.ui.edbar, this.ui.empty, this.ui.edHost, this.ui.console, this.ui.toast));
    this.editor = this.api.createEditor?.({
      parent: this.ui.edHost,
      fontSize: 14,
      folding: true,
      wrap: false,
      suggest: false,
      callbacks: {
        onRun: () => this.runTests(),
        onSubmit: () => this.submit(),
        onSave: () => this.flushCode(),
        onChange: () => this.codeChanged(),
      },
    });
    window.addEventListener('resize', () => this.isOpen && this.applyWidth(), { passive: true });
    document.body.append(this.host);
  }

  bindGrip(grip) {
    const set = (w) => {
      this.width = widthFor(w);
      this.applyWidth();
    };
    const save = () => this.update((s) => ({ ...s, width: this.width }));
    grip.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      grip.setPointerCapture(e.pointerId);
      const move = (ev) => set(window.innerWidth - ev.clientX);
      const up = () => (grip.removeEventListener('pointermove', move), grip.removeEventListener('pointerup', up), save());
      grip.addEventListener('pointermove', move);
      grip.addEventListener('pointerup', up);
    });
    grip.addEventListener('keydown', (e) => {
      const d = { ArrowLeft: 32, ArrowRight: -32 }[e.key];
      if (!d) return;
      e.preventDefault();
      set(widthFor(this.width) + d);
      save();
    });
  }

  // ---------- rendering ----------

  render() {
    if (!this.host) return;
    const p = this.problem();
    const ids = this.state.order.filter((id) => this.state.problems[id]);
    this.ui.pick.replaceChildren(...(ids.length ? [] : [new Option('No problem yet', '')]), ...ids.map((id) => new Option(this.state.problems[id].title, id)));
    this.ui.pick.value = p?.id ?? '';
    this.ui.pick.disabled = !ids.length;
    this.renderForm();
    this.renderEditor();
    this.renderConsole();
  }

  setForm(which) {
    this.form = which;
    this.renderForm();
    /** @type {HTMLElement | null} */ (this.ui.form.querySelector('textarea, select'))?.focus();
  }

  renderForm() {
    const f = this.ui.form;
    f.hidden = !this.form;
    if (!this.form) return f.replaceChildren();
    if (this.form === 'doubt') {
      const q = h('textarea', { rows: 2, 'aria-label': 'Your doubt', placeholder: 'What is unclear? e.g. why does my loop miss the last element?' });
      const withCode = h('input', { type: 'checkbox', checked: true });
      return f.replaceChildren(
        q,
        h('label', { class: 'small' }, withCode, 'Include the selected code (or the whole file)'),
        h('span', { class: 'spacer' }),
        h('button', { type: 'button', class: 'btn ghost', onClick: () => this.setForm(null) }, 'Cancel'),
        h('button', { type: 'button', class: 'btn primary', onClick: () => this.sendDoubt(q.value, withCode.checked) }, 'Send to doubts chat'),
      );
    }
    const topic = h('select', { 'aria-label': 'Topic', onChange: (e) => (this.ask.topic = e.target.value) }, new Option('Any topic', ''), ...D.DSA_TOPICS.map((t) => new Option(t.name, t.id)));
    topic.value = this.ask.topic;
    const diff = h('select', { 'aria-label': 'Difficulty', onChange: (e) => (this.ask.difficulty = e.target.value) }, ...D.DIFFICULTIES.map((d) => new Option(d, d)));
    diff.value = this.ask.difficulty;
    f.replaceChildren(
      topic,
      diff,
      h('span', { class: 'spacer' }),
      h('button', { type: 'button', class: 'btn ghost', onClick: () => this.setForm(null) }, 'Cancel'),
      h('button', { type: 'button', class: 'btn primary', onClick: () => this.requestNew() }, 'Ask Claude'),
      h('p', { class: 'muted small' }, 'Claude writes the problem in the chat for you to read; its tests load here when the answer finishes.'),
    );
  }

  pendingLine() {
    const pend = this.state.pending;
    if (!pend || pend.conv !== conversationId()) return null;
    const what = pend.kind === 'review' ? 'Claude is reviewing your code…' : pend.kind === 'tests' ? 'Getting the test cases from Claude…' : 'Claude is writing a new problem…';
    const sec = h('span', {}, '');
    this.stopTick?.();
    this.stopTick = trackElapsed((s) => (sec.textContent = `${s} s`), pend.at);
    // Claude may never answer (an error, a stopped reply): waiting can always be cancelled.
    const stop = h('button', { type: 'button', class: 'link', onClick: async () => (await this.update((x) => ({ ...x, pending: null })), this.render()) }, 'Stop waiting');
    return h('span', { class: 'busy', role: 'status' }, h('span', { class: 'pulse', 'aria-hidden': 'true' }), what, sec, stop);
  }

  renderEditor() {
    const p = this.problem();
    const pend = this.pendingLine();
    this.ui.edHost.hidden = !p;
    this.ui.empty.hidden = !!p;
    if (!p) {
      this.ui.edbar.replaceChildren(h('span', { class: 'muted small' }, 'main.cpp · C++17'), h('span', { class: 'spacer' }), pend);
      this.ui.empty.replaceChildren(
        h(
          'div',
          { class: 'empty' },
          h('h3', {}, 'Solve the chat’s problem in C++'),
          h('p', {}, 'Read the problem in the chat. Get test cases loads its sample tests and a starter here (that exchange is hidden from the chat, like Collect). Then write your solution, run the tests, add your own cases, and submit it to Claude for a review that teaches.'),
          h(
            'div',
            { class: 'row' },
            h('button', { type: 'button', class: 'btn primary', onClick: () => this.requestTests() }, '⇣ Get test cases'),
            h('button', { type: 'button', class: 'btn', onClick: () => this.setForm('problem') }, 'Ask for a new problem'),
          ),
        ),
      );
      return;
    }
    if (this.editorFor !== p.id) {
      const w = D.workOf(this.state, p.id);
      this.editor?.setFile(FILE, w.code || p.starter);
      this.editor?.open(FILE);
      this.editorFor = p.id;
      this.last = null;
      this.caseIdx = 0;
    }
    this.ui.saved = h('span', { class: 'muted small', role: 'status' }, 'Saved');
    this.ui.edbar.replaceChildren(
      h('span', { class: 'name' }, p.title),
      h('span', { class: `diff ${p.difficulty}` }, p.difficulty),
      p.topic ? h('span', { class: 'chip' }, D.topicName(p.topic)) : null,
      h('span', { class: 'spacer' }),
      pend ?? this.ui.saved,
      h('button', { type: 'button', class: 'btn', onClick: () => this.editor?.format() }, 'Format'),
      h('button', { type: 'button', class: 'btn', onClick: () => this.resetCode(p) }, 'Reset'),
    );
  }

  cases() {
    const p = this.problem();
    if (!p) return [];
    return [...p.examples.map((e) => ({ input: e.input, output: e.output, sample: true })), ...D.workOf(this.state, p.id).custom.map((c) => ({ ...c, sample: false }))];
  }

  renderConsole() {
    const p = this.problem();
    const tab = (id, label) => h('button', { type: 'button', role: 'tab', 'aria-selected': String(this.consoleTab === id), onClick: () => ((this.consoleTab = id), this.renderConsole()) }, label);
    if (!p && this.consoleTab !== 'revision') this.consoleTab = 'revision';
    const body = h('div', { class: 'scroll', role: 'tabpanel' });
    if (this.consoleTab === 'cases') this.fillCases(body);
    else if (this.consoleTab === 'result') this.fillResult(body);
    else if (this.consoleTab === 'reviews') this.fillReviews(body);
    else this.fillRevision(body);
    const sub = this.state.pending?.kind === 'review';
    const foot = p
      ? h(
          'div',
          { class: 'd-foot' },
          h('span', { class: 'muted small', role: 'status' }, this.running ? 'Compiling and running…' : this.last?.summary?.label ?? ''),
          h('span', { class: 'spacer' }),
          h('button', { type: 'button', class: 'btn', disabled: this.running, onClick: () => this.runTests() }, 'Run tests ', h('kbd', {}, RUN_KEYS)),
          h('button', { type: 'button', class: 'btn primary', disabled: this.running || sub, onClick: () => this.submit() }, sub ? 'Claude is reviewing…' : 'Submit to Claude ', sub ? null : h('kbd', {}, SUBMIT_KEYS)),
        )
      : null;
    const tabs = p ? [tab('cases', 'Test cases'), tab('result', 'Result'), tab('reviews', 'Reviews'), tab('revision', 'Revision')] : [tab('revision', 'Revision')];
    this.ui.console.replaceChildren(h('div', { class: 'tabs', role: 'tablist', 'aria-label': 'Tests and reviews' }, tabs), body, foot);
  }

  fillCases(body) {
    const p = this.problem();
    const all = this.cases();
    const v = this.last?.verdicts;
    this.caseIdx = Math.max(0, Math.min(this.caseIdx, all.length - 1));
    body.append(
      h(
        'div',
        { class: 'cases', role: 'group', 'aria-label': 'Test cases' },
        all.map((c, i) => h('button', { type: 'button', 'aria-pressed': String(i === this.caseIdx), class: v?.[i] ? (v[i].status === 'passed' ? 'passed' : v[i].status === 'ran' ? '' : 'bad') : '', onClick: () => ((this.caseIdx = i), this.renderConsole()) }, `${c.sample ? 'Case' : 'Mine'} ${i + 1}`)),
        h('button', { type: 'button', onClick: () => this.addCase() }, '+ Add case'),
      ),
    );
    const c = all[this.caseIdx];
    if (!c) return;
    if (c.sample) {
      body.append(h('span', { class: 'lbl' }, 'Input'), h('pre', { class: 'io' }, c.input), h('span', { class: 'lbl' }, 'Expected output'), h('pre', { class: 'io' }, c.output));
      return;
    }
    const k = this.caseIdx - p.examples.length;
    const input = h('textarea', { rows: 4, 'aria-label': 'Input (stdin)', value: c.input });
    const output = h('textarea', { rows: 2, 'aria-label': 'Expected output (optional)', value: c.output, placeholder: 'Leave empty to just see what your code prints' });
    const save = () => this.update((s) => D.setWork(s, p.id, { custom: D.workOf(s, p.id).custom.map((x, j) => (j === k ? { input: input.value, output: output.value } : x)) }));
    input.addEventListener('change', save);
    output.addEventListener('change', save);
    body.append(h('span', { class: 'lbl' }, 'Input'), input, h('span', { class: 'lbl' }, 'Expected output (optional)'), output, h('p', {}, h('button', { type: 'button', class: 'link', onClick: () => this.removeCase(k) }, 'Remove this case')));
  }

  fillResult(body) {
    const r = this.last;
    if (this.running) return body.append(h('p', { class: 'busy', role: 'status' }, h('span', { class: 'pulse', 'aria-hidden': 'true' }), 'Compiling and running your code…'));
    if (!r) return body.append(h('p', { class: 'muted' }, `Run the tests (${RUN_KEYS}) to see the result.`));
    if (r.error) return body.append(h('p', { class: 'verdict bad' }, 'Could not run'), h('p', {}, r.error));
    if (r.compile && !r.compile.success) {
      body.append(h('p', { class: 'verdict bad' }, 'Compilation error'));
      const diags = r.compile.diagnostics ?? [];
      if (!diags.length) body.append(h('pre', { class: 'io' }, r.compile.output || 'The compiler failed without a message.'));
      for (const d of diags) body.append(h('button', { type: 'button', class: 'diag', onClick: () => this.editor?.goTo(d.line, d.column) }, `Line ${d.line}:${d.column}  ${d.kind}: ${d.message}`));
      return;
    }
    const all = this.cases();
    body.append(h('p', { class: `verdict ${r.summary.ok ? 'ok' : 'bad'}` }, r.summary.label));
    r.verdicts.forEach((v, i) => {
      const c = all[i];
      if (!c) return;
      body.append(
        h(
          'div',
          { class: 'card' },
          h('h4', {}, `${c.sample ? 'Case' : 'Mine'} ${i + 1}: ${STATUS[v.status]}${v.ms != null ? ` · ${v.ms} ms` : ''}`),
          h('span', { class: 'lbl' }, 'Input'),
          h('pre', { class: 'io' }, c.input),
          h('span', { class: 'lbl' }, 'Your output'),
          h('pre', { class: 'io' }, v.stdout || '(nothing)'),
          c.output ? [h('span', { class: 'lbl' }, 'Expected'), h('pre', { class: 'io' }, c.output)] : null,
          v.status === 'error' ? [h('span', { class: 'lbl' }, `Crashed (exit code ${v.exitCode ?? '?'})`), h('pre', { class: 'io' }, v.stderr || v.why)] : v.stderr ? [h('span', { class: 'lbl' }, 'stderr'), h('pre', { class: 'io' }, v.stderr)] : null,
          v.status === 'timeout' ? h('p', { class: 'small' }, 'Stopped after the time limit: look for an endless loop, or an approach too slow for the constraints.') : null,
        ),
      );
    });
  }

  fillReviews(body) {
    const p = this.problem();
    const w = D.workOf(this.state, p.id);
    if (!w.submissions.length) return body.append(h('p', { class: 'muted' }, `No reviews yet. Run the tests, then Submit (${SUBMIT_KEYS}): Claude reviews your code in the chat, and its verdict and your mistakes are kept here.`));
    for (const s of w.submissions) {
      body.append(
        h(
          'div',
          { class: 'card' },
          h('h4', {}, `${D.VERDICT_LABEL[s.verdict] ?? s.verdict} · ${new Date(s.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}`),
          h('div', { class: 'small' }, `Your code: ${s.time || '?'} time, ${s.space || '?'} space. Best: ${s.bestTime || '?'}, ${s.bestSpace || '?'}.${s.pattern ? ` Pattern: ${s.pattern}.` : ''}`),
          s.better ? h('p', { class: 'small' }, h('b', {}, 'Better idea: '), s.better) : null,
          s.mistakes?.length ? h('ul', { class: 'small' }, s.mistakes.map((m) => h('li', {}, h('b', {}, m.title), ` (${D.MISTAKE_KINDS[m.kind] ?? m.kind}): ${m.what} `, h('span', { class: 'muted' }, `Rule: ${m.fix}`)))) : h('p', { class: 'small muted' }, 'No mistakes named.'),
          p.topic
            ? s.recorded
              ? h('p', { class: 'small muted' }, `Recorded in your study plan (${D.topicName(p.topic)}).`)
              : h('button', { type: 'button', class: 'btn', onClick: () => this.recordInPlan(p, s) }, `Record in study plan: ${D.topicName(p.topic)}`)
            : null,
        ),
      );
    }
  }

  async fillRevision(body) {
    const list = (await store.get('mistakes', [])).filter((m) => m.type === 'dsa').sort((a, b) => (a.card?.due ?? 0) - (b.card?.due ?? 0));
    const now = Date.now();
    body.append(h('p', { class: 'muted small' }, 'Mistakes from your C++ reviews. Each comes back after 1, 2, 4, 8, 16 and 32 days in the review notebook.'));
    if (!list.length) return body.append(h('p', {}, 'Nothing yet: the mistakes Claude names in a review land here.'));
    body.append(h('div', { class: 'cases' }, h('button', { type: 'button', class: 'btn primary', onClick: () => (this.close(), this.actions.openReview()) }, 'Review them now')));
    for (const m of list) {
      const due = m.card?.due ?? now;
      const days = Math.ceil((due - now) / 86400000);
      body.append(h('div', { class: 'card' }, h('h4', {}, m.title), h('div', { class: 'small' }, m.what), h('div', { class: 'small muted' }, `Rule: ${m.principle}`), h('div', { class: 'small' }, due <= now ? h('b', {}, 'Due now') : `Due in ${days} day${days === 1 ? '' : 's'}`)));
    }
  }

  // ---------- code ----------

  code() {
    return this.editor?.getContent(FILE) ?? '';
  }

  codeChanged() {
    if (this.ui.saved) this.ui.saved.textContent = 'Unsaved';
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.flushCode(), 700);
  }

  async flushCode() {
    clearTimeout(this.saveTimer);
    const p = this.problem();
    if (!p || this.editorFor !== p.id) return;
    const code = this.code();
    if (code !== D.workOf(this.state, p.id).code) await this.update((s) => D.setWork(s, p.id, { code, updatedAt: Date.now() }));
    if (this.ui.saved) this.ui.saved.textContent = 'Saved';
  }

  async resetCode(p) {
    if (this.code() !== p.starter && this.resetArmed !== p.id) {
      this.resetArmed = p.id;
      this.say('Press Reset again to replace your code with the starter.', 'warn');
      setTimeout(() => (this.resetArmed = null), 5000);
      return;
    }
    this.resetArmed = null;
    this.editor?.replaceContent(FILE, p.starter);
    await this.flushCode();
  }

  async addCase() {
    const p = this.problem();
    if (!p) return;
    await this.update((s) => D.setWork(s, p.id, { custom: [...D.workOf(s, p.id).custom, { input: p.examples[0]?.input ?? '', output: '' }].slice(0, 20) }));
    this.caseIdx = this.cases().length - 1;
    this.renderConsole();
  }

  async removeCase(k) {
    const p = this.problem();
    await this.update((s) => D.setWork(s, p.id, { custom: D.workOf(s, p.id).custom.filter((_, j) => j !== k) }));
    this.caseIdx = 0;
    this.last = null;
    this.renderConsole();
  }

  async select(id) {
    if (!this.state.problems[id]) return;
    await this.flushCode();
    await this.update((s) => ({ ...s, current: id }));
    if (!D.workOf(this.state, id).startedAt) await this.update((s) => D.setWork(s, id, { startedAt: Date.now() }));
    this.consoleTab = 'cases';
    this.render();
  }

  // ---------- run, submit, ask ----------

  async runTests() {
    const p = this.problem();
    if (!p || this.running) return;
    await this.flushCode();
    const code = this.code();
    const all = this.cases();
    this.running = true;
    this.consoleTab = 'result';
    this.renderConsole();
    let res;
    try {
      res = await this.api.runner({ action: 'cases', language: 'cpp', files: [{ name: FILE, content: code }], entry: [FILE], cases: all.map((c) => ({ stdin: c.input })), timeoutMs: 5000 });
    } catch (e) {
      res = { ok: false, error: e?.message ?? String(e) };
    }
    this.running = false;
    if (!res?.ok) this.last = { code, error: res?.error ?? 'The local runner did not answer. Check it is installed (extension popup → Setup).' };
    else {
      const verdicts = (res.cases ?? []).map((r, i) => D.caseVerdict(r, all[i]?.output || null));
      const compiled = res.compile?.success !== false;
      this.last = { code, compile: res.compile, verdicts, summary: compiled ? D.runSummary(verdicts) : { ok: false, passed: 0, total: all.length, label: 'Compilation error' } };
      this.editor?.setDiagnostics(FILE, res.compile?.diagnostics ?? []);
      await this.update((s) => D.setWork(s, p.id, { runs: D.workOf(s, p.id).runs + 1 }));
    }
    this.renderConsole();
  }

  async submit() {
    const p = this.problem();
    if (!p || this.running || this.state.pending?.kind === 'review') return;
    await this.flushCode();
    const code = this.code();
    const fresh = this.last && !this.last.error && this.last.code === code;
    if ((!fresh || !this.last.summary?.ok) && this.confirmFor !== code) {
      this.confirmFor = code;
      const why = !fresh ? 'You have not run the tests on this version of your code.' : `Not every test passes (${this.last.summary?.label ?? 'compile error'}).`;
      this.consoleTab = 'result';
      this.renderConsole();
      this.ui.console.querySelector('.scroll')?.prepend(h('div', { class: 'confirm', role: 'alert' }, h('span', {}, `${why} Submit anyway? Claude reviews it either way.`), h('button', { type: 'button', class: 'btn primary', onClick: () => this.submit() }, 'Submit anyway'), h('button', { type: 'button', class: 'btn ghost', onClick: () => ((this.confirmFor = null), this.renderConsole()) }, 'Not yet')));
      return;
    }
    this.confirmFor = null;
    const prompt = D.reviewPrompt({ problem: p, code, summary: fresh ? this.last.summary : null, minutes: D.minutesOn(D.workOf(this.state, p.id)) });
    if (!(await this.sendToChat(prompt, { kind: 'review', id: p.id }))) return;
    this.consoleTab = 'reviews';
    this.render();
    this.say('Sent to Claude for review. Read it in the chat; its verdict and your mistakes are kept under Reviews.', 'ok');
  }

  async requestTests() {
    if (await this.sendToChat(D.problemPrompt({ fromChat: true }), { kind: 'tests' })) this.render();
  }

  async requestNew() {
    if (!(await this.sendToChat(D.problemPrompt({ fromChat: false, ...this.ask }), { kind: 'problem' }))) return;
    this.form = null;
    this.render();
  }

  /**
   * Type the text into Claude's box, note what is awaited, then send. The wait is recorded before Send: sending
   * resolves late, and a fast answer must find it.
   */
  async sendToChat(text, pending) {
    if (!conversationId()) {
      this.say('Open a chat first (send any message), then use C++ practice in it.', 'warn');
      return false;
    }
    const prev = this.state.pending;
    if (prev && prev.conv === conversationId() && Date.now() - prev.at < 10 * 60000) {
      this.say('Still waiting for Claude’s last answer here. Try again when it has finished.', 'warn');
      return false;
    }
    try {
      await this.api.insert(text);
    } catch (e) {
      this.say(e?.message ?? "Couldn't reach Claude's message box.", 'error');
      return false;
    }
    await this.update((s) => ({ ...s, pending: { ...pending, conv: conversationId(), at: Date.now(), assistants: assistantTurns().length } }));
    if (!(await this.api.send())) this.say("The message is in Claude's box: press Send.", 'warn');
    return true;
  }

  sendDoubt(question, withCode) {
    const p = this.problem();
    if (!question.trim()) return this.say('Type your doubt first.', 'warn');
    const sel = this.editor?.selection?.();
    const code = withCode ? (sel?.code ?? this.code()) : '';
    const quote = [p ? `C++ practice problem: ${p.title} (${p.difficulty})` : 'C++ / DSA practice', code ? `\`\`\`cpp\n${code.trim()}\n\`\`\`` : ''].filter(Boolean).join('\n\n');
    this.actions.askDoubt({ quote, question: question.trim() });
    this.setForm(null);
  }

  async recordInPlan(p, sub) {
    let plan;
    try {
      plan = await loadPlan((k, f) => store.read(k, f));
    } catch {
      return this.say('Could not read your study plan: browser storage is unavailable.', 'error');
    }
    const r = recordSession(plan, p.topic, D.planOutcome(sub));
    if (!(await store.set(PLAN_KEY, r.plan))) return this.say('Could not save your study plan.', 'error');
    await this.update((s) => D.setWork(s, p.id, { submissions: D.workOf(s, p.id).submissions.map((x) => (x.at === sub.at ? { ...x, recorded: true } : x)) }));
    this.say(`Recorded in your study plan: ${D.topicName(p.topic)}, next review in ${r.interval} day${r.interval === 1 ? '' : 's'}.`, 'ok');
    this.renderConsole();
  }

  // ---------- reading the chat ----------

  /** After every page update: take Claude's tests or review once that answer has finished, and tidy their JSON. */
  async scan() {
    if (!this.loaded) await this.load();
    if (!this.loaded || this.scanning) return;
    this.scanning = true;
    try {
      const turns = assistantTurns();
      const streaming = isStreaming();
      for (const [i, t] of turns.entries()) {
        if (streaming && i === turns.length - 1) continue; // still being written
        for (const code of t.el.querySelectorAll(`code.language-${D.PROBLEM_FENCE}, code.language-${D.REVIEW_FENCE}`)) await this.decorate(code, i);
      }
      await this.fromText(turns, streaming);
    } finally {
      this.scanning = false;
    }
  }

  /**
   * claude.ai can take a while to turn a finished answer's fence into a code block (longer in a background
   * window): read the awaited JSON from the answer's text instead.
   */
  async fromText(turns, streaming) {
    const pend = this.state.pending;
    if (!pend || pend.conv !== conversationId()) return;
    const ready = turns.slice(pend.assistants).filter((_, j, all) => !(streaming && j === all.length - 1));
    const key = pend.kind === 'review' ? '{"verdict"' : '{"title"';
    for (const t of ready.reverse()) {
      const text = t.el.textContent ?? '';
      const at = text.lastIndexOf(key);
      if (at < 0) continue;
      const json = text.slice(at, text.lastIndexOf('}') + 1);
      const parsed = pend.kind === 'review' ? D.parseReview(json) : D.parseProblem(json);
      if (!parsed) continue;
      if (pend.kind === 'review') await this.takeReview(parsed);
      else await this.takeProblem(parsed, true);
      return;
    }
  }

  async decorate(code, turnIdx) {
    const isProblem = code.classList.contains(`language-${D.PROBLEM_FENCE}`);
    const pend = this.state.pending;
    const forPending = !!pend && pend.conv === conversationId() && turnIdx >= pend.assistants && (isProblem ? pend.kind !== 'review' : pend.kind === 'review');
    if (this.decorated.has(code) && !forPending) return;
    const parsed = isProblem ? D.parseProblem(code.textContent) : D.parseReview(code.textContent);
    if (!parsed) return; // a block Claude got wrong stays visible, as written
    this.decorated.add(code);
    dockPage(this.isOpen ? widthFor(this.width) : 0); // installs the style that hides the JSON block
    const block = blockOf(code);
    block.setAttribute('data-ccp-dsa-block', '');
    if (block.previousElementSibling?.tagName !== 'CX-DSA-CARD') block.before(this.chatCard(isProblem, parsed));
    if (isProblem) await this.takeProblem(parsed, forPending);
    else if (forPending) await this.takeReview(parsed);
  }

  chatCard(isProblem, x) {
    const host = document.createElement('cx-dsa-card');
    const root = host.attachShadow({ mode: 'open' });
    root.adoptedStyleSheets = styleSheets();
    host.dataset.theme = isDarkPage() ? 'dark' : 'light';
    const text = isProblem
      ? `C++ practice: ${x.title} · ${x.difficulty} · ${x.examples.length} test case${x.examples.length === 1 ? '' : 's'}`
      : `Review: ${D.VERDICT_LABEL[x.verdict]}${x.time ? ` · your code ${x.time}` : ''}${x.bestTime ? ` · best ${x.bestTime}` : ''} · ${x.mistakes.length} mistake${x.mistakes.length === 1 ? '' : 's'} saved for revision`;
    const open = h('button', { type: 'button', class: 'btn', onClick: async () => (isProblem && this.state.problems[x.id] ? await this.select(x.id) : null, this.open()) }, isProblem ? 'Solve in C++' : 'Open C++ practice');
    root.append(h('div', { class: 'card chat' }, h('span', { class: 'small' }, text), open));
    return host;
  }

  async takeProblem(p, pending) {
    if (!pending && this.state.problems[p.id]) return;
    await this.update((s) => {
      const added = D.addProblem(s, p, { conv: conversationId() });
      return pending ? { ...added, pending: null } : { ...added, current: s.current ?? p.id };
    });
    if (!pending) return this.isOpen && this.render();
    this.editorFor = null;
    this.consoleTab = 'cases';
    if (this.isOpen) {
      this.render();
      this.say(`Loaded ${p.examples.length} test cases for ${p.title}.`, 'ok');
      return;
    }
    this.say(`Test cases ready: ${p.title}`, 'ok', { label: 'Solve in C++', run: () => this.open() });
  }

  async takeReview(review) {
    const id = this.state.pending?.id;
    const p = this.state.problems[id];
    await this.update((s) => ({ ...D.addSubmission(s, id, review, { conv: conversationId() }), pending: null }));
    if (p && review.mistakes.length) await addDsaMistakes(p, review);
    this.say(`Review saved: ${D.VERDICT_LABEL[review.verdict]}${review.mistakes.length ? ` · ${review.mistakes.length} mistake${review.mistakes.length === 1 ? '' : 's'} added to your revision` : ''}`, review.verdict === 'accepted' ? 'ok' : 'warn');
    if (this.isOpen) this.render();
  }
}
