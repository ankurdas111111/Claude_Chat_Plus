// Plan tab: the learning coordinator. Today (next best lesson + the day's queue), Learn (one topic: modes, C++ bridge,
// session record), Roadmap (four tracks + deferred Java), Review, Drills, Progress. Claude teaches in the chat;
// prompts are only inserted, never sent. Logic and data: src/prep/plan.js.
import {
  PLAN_KEY, loadPlan, relearnPending, lastOutcome, previewSession, trackCounts, TRACKS, PATH, TOPIC_BY_ID, ALL_TOPICS, MASTERY, MASTERY_HELP, MISTAKE_CATS, MISTAKE_LABEL, MODES, MODE_MINUTES,
  stateOf, masteryLabel, stageLabel, setNote, isDue, dueTopics, startedTopics, durableTopics, trackPct, trackUnlocked, currentTrack,
  missingPrereqs, prereqMet, recordSession, dropMistake, recommend, repeatedMistakes, relatedMistakes, mistakeTotals, capstoneStatus, markMilestone,
  modeFor, planPrompt, capstonePrompt, projectUpdate,
} from '../prep/plan.js';
import { CONCEPT_BY_ID } from '../prep/concepts.js';
import { DRILLS_KEY, normalizeDrills } from '../prep/drills.js';
import { drills, drillsToday } from './drills-view.js';
import { h, store, onTablistKey, insertFailed } from './dom.js';

const SECTIONS = [
  ['today', 'Today'],
  ['learn', 'Learn'],
  ['roadmap', 'Roadmap'],
  ['review', 'Review'],
  ['drills', 'Drills'],
  ['progress', 'Progress'],
];
const KIND_LABEL = { gap: 'Prerequisite check', review: 'Review due', relearn: 'Relearn', mistake: 'Repeated mistake', lesson: 'Lesson', transfer: 'Transfer' };
const MODE_ORDER = ['understand', 'diagnose', 'trace', 'reconstruct', 'transfer', 'translate', 'design'];
const MODE_SHORT = { understand: 'Understand', diagnose: 'Diagnose', trace: 'Trace', reconstruct: 'Reconstruct', transfer: 'Transfer', translate: 'Translate', design: 'Design' };
const fmtDate = (at) => new Date(at).toLocaleDateString([], { day: 'numeric', month: 'short' });

/**
 * actions: { insert(text) → Promise, evidence(kind, conceptIds, detail), copy(text) → Promise<bool>, toast(text, tone),
 *            run(runnerRequest) → Promise<runnerResponse> }
 * state:   { section, track, topic, query, pending: { [topicId]: mode }, drill, drillDeck } (kept between renders)
 */
export async function renderPlan(actions, state, rerender) {
  let plan;
  let drillData;
  try {
    // Strict reads: a failed read must never look like an empty plan that the next save would write over the real one.
    // (First run after the companion script: its progress is adopted and saved under ccpPlan on the first change.)
    plan = await loadPlan(store.read);
    drillData = await store.read(DRILLS_KEY, null);
  } catch {
    return h(
      'div',
      { class: 'view plan' },
      h('p', { class: 'warn', role: 'alert' }, 'Could not read your study plan: browser storage is unavailable. Nothing was changed, and saving is off until this works.'),
      h('div', { class: 'bar' }, h('button', { type: 'button', class: 'btn small primary', 'data-k': 'plan-retry', 'data-autofocus': '', onClick: () => rerender() }, 'Retry')),
    );
  }
  /** Write the plan; true when it was saved. redraw: false lets the caller update its own state first. */
  const save = async (next, { redraw = true } = {}) => {
    const ok = await store.set(PLAN_KEY, next);
    if (!ok) actions.toast('Could not save your progress: browser storage is unavailable or full.', 'error');
    if (redraw) rerender();
    return ok;
  };
  if (state.section === 'topics') state.section = 'roadmap'; // the version-1 name of the section
  state.section ??= 'today';
  state.track ??= currentTrack(plan).id;
  state.pending ??= {};
  const evidence = await store.get('ccpEvidence', []);
  const saveDrills = async (next) => {
    if (!(await store.set(DRILLS_KEY, next))) actions.toast('Could not save your drill result: browser storage is unavailable or full.', 'error');
    rerender();
  };
  const ctx = { plan, save, actions, state, rerender, drills: normalizeDrills(drillData), evidence, saveDrills };
  const tabs = h(
    'div',
    { class: 'bar chips', role: 'tablist', 'aria-label': 'Plan sections', onKeydown: onTablistKey },
    SECTIONS.map(([id, label]) => {
      const on = state.section === id;
      return h('button', { type: 'button', role: 'tab', 'data-tab': id, tabindex: on ? '0' : '-1', class: `chip${on ? ' on' : ''}`, 'aria-selected': String(on), onClick: () => ((state.section = id), id !== 'learn' && (state.topic = null), rerender()) }, label);
    }),
  );
  const body = { today, learn, roadmap, review, drills, progress }[state.section]?.(ctx) ?? today(ctx);
  return h('div', { class: 'view plan' }, tabs, body);
}

const openTopic = (ctx, id) => () => ((ctx.state.topic = id), (ctx.state.section = 'learn'), (ctx.state.saved = null), ctx.rerender());

/** Insert a session prompt (never sends) and open its record form. */
async function start(ctx, id, mode) {
  const text = planPrompt(ctx.plan, id, mode);
  const begin = () => {
    ctx.state.pending[id] = mode;
    ctx.state.saved = null;
    ctx.state.topic = id;
    ctx.state.section = 'learn';
    ctx.rerender();
  };
  try {
    await ctx.actions.insert(text);
    ctx.actions.toast('Added to the message box. Read it, then send when ready. Record the session here afterwards.');
    begin();
  } catch {
    insertFailed(ctx.actions, text, begin);
  }
}

function ladder(s) {
  return h(
    'div',
    { class: 'pl-ladder', role: 'img', 'aria-label': `Mastery ladder: shown ${masteryLabel(s.mastery)}, of ${MASTERY.slice(1).join(', ')}` },
    MASTERY.slice(1).map((label, i) => h('span', { class: `pl-rung${s.mastery > i ? ' on' : ''}`, title: MASTERY_HELP[i + 1] }, label)),
  );
}

function topicRow(ctx, t) {
  const s = stateOf(ctx.plan, t.id);
  const due = isDue(ctx.plan, t.id);
  return h(
    'div',
    { class: `problem plan-topic st-${s.mastery >= 3 ? 'learned' : s.mastery || s.stage ? 'learning' : 'new'}`, 'data-topic': t.id },
    h(
      'div',
      { class: 'concept-row' },
      h('span', { class: 'st-icon', 'aria-hidden': 'true' }, s.mastery >= 4 ? '●' : s.mastery >= 1 ? '◐' : s.stage ? '◌' : '○'),
      h('button', { type: 'button', class: 'jump pname', onClick: openTopic(ctx, t.id) }, t.title),
      due ? h('span', { class: 'badge-rev' }, 'review due') : null,
      relearnPending(ctx.plan, t.id) ? h('span', { class: 'badge-rev' }, 'relearn') : null,
      h('span', { class: 'lvl-chip', title: s.stage && !s.mastery ? `Earlier self-grade: ${stageLabel(s.stage)} (not yet shown)` : MASTERY_HELP[s.mastery] }, s.mastery || !s.stage ? masteryLabel(s.mastery) : `${stageLabel(s.stage)} (earlier)`),
    ),
    relearnNote(ctx.plan, t.id, 'warn pfocus'),
    h('p', { class: 'meta pfocus' }, t.when ? `${t.why} When: ${t.when}` : t.why),
  );
}

/** "Relearn: could not recall on 3 Dec, due 4 Dec" (word first, colour second). */
function relearnLine(plan, id) {
  const o = lastOutcome(plan, id);
  const s = stateOf(plan, id);
  return `Relearn: could not recall on ${fmtDate(o.at)}${s.dueAt ? `, due ${fmtDate(s.dueAt)}` : ''}`;
}

/** The relearn line for a topic waiting to be relearned, else nothing. */
function relearnNote(plan, id, cls = 'warn') {
  return relearnPending(plan, id) ? h('p', { class: cls }, relearnLine(plan, id)) : null;
}

function pathView(ctx, counts = false) {
  const cur = currentTrack(ctx.plan).id;
  return h(
    'ol',
    { class: 'pl-path', 'aria-label': 'Learning path' },
    PATH.map((tr) => {
      const open = trackUnlocked(ctx.plan, tr.id);
      const pct = trackPct(ctx.plan, tr.id);
      const c = trackCounts(ctx.plan, tr.id);
      const status = tr.id === cur ? 'Current' : pct === 100 ? 'Done' : open ? 'Open' : 'Locked';
      return h(
        'li',
        { class: `pl-step${tr.id === cur ? ' cur' : ''}${open ? '' : ' locked'}` },
        h('button', { type: 'button', class: 'jump', onClick: () => ((ctx.state.section = 'roadmap'), (ctx.state.track = tr.id), (ctx.state.topic = null), ctx.rerender()) }, h('span', { class: 'pl-num', 'aria-hidden': 'true' }, String(tr.step)), h('span', { class: 'pl-name' }, tr.name)),
        h('span', { class: 'meta' }, tr.tagline),
        h('span', { class: 'lvl-chip' }, status),
        h('progress', { class: 'pl-bar', max: '100', value: String(pct), 'aria-label': `${tr.name}: ${pct}% of topics used on your own` }),
        counts ? h('span', { class: 'meta pl-counts', title: 'Used on your own: a topic at Apply or Transfer. Still fresh: not yet due for review.' }, `Used on your own: ${c.shown} of ${c.total} · still fresh: ${c.retained}${c.shown > c.retained ? ` · due for review: ${c.shown - c.retained}` : ''}`) : null,
      );
    }),
  );
}

function today(ctx) {
  const { plan } = ctx;
  const queue = recommend(plan);
  const [first, ...rest] = queue;
  const minutes = h(
    'select',
    { class: 'status-sel', 'aria-label': 'Daily study target', onChange: (e) => ctx.save({ ...plan, dailyMinutes: Number(e.target.value) || 45 }) },
    [30, 45, 60, 90].map((m) => h('option', { value: String(m) }, `${m} min a day`)),
  );
  minutes.value = String(plan.dailyMinutes);
  const missing = first ? missingPrereqs(plan, first.topic.id) : [];
  const total = queue.reduce((n, i) => n + i.minutes, 0);
  const relearning = ALL_TOPICS.filter((t) => relearnPending(plan, t.id) && !queue.some((i) => i.topic.id === t.id));
  return h(
    'div',
    { class: 'scroll stack' },
    first
      ? h(
          'div',
          { class: 'focus pl-next', 'data-kind': first.kind },
          h('span', { class: 'meta' }, `${first.kind === 'lesson' ? 'Your next lesson' : KIND_LABEL[first.kind]} · ${first.topic.trackName}`),
          h('strong', { class: 'plan-title' }, first.topic.title),
          h('p', { class: 'meta' }, first.topic.why),
          h('p', { class: 'meta' }, first.reason),
          relearnNote(plan, first.topic.id),
          h('p', { class: 'meta' }, `${missing.length ? `Missing first: ${missing.map((p) => p.title).join(', ')}` : 'Prerequisites met'} · ${MODE_SHORT[first.mode]} · about ${first.minutes} minutes`),
          h(
            'div',
            { class: 'bar' },
            h('button', { type: 'button', class: 'btn small primary', 'data-autofocus': '', onClick: () => start(ctx, first.topic.id, first.mode) }, 'Start with Claude'),
            h('button', { type: 'button', class: 'btn small', onClick: openTopic(ctx, first.topic.id) }, 'Open lesson'),
          ),
        )
      : null,
    rest.length
      ? h(
          'div',
          { class: 'stack' },
          h('span', { class: 'meta' }, `Then, within ${plan.dailyMinutes} minutes (${total} planned):`),
          rest.map((it) => [
            h(
              'div',
              { class: 'concept-row pl-q', 'data-topic': it.topic.id },
              h('button', { type: 'button', class: 'jump pname', title: it.reason, onClick: openTopic(ctx, it.topic.id) }, it.topic.title),
              h('span', { class: 'lvl-chip' }, `${KIND_LABEL[it.kind]} · ${MODE_SHORT[it.mode]} · ${it.minutes}m`),
              h('button', { type: 'button', class: 'btn small', 'aria-label': `Start ${it.topic.title}`, onClick: () => start(ctx, it.topic.id, it.mode) }, 'Start'),
            ),
            relearnNote(plan, it.topic.id),
          ]),
        )
      : null,
    relearning.length ? h('div', { class: 'stack' }, h('span', { class: 'meta' }, `Relearn (${relearning.length})`), relearning.map((t) => topicRow(ctx, t))) : null,
    h('div', { class: 'bar' }, minutes, h('span', { class: 'meta' }, 'Reviews and gaps come before new material.')),
    h('span', { class: 'meta' }, 'Learning path'),
    pathView(ctx),
    drillsToday(ctx),
  );
}

function bridgeTable(t) {
  if (!t.bridge?.length) return null;
  return h(
    'div',
    { class: 'stack' },
    h('span', { class: 'meta' }, 'From C++'),
    h('div', { class: 'pl-tablewrap' }, h('table', { class: 'pl-table' }, h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'C++'), h('th', { scope: 'col' }, 'Java'))), h('tbody', {}, t.bridge.map(([c, j]) => h('tr', {}, h('td', {}, h('code', {}, c)), h('td', {}, h('code', {}, j))))))),
    t.diffs?.length ? h('ul', { class: 'pl-diffs' }, t.diffs.map((d) => h('li', {}, d))) : null,
  );
}

function syntaxCard(t) {
  const x = t.syntax;
  if (!x) return null;
  return h(
    'details',
    { class: 'pl-syntax' },
    h('summary', {}, 'Syntax card'),
    h('pre', {}, h('code', {}, x.code)),
    h('dl', {}, [['Purpose', x.purpose], ['C++', x.cpp], ['Usage', x.usage], ['Common mistake', x.mistake]].map(([k, v]) => [h('dt', {}, k), h('dd', {}, v)])),
  );
}

/** The preview line under the form: what saving would do, from a dry run of recordSession (never stored). */
export function previewText(p) {
  if (!p.ok) return p.reason === 'hints' ? 'Choose how many hints you used.' : 'Tick what you showed, add a mistake, or mark that you could not recall it.';
  return `Saves: ${p.relearn ? 'Relearn, ' : ''}${p.label}, back in ${p.interval} day${p.interval === 1 ? '' : 's'}.`;
}

const EVIDENCE = [
  ['explain', 'I explained the concept in my own words'],
  ['trace', 'I predicted the output or state correctly'],
  ['reconstruct', 'I wrote the code without looking'],
  ['transfer', 'I applied it to a new example'],
];

/** The session-completion record: learner-confirmed evidence, hints and mistakes. The draft lives in planState, so a re-render keeps it. */
function recordForm(ctx, t) {
  const pendingMode = ctx.state.pending[t.id];
  if (ctx.state.draft?.topic !== t.id) ctx.state.draft = { topic: t.id, open: false, checks: {}, hints: null, forgot: false, mistakes: [], cat: MISTAKE_CATS[0][0], note: '', mode: null };
  const d = ctx.state.draft;
  const mistakes = d.mistakes;
  const hintErr = h('p', { class: 'err', id: `hints-err-${t.id}`, role: 'alert' });
  const preview = h('p', { class: 'meta pl-preview', 'data-k': 'preview' });
  const outcome = () => {
    const typed = d.note.trim();
    const o = { mode: mode.value, forgot: d.forgot, hints: d.hints ?? undefined, mistakes: typed ? [...mistakes, { cat: d.cat, note: typed }] : mistakes };
    for (const [k] of EVIDENCE) o[k] = !!d.checks[k];
    return o;
  };
  const update = () => {
    hintErr.textContent = '';
    preview.textContent = previewText(previewSession(ctx.plan, t.id, outcome()));
  };
  const checks = EVIDENCE.map(([k, label]) => {
    const box = h('input', { type: 'checkbox', name: k, onChange: () => ((d.checks[k] = box.checked), update()) });
    box.checked = !!d.checks[k];
    return h('label', { class: 'pl-check' }, box, ' ', label);
  });
  const radios = [['0', 'None'], ['1', 'One'], ['2', 'Several']].map(([v, label]) => {
    const r = h('input', { type: 'radio', name: `hints-${t.id}`, value: v, onChange: () => ((d.hints = Number(v)), update()) });
    r.checked = d.hints === Number(v);
    return [r, h('label', { class: 'pl-check' }, r, ' ', label)];
  });
  const forgot = h('input', { type: 'checkbox', name: 'forgot', onChange: () => ((d.forgot = forgot.checked), update()) });
  forgot.checked = d.forgot;
  const list = h('ul', { class: 'pl-mistakes', 'aria-live': 'polite' });
  const cat = h('select', { class: 'status-sel', 'aria-label': 'Mistake category', onChange: () => ((d.cat = cat.value), update()) }, MISTAKE_CATS.map(([id, label, help]) => h('option', { value: id, title: help }, label)));
  cat.value = d.cat;
  const note = h('input', { class: 'search grow', type: 'text', maxlength: '200', placeholder: 'What went wrong (e.g. compared Strings with ==)', 'aria-label': 'Mistake', value: d.note, onInput: () => ((d.note = note.value), update()) });
  const drawList = () => {
    list.replaceChildren(...mistakes.map((m, i) => h('li', {}, `${MISTAKE_LABEL[m.cat]}${m.note ? `: ${m.note}` : ''} `, h('button', { type: 'button', class: 'icon', 'aria-label': `Remove mistake ${i + 1}`, onClick: () => (mistakes.splice(i, 1), drawList(), update()) }, '✕'))));
  };
  const addMistake = () => {
    if (!note.value.trim()) return;
    mistakes.push({ cat: cat.value, note: note.value.trim() });
    note.value = d.note = '';
    drawList();
    update();
    note.focus();
  };
  note.addEventListener('keydown', (e) => e.key === 'Enter' && (e.preventDefault(), addMistake()));
  const mode = h('select', { class: 'status-sel', 'aria-label': 'Session mode', onChange: () => (d.mode = mode.value) }, MODE_ORDER.map((m) => h('option', { value: m }, MODE_SHORT[m])));
  mode.value = d.mode ?? pendingMode ?? modeFor(ctx.plan, t.id);
  const saveBtn = h('button', { type: 'button', class: 'btn small primary', onClick: () => saveSession() }, 'Save session');
  const saveSession = async () => {
    if (saveBtn.disabled) return; // a save is under way
    if (note.value.trim()) addMistake();
    const o = outcome();
    const p = previewSession(ctx.plan, t.id, o);
    if (!p.ok) {
      if (p.reason === 'hints') {
        hintErr.textContent = 'Choose how many hints you used, or tick that you could not recall it.';
        radios[0][0].focus();
      } else ctx.actions.toast(previewText(p), 'warn');
      return;
    }
    const r = recordSession(ctx.plan, t.id, o);
    saveBtn.disabled = true;
    // A failed write must keep the answers and never say "Saved" (store.set reports failure, it does not throw).
    const ok = await Promise.resolve(ctx.save(r.plan, { redraw: false })).catch(() => false);
    if (!ok) {
      saveBtn.disabled = false;
      ctx.actions.toast('Could not save the session: browser storage is unavailable or full. Your answers are kept; try Save again.', 'warn');
      return;
    }
    // Cleared before the view is redrawn, so the redrawn form can never offer the same session to save again.
    delete ctx.state.pending[t.id];
    ctx.state.draft = null;
    const s = stateOf(r.plan, t.id);
    const text = `Saved: ${masteryLabel(s.mastery)} · next review in ${r.interval} day${r.interval === 1 ? '' : 's'}.`;
    // The form stays open with what was saved, so keyboard focus stays on Save instead of falling to the page.
    ctx.state.saved = { topic: t.id, text };
    ctx.rerender();
    if (r.evidenceKind && t.concepts.length) await Promise.resolve(ctx.actions.evidence(r.evidenceKind, t.concepts, `Plan: ${t.title} (${MODE_SHORT[o.mode] ?? 'session'})`)).catch(() => {});
    ctx.actions.toast(`${t.title}: ${text}`); // the toast is the one screen-reader announcement
    saveBtn.disabled = false;
  };
  drawList();
  update();
  const saved = ctx.state.saved?.topic === t.id ? ctx.state.saved.text : '';
  const details = h(
    'details',
    { class: 'focus pl-record', open: !!pendingMode || !!saved || d.open },
    h('summary', { onClick: () => (d.open = !details.open) }, pendingMode ? 'Record this session (after Claude has reviewed your answers)' : 'Record a session'),
    saved ? h('p', { class: 'meta pl-saved' }, saved) : null,
    h('p', { class: 'meta' }, 'Only what you showed counts. Claude\'s last message in the session lists it for you. Code Claude reviewed is not compiled: ▶ Run it if the result matters.'),
    h('div', { class: 'bar' }, h('span', { class: 'meta' }, 'Mode'), mode),
    h('fieldset', { class: 'pl-fs' }, h('legend', {}, 'What you showed'), checks),
    h('fieldset', { class: 'pl-fs pl-row', 'aria-describedby': hintErr.id }, h('legend', {}, 'Hints needed'), radios.map(([, label]) => label), hintErr),
    h('fieldset', { class: 'pl-fs' }, h('legend', {}, 'Could not recall'), h('label', { class: 'pl-check' }, forgot, ' I could not recall it (relearn a smaller piece tomorrow)')),
    h('fieldset', { class: 'pl-fs' }, h('legend', {}, 'Mistakes'), h('div', { class: 'bar' }, cat, note, h('button', { type: 'button', class: 'btn small', onClick: addMistake }, 'Add')), list),
    h('div', { class: 'bar pl-foot' }, preview, saveBtn),
  );
  return details;
}

function learn(ctx) {
  const id = ctx.state.topic && TOPIC_BY_ID[ctx.state.topic] ? ctx.state.topic : recommend(ctx.plan)[0]?.topic.id;
  const t = TOPIC_BY_ID[id];
  if (!t) return h('p', { class: 'empty' }, 'Pick a topic in Roadmap.');
  const { plan } = ctx;
  const s = stateOf(plan, t.id);
  const prereqs = t.prereqs.map((p) => TOPIC_BY_ID[p]).filter(Boolean);
  const missing = missingPrereqs(plan, t.id);
  const concepts = t.concepts.map((c) => CONCEPT_BY_ID[c]?.label).filter(Boolean);
  const gaps = relatedMistakes(plan, t.id);
  const tr = TRACKS.find((x) => x.id === t.track);
  const note = h('input', { class: 'search grow', type: 'text', placeholder: 'A memory cue, a correction to remember…', 'aria-label': `Memory cue for ${t.title}`, value: s.note });
  const saveNote = async () => {
    await ctx.save(setNote(plan, t.id, note.value));
    ctx.actions.toast('Memory cue saved.');
  };
  note.addEventListener('keydown', (e) => e.key === 'Enter' && (e.preventDefault(), saveNote()));
  const recommended = modeFor(plan, t.id);
  const modes = MODE_ORDER.filter((m) => m !== 'design' || t.track === 'lld' || t.track === 'spring' || t.track === 'java-essentials');
  return h(
    'div',
    { class: 'scroll stack' },
    h('div', { class: 'bar' }, h('button', { type: 'button', class: 'btn small', onClick: () => ((ctx.state.topic = null), (ctx.state.section = 'roadmap'), (ctx.state.track = t.track), ctx.rerender()) }, `← ${tr?.name ?? 'Roadmap'}`)),
    h('strong', { class: 'plan-title' }, t.title),
    h('p', { class: 'pat' }, t.why),
    h('p', { class: 'meta' }, `You must be able to: ${t.apply}`),
    t.when ? h('p', { class: 'meta' }, `Deferred. Learn it when: ${t.when}`) : null,
    ladder(s),
    relearnNote(plan, t.id),
    h('p', { class: 'meta' }, `${masteryLabel(s.mastery)}${s.stage ? ` · earlier self-grade ${stageLabel(s.stage)} (not yet shown)` : ''} · ${s.attempts} session${s.attempts === 1 ? '' : 's'} · ${s.hints} hint${s.hints === 1 ? '' : 's'}${s.dueAt ? ` · next review ${fmtDate(s.dueAt)}` : ''}`),
    prereqs.length ? h('p', { class: 'meta' }, 'Needs: ', prereqs.map((p, i) => [i ? ', ' : '', h('button', { type: 'button', class: 'jump inline', onClick: openTopic(ctx, p.id) }, p.title), prereqMet(plan, p.id) ? ' ✓' : ' (not yet shown)'])) : null,
    missing.length ? h('p', { class: 'warn' }, `Not yet shown: ${missing.map((p) => p.title).join(', ')}. The prompt asks Claude to check only these first.`) : null,
    h(
      'div',
      { class: 'focus' },
      h('span', { class: 'meta' }, 'Start a session with Claude (inserted into the message box, not sent)'),
      h(
        'div',
        { class: 'bar' },
        modes.map((m) => h('button', { type: 'button', class: `btn small${m === recommended ? ' primary' : ''}`, 'data-mode': m, title: `${MODES[m]} · about ${MODE_MINUTES[m]} min`, onClick: () => start(ctx, t.id, m) }, m === 'translate' ? (t.track === 'spring' ? 'From Rails / Express' : 'From C++') : MODE_SHORT[m])),
      ),
      h('p', { class: 'meta' }, `Suggested now: ${MODES[recommended]}.`),
    ),
    gaps.length ? h('div', { class: 'stack' }, h('span', { class: 'meta' }, 'Known gaps Claude will test'), h('ul', { class: 'pl-diffs' }, gaps.map((m) => h('li', {}, `${MISTAKE_LABEL[m.cat]}${m.note ? `: ${m.note}` : ''}${m.topic !== t.id ? ` (${TOPIC_BY_ID[m.topic]?.title})` : ''}`)))) : null,
    bridgeTable(t),
    syntaxCard(t),
    recordForm(ctx, t),
    s.mistakes.length
      ? h('details', { class: 'pl-syntax' }, h('summary', {}, `Mistakes on this topic (${s.mistakes.length})`), h('ul', { class: 'pl-mistakes' }, s.mistakes.map((m, i) => h('li', {}, `${fmtDate(m.at)} · ${MISTAKE_LABEL[m.cat]}${m.note ? `: ${m.note}` : ''} `, h('button', { type: 'button', class: 'icon', 'aria-label': `Forget mistake ${i + 1}`, title: 'Fixed, or recorded by mistake', onClick: () => ctx.save(dropMistake(plan, t.id, i)) }, '✕')))))
      : null,
    h('div', { class: 'bar' }, note, h('button', { type: 'button', class: 'btn small', onClick: saveNote }, 'Save cue')),
    concepts.length ? h('p', { class: 'meta' }, `Counts on the concept map for: ${concepts.join(', ')}`) : null,
  );
}

function roadmap(ctx) {
  const { state, plan } = ctx;
  const track = TRACKS.find((t) => t.id === state.track) ?? TRACKS[0];
  const q = (state.query ?? '').trim().toLowerCase();
  const list = track.topics.map((t) => TOPIC_BY_ID[t.id]).filter((t) => !q || `${t.title} ${t.why} ${t.apply}`.toLowerCase().includes(q));
  const search = h('input', { class: 'search', type: 'search', placeholder: `Find a topic in ${track.name}…`, 'aria-label': 'Find a topic', value: state.query ?? '', onInput: (e) => ((state.query = e.target.value), ctx.rerender()) });
  const open = trackUnlocked(plan, track.id);
  const i = PATH.findIndex((t) => t.id === track.id);
  return h(
    'div',
    { class: 'stack fill' },
    h(
      'div',
      { class: 'bar chips', role: 'tablist', 'aria-label': 'Tracks', onKeydown: onTablistKey },
      TRACKS.map((t) =>
        h('button', { type: 'button', role: 'tab', 'data-tab': t.id, tabindex: t.id === track.id ? '0' : '-1', class: `chip${t.id === track.id ? ' on' : ''}`, 'aria-selected': String(t.id === track.id), title: t.deferred ? t.tagline : `${t.step}. ${t.name}${trackUnlocked(plan, t.id) ? '' : ' (locked)'}`, onClick: () => {
          state.track = t.id;
          state.query = '';
          t.deferred ? ctx.rerender() : ctx.save({ ...plan, activeTrack: t.id });
        } }, t.deferred ? t.short : `${t.step}. ${t.short}`),
      ),
    ),
    h('p', { class: 'meta' }, track.intro),
    h('p', { class: 'meta' }, `How Claude teaches here: ${track.approach}`),
    !open ? h('p', { class: 'warn' }, `Locked: opens when 75% of ${PATH[i - 1].name} is shown at Reproduce. You can still open any topic.`) : null,
    search,
    h('div', { class: 'scroll' }, list.length ? list.map((t) => topicRow(ctx, t)) : h('p', { class: 'empty' }, 'No topic in this track matches.')),
  );
}

function review(ctx) {
  const { plan } = ctx;
  const due = dueTopics(plan);
  const repeated = repeatedMistakes(plan);
  const weak = ALL_TOPICS.filter((t) => {
    const s = stateOf(plan, t.id);
    return s.mastery > 0 && s.mastery < 3 && s.mistakes.length && !due.includes(t);
  });
  return h(
    'div',
    { class: 'scroll stack' },
    h('p', { class: 'meta' }, 'Recall from memory first, let Claude check it, then record what you showed.'),
    h('span', { class: 'meta' }, `Due (${due.length})`),
    due.length ? due.map((t) => topicRow(ctx, t)) : h('p', { class: 'empty' }, 'Nothing is due.'),
    repeated.length
      ? h('div', { class: 'stack' }, h('span', { class: 'meta' }, 'Repeated mistakes'), repeated.map((r) => h('div', { class: 'concept-row' }, h('button', { type: 'button', class: 'jump pname', onClick: openTopic(ctx, r.topic.id) }, r.topic.title), h('span', { class: 'lvl-chip' }, `${r.count}× ${MISTAKE_LABEL[r.cat]}`), h('button', { type: 'button', class: 'btn small', onClick: () => start(ctx, r.topic.id, 'diagnose') }, 'Diagnose'))))
      : null,
    weak.length ? h('div', { class: 'stack' }, h('span', { class: 'meta' }, 'Weak: shown with mistakes, not yet independent'), weak.map((t) => topicRow(ctx, t))) : null,
  );
}

function progress(ctx) {
  const { plan } = ctx;
  const counts = [0, 0, 0, 0, 0];
  for (const t of ALL_TOPICS) counts[stateOf(plan, t.id).mastery] += 1;
  const totals = mistakeTotals(plan);
  const cap = capstoneStatus(plan);
  const recent = plan.sessions.filter((x) => TOPIC_BY_ID[x.topic]).slice(0, 8);
  return h(
    'div',
    { class: 'scroll stack' },
    h('p', { class: 'meta' }, `${startedTopics(plan).length} topics started · ${durableTopics(plan).length} used on your own (Apply or Transfer) · ${dueTopics(plan).length} due for review. Built only from what you did here; a topic moves down again when you can't recall it.`),
    pathView(ctx, true),
    h(
      'div',
      { class: 'stack' },
      h('span', { class: 'meta' }, 'Mastery (topics)'),
      h('div', { class: 'bar' }, MASTERY.slice(1).map((label, i) => h('span', { class: 'lvl-chip', title: MASTERY_HELP[i + 1] }, `${label}: ${counts[i + 1]}`))),
      // The stage names alone are jargon: say what each one means, in order.
      h('p', { class: 'meta' }, MASTERY.slice(1).map((label, i) => `${label}: ${MASTERY_HELP[i + 1].replace(/^Can /, 'can ').toLowerCase()}`).join(' → ')),
    ),
    h('div', { class: 'stack' }, h('span', { class: 'meta' }, 'Mistakes by category'), h('div', { class: 'bar' }, MISTAKE_CATS.map(([id, label]) => h('span', { class: 'lvl-chip' }, `${label}: ${totals[id]}`)))),
    h(
      'div',
      { class: 'stack pl-capstone' },
      h('span', { class: 'meta' }, 'Wallet & Payment Ledger: one project that grows with what you learn'),
      cap.map((m, i) =>
        h(
          'div',
          { class: `concept-row pl-ms st-${m.status === 'done' ? 'learned' : m.status === 'ready' ? 'learning' : 'new'}`, 'data-ms': m.id },
          h('span', { class: 'st-icon', 'aria-hidden': 'true' }, m.status === 'done' ? '●' : m.status === 'ready' ? '◐' : '○'),
          h('span', { class: 'pname', title: m.task }, `${i + 1}. ${m.title}`),
          h('span', { class: 'lvl-chip', title: m.missing.length ? `Needs: ${m.missing.map((x) => x.title).join(', ')}` : m.task }, m.status === 'done' ? 'built' : m.status),
          m.status === 'ready'
            ? h('button', { type: 'button', class: 'btn small', onClick: async () => {
                const text = capstonePrompt(plan, m);
                try {
                  await ctx.actions.insert(text);
                  ctx.actions.toast('Added to the message box. Mark the milestone built once it works.');
                } catch {
                  insertFailed(ctx.actions, text);
                }
              } }, 'Build with Claude')
            : null,
          m.status !== 'locked' ? h('button', { type: 'button', class: 'btn small', 'aria-pressed': String(m.status === 'done'), onClick: () => ctx.save(markMilestone(plan, m.id, m.status !== 'done')) }, m.status === 'done' ? 'Undo' : 'Mark built') : null,
        ),
      ),
    ),
    recent.length
      ? h('div', { class: 'stack' }, h('span', { class: 'meta' }, 'Recent sessions'), h('ul', { class: 'pl-diffs' }, recent.map((x) => h('li', {}, `${fmtDate(x.at)} · ${TOPIC_BY_ID[x.topic].title} · ${x.grade ? `self-grade ${x.grade}` : `${MODE_SHORT[x.mode] ?? 'session'}: ${x.forgot ? 'not recalled' : masteryLabel(x.level)}${x.hints ? `, ${x.hints === 2 ? 'several hints' : '1 hint'}` : ''}`}`))))
      : null,
    h(
      'div',
      { class: 'bar' },
      h('button', { type: 'button', class: 'btn small', title: 'A Markdown snapshot to paste into your Claude Project mentor chat', onClick: async () => ctx.actions.toast((await ctx.actions.copy(projectUpdate(plan))) ? 'Copied. Paste it into your Claude Project chat.' : 'Could not copy.', 'ok') }, 'Copy update for Claude Project'),
    ),
    h('p', { class: 'meta' }, 'Plan progress is part of the backup in the workspace Progress view (export and import there; older backups still import).'),
  );
}
