// SQL practice: the SQL track of the code workspace. The way the owner practises: Claude gives a PostgreSQL schema
// with rows and a task, you write the query by hand and predict the result, Claude judges it as the database and
// as an interviewer. "⇣ Next task" asks for the task in a hidden exchange (like Collect); its ```sql-task block
// fills the schema, the task, stepped hints and the expected result. Submit sends the query; the ```sql-review
// block that ends Claude's answer is kept, and its mistakes join the review notebook.
import { h, store } from './dom.js';
import { conversationId, isStreaming, assistantTurns } from './page.js';
import { keyText, trackElapsed } from './ux.js';
import { addPracticeMistakes } from './learn.js';
import { styleSheets, hideBlockStyle, blockOf } from './dsa-view.js';
import * as D from '../prep/dsa.js';
import * as S from '../prep/sql.js';

const FILE = 'query.sql';
const SUBMIT_KEYS = keyText('Mod', 'Enter');
const RUN_KEYS = keyText('Mod', 'Shift', 'Enter');
/** The build ships the in-browser PostgreSQL (build.mjs --sql-engine); without it Claude judges every query. */
const ENGINE = typeof __SQL_ENGINE__ !== 'undefined' && __SQL_ENGINE__;

const SQL_CSS = `
.sq-task { padding: 10px 12px; border-bottom: 1px solid var(--border); }
.sq-task h3 { margin: 0 0 4px; font-size: 14px; }
.sq-task p { margin: 4px 0; }
.sq-schema { max-height: 34%; overflow: auto; padding: 8px 12px; border-bottom: 1px solid var(--border); background: var(--bg-2); }
.sq-schema details { margin: 0 0 6px; }
.sq-schema summary { cursor: pointer; font-weight: 600; font-size: 12.5px; }
.sq-schema summary .muted { font-weight: 400; }
table.grid { border-collapse: collapse; margin: 4px 0 6px; font: 12px/1.4 ui-monospace, "JetBrains Mono", monospace; }
table.grid th, table.grid td { border: 1px solid var(--border); padding: 2px 8px; text-align: left; white-space: nowrap; }
table.grid th { background: var(--bg-3); font-weight: 600; }
table.grid td.null { color: var(--muted); font-style: italic; }
.gridwrap { overflow: auto; max-width: 100%; }
.sq-predict { display: flex; gap: 8px; align-items: center; padding: 8px 12px; border-top: 1px solid var(--border); }
.sq-predict input { flex: 1; min-width: 0; }
.hints { display: flex; gap: 6px; flex-wrap: wrap; margin-top: 6px; }
.hint { margin: 6px 0 0; padding: 6px 10px; border-left: 3px solid var(--warn); background: var(--bg-2); border-radius: 4px; }
`;
let sqlSheet = null;
const sheets = () => {
  if (!sqlSheet) {
    sqlSheet = new CSSStyleSheet();
    sqlSheet.replaceSync(SQL_CSS);
  }
  return [...styleSheets(), sqlSheet];
};

/** A result or table as a grid (NULL shown as such). */
function gridNode(g) {
  if (!g) return h('p', { class: 'muted small' }, 'No result given.');
  const head = h('thead', {}, h('tr', {}, g.columns.map((c) => h('th', {}, c))));
  const cellNode = (v) => (v === null ? h('td', { class: 'null' }, 'NULL') : h('td', {}, String(v)));
  const body = h('tbody', {}, g.rows.map((r) => h('tr', {}, r.map(cellNode))));
  return h('div', { class: 'gridwrap' }, h('table', { class: 'grid' }, head, body));
}

export class SqlPractice {
  /** @param {any} api @param {any} actions toast, openReview, openTrack, askDoubt */
  constructor(api, actions) {
    this.api = api;
    this.actions = actions;
    this.state = D.emptyDsa();
    this.loaded = false;
    this.tab = 'expected';
    this.form = null;
    this.topic = '';
    this.shownHints = 0;
    this.decorated = new WeakSet();
    /** @type {HTMLElement | null} */
    this.host = null;
  }

  get isOpen() {
    const ws = this.api.workspace;
    return !!this.host?.isConnected && !!ws?.panel && !ws.panel.hidden && ws.prefs?.tab === 'sql';
  }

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
      this.state = D.normalizeDsa(await store.read(S.SQL_KEY, null));
      this.loaded = true;
    } catch {
      this.say('Could not read your SQL practice: browser storage is unavailable.', 'error');
    }
  }

  async update(fn) {
    let cur = this.state;
    try {
      cur = D.normalizeDsa(await store.read(S.SQL_KEY, null));
    } catch {
      /* keep what is in memory */
    }
    this.state = fn(cur);
    if (!(await store.set(S.SQL_KEY, this.state))) this.say('Not saved: browser storage is unavailable or full.', 'error');
    return this.state;
  }

  task() {
    return this.state.current ? this.state.problems[this.state.current] : null;
  }

  open() {
    return this.actions.openTrack('sql');
  }

  async mount(container) {
    if (!this.loaded) await this.load();
    if (!this.host) this.build();
    if (this.host.parentNode !== container) container.replaceChildren(this.host);
    this.render();
    this.editor?.view?.requestMeasure();
  }

  build() {
    this.host = document.createElement('cx-sql');
    this.host.dataset.theme = 'dark';
    const root = this.host.attachShadow({ mode: 'open' });
    root.adoptedStyleSheets = sheets();
    for (const t of ['keydown', 'keypress', 'keyup']) this.host.addEventListener(t, (e) => e.stopPropagation());
    this.ui = {
      pick: h('select', { 'aria-label': 'Task', onChange: (e) => this.select(e.target.value) }),
      form: h('div', { class: 'd-form', hidden: true }),
      task: h('div', { class: 'sq-task' }),
      schema: h('div', { class: 'sq-schema', 'aria-label': 'Tables' }),
      edHost: h('div', { class: 'd-editor' }),
      predict: h('input', { type: 'text', 'aria-label': 'Your prediction', placeholder: 'Predict first: how many rows, which ones, or the error', onChange: () => this.savePrediction() }),
      console: h('div', { class: 'd-console' }),
      toast: h('div', { class: 'd-toast', role: 'status', hidden: true }),
    };
    const topic = h('select', { 'aria-label': 'Topic for the next task', onChange: (e) => (this.topic = e.target.value) }, new Option('Same topic', ''), ...S.SQL_TOPICS.map((t) => new Option(t, t)));
    const head = h(
      'header',
      { class: 'd-head' },
      h('h2', { id: 'sql-title', class: 'sr-only' }, 'SQL practice'),
      this.ui.pick,
      h('span', { class: 'spacer' }),
      topic,
      h('button', { type: 'button', class: 'btn', title: 'Claude sends the schema with rows, one task, hints and the expected result (hidden from the chat, like Collect)', onClick: () => this.requestTask() }, '⇣ Next task'),
      h('button', { type: 'button', class: 'btn', onClick: () => this.setForm(this.form ? null : 'doubt') }, 'Doubt'),
    );
    root.append(h('div', { class: 'dsa', role: 'region', 'aria-labelledby': 'sql-title' }, head, this.ui.form, this.ui.task, this.ui.schema, this.ui.edHost, h('div', { class: 'sq-predict' }, h('span', { class: 'lbl' }, 'Prediction'), this.ui.predict), this.ui.console, this.ui.toast));
    this.editor = this.api.createEditor?.({
      parent: this.ui.edHost,
      fontSize: 14,
      folding: false,
      wrap: true,
      suggest: false,
      callbacks: { onSubmit: () => this.submit(), onRun: () => this.run(), onSave: () => this.saveQuery(), onChange: () => this.queryChanged() },
    });
  }

  render() {
    if (!this.host) return;
    const t = this.task();
    const ids = this.state.order.filter((id) => this.state.problems[id]);
    this.ui.pick.replaceChildren(...(ids.length ? [] : [new Option('No task yet', '')]), ...ids.map((id) => new Option(this.state.problems[id].title, id)));
    this.ui.pick.value = t?.id ?? '';
    this.ui.pick.disabled = !ids.length;
    this.renderTask();
    this.ui.schema.hidden = !t;
    this.ui.edHost.hidden = !t;
    this.ui.predict.parentElement.hidden = !t;
    if (t) {
      this.ui.schema.replaceChildren(...t.schema.map((tb, i) => h('details', { open: i < 3 }, h('summary', {}, tb.name, h('span', { class: 'muted' }, ` · ${tb.rows.length} row${tb.rows.length === 1 ? '' : 's'} · ${tb.columns.join(', ')}`)), gridNode({ columns: tb.columns.map((c) => c.split(/\s+/)[0]), rows: tb.rows }))));
      if (this.editorFor !== t.id) {
        const w = D.workOf(this.state, t.id);
        this.editor?.setFile(FILE, w.code || '-- Write your query by hand, then predict the result below.\n', 'text');
        this.editor?.open(FILE);
        this.ui.predict.value = w.prediction ?? '';
        this.editorFor = t.id;
        this.shownHints = 0;
        this.peeked = false;
      }
    }
    this.renderConsole();
  }

  pendingLine() {
    const pend = this.state.pending;
    if (!pend || pend.conv !== conversationId()) return null;
    const sec = h('span', {}, '');
    this.stopTick?.();
    this.stopTick = trackElapsed((s) => (sec.textContent = `${s} s`), pend.at);
    const stop = h('button', { type: 'button', class: 'link', onClick: async () => (await this.update((x) => ({ ...x, pending: null })), this.render()) }, 'Stop waiting');
    return h('p', { class: 'busy', role: 'status' }, h('span', { class: 'pulse', 'aria-hidden': 'true' }), pend.kind === 'review' ? 'Claude is judging your query…' : 'Getting the next task from Claude…', sec, stop);
  }

  renderTask() {
    const t = this.task();
    const pend = this.pendingLine();
    if (!t) {
      this.ui.task.replaceChildren(
        h(
          'div',
          { class: 'empty' },
          h('h3', {}, 'Practise SQL like an interview'),
          h('p', {}, 'Next task asks Claude for a PostgreSQL schema with rows and one task (hidden from the chat). Write the query by hand, predict the result, then submit: Claude judges it as the database and as an interviewer, and your mistakes go to revision.'),
          pend ?? h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn primary', onClick: () => this.requestTask() }, '⇣ Next task')),
        ),
      );
      return;
    }
    const hints = t.hints.slice(0, this.shownHints).map((x, i) => h('p', { class: 'hint small' }, `Hint ${i + 1}: ${x}`));
    this.ui.task.replaceChildren(
      h('h3', {}, t.title, t.topic ? h('span', { class: 'chip' }, ` ${t.topic}`) : null),
      h('p', {}, t.task),
      ...hints,
      h('div', { class: 'hints' }, this.shownHints < t.hints.length ? h('button', { type: 'button', class: 'btn', onClick: () => ((this.shownHints += 1), this.renderTask()) }, this.shownHints ? 'Stronger hint' : 'Hint') : null, pend),
    );
  }

  renderConsole() {
    const t = this.task();
    const tab = (id, label) => h('button', { type: 'button', role: 'tab', 'aria-selected': String(this.tab === id), onClick: () => ((this.tab = id), this.renderConsole()) }, label);
    if (!t && this.tab !== 'revision') this.tab = 'revision';
    const body = h('div', { class: 'scroll', role: 'tabpanel' });
    if (this.tab === 'result') this.fillResult(body);
    else if (this.tab === 'expected') this.fillExpected(body, t);
    else if (this.tab === 'reviews') this.fillReviews(body, t);
    else this.fillRevision(body);
    const busy = this.state.pending?.kind === 'review';
    const foot = t
      ? h(
          'div',
          { class: 'd-foot' },
          h('span', { class: 'muted small' }, this.running ? 'Running on PostgreSQL…' : ENGINE ? 'PostgreSQL in your browser · Claude reviews on Submit' : 'PostgreSQL · Claude acts as the database'),
          h('span', { class: 'spacer' }),
          ENGINE ? h('button', { type: 'button', class: 'btn', disabled: this.running, onClick: () => this.run() }, 'Run ', h('kbd', {}, RUN_KEYS)) : null,
          h('button', { type: 'button', class: 'btn primary', disabled: busy, onClick: () => this.submit() }, busy ? 'Claude is judging…' : 'Submit to Claude ', busy ? null : h('kbd', {}, SUBMIT_KEYS)),
        )
      : null;
    this.ui.console.replaceChildren(h('div', { class: 'tabs', role: 'tablist', 'aria-label': 'Result and reviews' }, t ? [ENGINE ? tab('result', 'Result') : null, tab('expected', 'Expected result'), tab('reviews', 'Reviews')].filter(Boolean) : [], tab('revision', 'Revision')), body, foot ?? '');
  }

  fillResult(body) {
    const r = this.last;
    if (this.running) return body.append(h('p', { class: 'busy', role: 'status' }, h('span', { class: 'pulse', 'aria-hidden': 'true' }), 'Running on PostgreSQL… (the first run starts the database: a few seconds)'));
    if (!r) return body.append(h('p', { class: 'muted' }, `Predict, then Run (${RUN_KEYS}): your query runs on a real PostgreSQL in your browser against this task's tables.`));
    if (!r.ok) return body.append(h('p', { class: 'verdict bad' }, 'Could not run'), h('p', {}, r.error));
    if (r.error) return body.append(h('p', { class: 'verdict bad' }, 'PostgreSQL error'), h('pre', { class: 'io' }, `ERROR: ${r.error}`), h('p', { class: 'muted small' }, 'Did your prediction say it would fail? Fix it, or Submit to have Claude explain the error.'));
    const t = this.task();
    const match = t?.expected ? S.sameResult(t.expected, r) : null;
    body.append(
      h('p', { class: `verdict ${match === false ? 'bad' : 'ok'}` }, `${r.total} row${r.total === 1 ? '' : 's'}${match === true ? ' · same as the expected result' : match === false ? ' · differs from the expected result' : ''}`),
      h('p', { class: 'muted small' }, `Your prediction: ${this.ui.predict.value.trim() || '(none)'} · ${r.ms} ms${r.total > r.rows.length ? ` · first ${r.rows.length} rows shown` : ''}`),
      r.columns.length ? gridNode({ columns: r.columns, rows: r.rows }) : h('p', { class: 'muted' }, `Done${r.affected ? `: ${r.affected} rows affected (rolled back)` : ''}.`),
    );
  }

  /** Run on PGlite in the background (predict first, as with Submit). */
  async run() {
    const t = this.task();
    if (!ENGINE) return this.submit();
    if (!t || this.running) return;
    await this.saveQuery();
    const query = this.query().replace(/^--.*$/gm, '').trim();
    if (!query) return this.say('Write your query first.', 'warn');
    if (!this.ui.predict.value.trim() && this.confirmFor !== query) {
      this.confirmFor = query;
      this.ui.predict.focus();
      return this.say('Predict the result first (rows, which ones, or the error): press Run again to skip.', 'warn');
    }
    await this.savePrediction();
    this.running = true;
    this.tab = 'result';
    this.renderConsole();
    try {
      this.last = await chrome.runtime.sendMessage({ type: 'sql:run', schema: t.schema, query });
    } catch (e) {
      this.last = { ok: false, error: /context invalidated|Receiving end/i.test(e?.message ?? '') ? 'The extension was updated. Refresh this page.' : (e?.message ?? String(e)) };
    }
    this.running = false;
    this.renderConsole();
  }

  fillExpected(body, t) {
    const submitted = D.workOf(this.state, t.id).submissions.length > 0;
    if (!submitted && !this.peeked) {
      body.append(h('p', { class: 'muted' }, 'Hidden until you submit, so your prediction stays yours.'), h('button', { type: 'button', class: 'btn', onClick: () => ((this.peeked = true), this.renderConsole()) }, 'Peek anyway'));
      return;
    }
    body.append(h('span', { class: 'lbl' }, `Expected result${t.expected ? ` · ${t.expected.rows.length} row${t.expected.rows.length === 1 ? '' : 's'}` : ''}`), gridNode(t.expected));
  }

  fillReviews(body, t) {
    const w = D.workOf(this.state, t.id);
    if (!w.submissions.length) return body.append(h('p', { class: 'muted' }, `No reviews yet. Submit (${SUBMIT_KEYS}): Claude judges your query in the chat, and its verdict and your mistakes are kept here.`));
    for (const s of w.submissions)
      body.append(
        h(
          'div',
          { class: 'card' },
          h('h4', {}, `${S.SQL_VERDICT[s.verdict] ?? s.verdict} · ${new Date(s.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}`),
          h('div', { class: 'small' }, `${s.rows != null ? `${s.rows} row${s.rows === 1 ? '' : 's'}. ` : ''}${s.predictionRight == null ? '' : s.predictionRight ? 'Your prediction was right.' : 'Your prediction was off.'}`),
          s.better ? h('p', { class: 'small' }, h('b', {}, 'Better: '), s.better) : null,
          s.mistakes?.length ? h('ul', { class: 'small' }, s.mistakes.map((m) => h('li', {}, h('b', {}, m.title), `: ${m.what} `, h('span', { class: 'muted' }, `Rule: ${m.fix}`)))) : h('p', { class: 'small muted' }, 'No mistakes named.'),
        ),
      );
  }

  async fillRevision(body) {
    const list = (await store.get('mistakes', [])).filter((m) => m.type === 'sql').sort((a, b) => (a.card?.due ?? 0) - (b.card?.due ?? 0));
    const now = Date.now();
    body.append(h('p', { class: 'muted small' }, 'Mistakes from your SQL reviews. Each comes back after 1, 2, 4, 8, 16 and 32 days in the review notebook.'));
    if (!list.length) return body.append(h('p', {}, 'Nothing yet: the mistakes Claude names in a review land here.'));
    body.append(h('div', { class: 'cases' }, h('button', { type: 'button', class: 'btn primary', onClick: () => this.actions.openReview() }, 'Review them now')));
    for (const m of list) {
      const due = m.card?.due ?? now;
      const days = Math.ceil((due - now) / 86400000);
      body.append(h('div', { class: 'card' }, h('h4', {}, m.title), h('div', { class: 'small' }, m.what), h('div', { class: 'small muted' }, `Rule: ${m.principle}`), h('div', { class: 'small' }, due <= now ? h('b', {}, 'Due now') : `Due in ${days} day${days === 1 ? '' : 's'}`)));
    }
  }

  setForm(which) {
    this.form = which;
    const f = this.ui.form;
    f.hidden = !which;
    if (!which) return f.replaceChildren();
    const q = h('textarea', { rows: 2, 'aria-label': 'Your doubt', placeholder: 'What is unclear? e.g. why does LEFT JOIN with a WHERE on the right table drop rows?' });
    f.replaceChildren(
      q,
      h('span', { class: 'spacer' }),
      h('button', { type: 'button', class: 'btn ghost', onClick: () => this.setForm(null) }, 'Cancel'),
      h('button', { type: 'button', class: 'btn primary', onClick: () => this.sendDoubt(q.value) }, 'Send to doubts chat'),
    );
    q.focus();
  }

  sendDoubt(question) {
    if (!question.trim()) return this.say('Type your doubt first.', 'warn');
    const t = this.task();
    const query = this.query().trim();
    this.actions.askDoubt({ quote: [t ? `SQL practice: ${t.title}. ${t.task}` : 'SQL practice (PostgreSQL)', query ? `\`\`\`sql\n${query}\n\`\`\`` : ''].filter(Boolean).join('\n\n'), question: question.trim() });
    this.setForm(null);
  }

  // ---------- query ----------

  query() {
    return this.editor?.getContent(FILE) ?? '';
  }

  queryChanged() {
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.saveQuery(), 700);
  }

  async saveQuery() {
    clearTimeout(this.saveTimer);
    const t = this.task();
    if (!t || this.editorFor !== t.id) return;
    const code = this.query();
    if (code !== D.workOf(this.state, t.id).code) await this.update((s) => D.setWork(s, t.id, { code, updatedAt: Date.now() }));
  }

  async savePrediction() {
    const t = this.task();
    if (t) await this.update((s) => D.setWork(s, t.id, { prediction: this.ui.predict.value }));
  }

  async select(id) {
    if (!this.state.problems[id]) return;
    await this.saveQuery();
    await this.update((s) => ({ ...s, current: id }));
    this.last = null;
    this.tab = 'expected';
    this.render();
  }

  // ---------- ask Claude ----------

  async requestTask() {
    if (await this.sendToChat(S.taskPrompt({ topic: this.topic }), { kind: 'task' })) this.render();
  }

  async submit() {
    const t = this.task();
    if (!t || this.state.pending?.kind === 'review') return;
    await this.saveQuery();
    const query = this.query().replace(/^--.*$/gm, '').trim();
    if (!query) return this.say('Write your query first.', 'warn');
    if (!this.ui.predict.value.trim() && this.confirmFor !== query) {
      this.confirmFor = query;
      this.ui.predict.focus();
      return this.say('Predict the result first (rows, which ones, or the error): press Submit again to skip.', 'warn');
    }
    this.confirmFor = null;
    await this.savePrediction();
    if (!(await this.sendToChat(S.sqlReviewPrompt({ task: t, query, prediction: this.ui.predict.value }), { kind: 'review', id: t.id }))) return;
    this.tab = 'reviews';
    this.render();
    this.say('Sent to Claude. Read the judgement in the chat; the verdict and your mistakes are kept under Reviews.', 'ok');
  }

  /** Type into Claude's box, note what is awaited (before Send: sending resolves late), then send. */
  async sendToChat(text, pending) {
    if (!conversationId()) {
      this.say('Open a chat first (send any message), then practise SQL in it.', 'warn');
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

  // ---------- reading the chat ----------

  async scan() {
    if (!this.loaded) await this.load();
    if (!this.loaded || this.scanning) return;
    this.scanning = true;
    try {
      const turns = assistantTurns();
      const streaming = isStreaming();
      for (const [i, t] of turns.entries()) {
        if (streaming && i === turns.length - 1) continue;
        for (const code of t.el.querySelectorAll(`code.language-${S.TASK_FENCE}, code.language-${S.SQL_REVIEW_FENCE}`)) await this.decorate(code, i);
      }
      await this.fromText(turns, streaming);
    } finally {
      this.scanning = false;
    }
  }

  /** The answer's fence may not be a code block yet: read the awaited JSON from its text. */
  async fromText(turns, streaming) {
    const pend = this.state.pending;
    if (!pend || pend.conv !== conversationId()) return;
    const ready = turns.slice(pend.assistants).filter((_, j, all) => !(streaming && j === all.length - 1));
    const key = pend.kind === 'review' ? '{"verdict"' : '{"title"';
    for (const t of ready.reverse()) {
      const text = t.el.textContent ?? '';
      const at = text.lastIndexOf(key);
      if (at < 0) continue;
      const parsed = pend.kind === 'review' ? S.parseSqlReview(text.slice(at, text.lastIndexOf('}') + 1)) : S.parseTask(text.slice(at, text.lastIndexOf('}') + 1));
      if (!parsed) continue;
      if (pend.kind === 'review') await this.takeReview(parsed);
      else await this.takeTask(parsed, true);
      return;
    }
  }

  async decorate(code, turnIdx) {
    const isTask = code.classList.contains(`language-${S.TASK_FENCE}`);
    const pend = this.state.pending;
    const forPending = !!pend && pend.conv === conversationId() && turnIdx >= pend.assistants && (isTask ? pend.kind === 'task' : pend.kind === 'review');
    if (this.decorated.has(code) && !forPending) return;
    const parsed = isTask ? S.parseTask(code.textContent) : S.parseSqlReview(code.textContent);
    if (!parsed) return;
    this.decorated.add(code);
    hideBlockStyle();
    const block = blockOf(code);
    block.setAttribute('data-ccp-dsa-block', '');
    if (block.previousElementSibling?.tagName !== 'CX-DSA-CARD') block.before(this.chatCard(isTask, parsed));
    if (isTask) await this.takeTask(parsed, forPending);
    else if (forPending) await this.takeReview(parsed);
  }

  chatCard(isTask, x) {
    const host = document.createElement('cx-dsa-card');
    const root = host.attachShadow({ mode: 'open' });
    root.adoptedStyleSheets = sheets();
    host.dataset.theme = 'dark';
    const text = isTask ? `SQL practice: ${x.title}${x.topic ? ` · ${x.topic}` : ''}` : `SQL review: ${S.SQL_VERDICT[x.verdict]} · ${x.mistakes.length} mistake${x.mistakes.length === 1 ? '' : 's'} saved for revision`;
    root.append(h('div', { class: 'card chat' }, h('span', { class: 'small' }, text), h('button', { type: 'button', class: 'btn', onClick: async () => (isTask && this.state.problems[x.id] ? await this.select(x.id) : null, this.open()) }, 'Open SQL practice')));
    return host;
  }

  async takeTask(t, pending) {
    if (!pending && this.state.problems[t.id]) return;
    await this.update((s) => {
      const added = D.addProblem(s, t, { conv: conversationId() });
      return pending ? { ...added, pending: null } : { ...added, current: s.current ?? t.id };
    });
    if (!pending) return this.isOpen && this.render();
    this.editorFor = null;
    this.tab = 'expected';
    if (this.isOpen) return this.render();
    this.say(`SQL task ready: ${t.title}`, 'ok', { label: 'Open SQL practice', run: () => this.open() });
  }

  async takeReview(review) {
    const id = this.state.pending?.id;
    const t = this.state.problems[id];
    await this.update((s) => ({ ...D.addSubmission(s, id, review, { conv: conversationId() }), pending: null }));
    if (t && review.mistakes.length) await addPracticeMistakes('sql', t, review);
    this.say(`Judged: ${S.SQL_VERDICT[review.verdict]}${review.mistakes.length ? ` · ${review.mistakes.length} mistake${review.mistakes.length === 1 ? '' : 's'} added to your revision` : ''}`, review.verdict === 'correct' ? 'ok' : 'warn');
    if (this.isOpen) this.render();
  }
}
