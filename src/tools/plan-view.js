// Plan tab: what to study next (Java for LLD, Java for DSA, LLD, Spring Boot), tutor prompts that make you
// retrieve and apply, honest self-grades on a spaced schedule. Logic and data: src/prep/plan.js.
import { PLAN_KEY, LEGACY_PLAN_KEY, TRACKS, TOPIC_BY_ID, ALL_TOPICS, GRADES, EVIDENCE_FOR_GRADE, normalizePlan, stateOf, stageLabel, gradeTopic, setNote, dueTopics, startedTopics, durableTopics, nextTopic, trackPct, planPrompt, projectUpdate } from '../prep/plan.js';
import { CONCEPT_BY_ID } from '../prep/concepts.js';
import { DRILLS_KEY, normalizeDrills } from '../prep/drills.js';
import { drills, drillsToday } from './drills-view.js';
import { h, store, onTablistKey } from './dom.js';

const SECTIONS = [
  ['today', 'Today'],
  ['drills', 'Drills'],
  ['topics', 'Topics'],
  ['review', 'Review'],
  ['progress', 'Progress'],
];

/**
 * actions: { insert(text) → Promise, evidence(kind, conceptIds, detail), copy(text) → Promise<bool>, toast(text, tone),
 *            run(runnerRequest) → Promise<runnerResponse> }
 * state:   { section, track, topic, query, drill, drillDeck } (kept by the panel between renders)
 */
export async function renderPlan(actions, state, rerender) {
  // First run after the companion script: its progress has the same shape, so it is adopted as is (saved
  // under ccpPlan on the first change; the old key is left alone).
  const plan = normalizePlan((await store.get(PLAN_KEY, null)) ?? (await store.get(LEGACY_PLAN_KEY, null)));
  const save = async (next) => {
    await store.set(PLAN_KEY, next);
    rerender();
  };
  state.section ??= 'today';
  state.track ??= plan.activeTrack;
  const [drillData, evidence] = await Promise.all([store.get(DRILLS_KEY, null), store.get('ccpEvidence', [])]);
  const saveDrills = async (next) => {
    if (!(await store.set(DRILLS_KEY, next))) actions.toast('Could not save your drill result: browser storage is unavailable or full.', 'error');
    rerender();
  };
  const ctx = { plan, save, actions, state, rerender, drills: normalizeDrills(drillData), evidence, saveDrills };
  const tabs = h(
    'div',
    { class: 'bar chips', role: 'tablist', 'aria-label': 'Plan sections', onKeydown: onTablistKey },
    // An open topic belongs to Topics: that tab stays selected while it is shown.
    SECTIONS.map(([id, label]) => {
      const on = (state.topic ? 'topics' : state.section) === id;
      return h('button', { type: 'button', role: 'tab', 'data-tab': id, tabindex: on ? '0' : '-1', class: `chip${on ? ' on' : ''}`, 'aria-selected': String(on), onClick: () => ((state.section = id), (state.topic = null), rerender()) }, label);
    }),
  );
  const body = state.topic && TOPIC_BY_ID[state.topic] ? topicDetail(ctx, TOPIC_BY_ID[state.topic]) : { today, drills, topics, review, progress }[state.section]?.(ctx) ?? today(ctx);
  return h('div', { class: 'view plan' }, tabs, body);
}

const open = (ctx, id) => () => ((ctx.state.topic = id), ctx.rerender());

async function prompt(ctx, id, mode) {
  try {
    await ctx.actions.insert(planPrompt(ctx.plan, id, mode));
    ctx.actions.toast('Added to the message box. Read it, then send when ready.');
  } catch (e) {
    ctx.actions.toast(e.message, 'error');
  }
}

function topicRow(ctx, t) {
  const s = stateOf(ctx.plan, t.id);
  const due = s.dueAt && s.dueAt <= Date.now();
  return h(
    'div',
    { class: `problem plan-topic st-${s.stage >= 3 ? 'learned' : s.stage ? 'learning' : 'new'}`, 'data-topic': t.id },
    h(
      'div',
      { class: 'concept-row' },
      h('span', { class: 'st-icon', 'aria-hidden': 'true' }, s.stage >= 4 ? '●' : s.stage ? '◐' : '○'),
      h('button', { type: 'button', class: 'jump pname', onClick: open(ctx, t.id) }, t.title),
      due ? h('span', { class: 'badge-rev' }, 'review due') : null,
      h('span', { class: 'lvl-chip' }, stageLabel(s.stage)),
    ),
    h('p', { class: 'meta pfocus' }, t.why),
  );
}

function trackBar(ctx, tr) {
  const pct = trackPct(ctx.plan, tr.id);
  return h(
    'div',
    { class: 'stack plan-track' },
    h('div', { class: 'concept-row' }, h('strong', {}, tr.name), h('span', { class: 'spacer' }), h('span', { class: 'meta' }, `${pct}% usable`)),
    h('span', { class: 'lvl', role: 'img', 'aria-label': `${tr.name}: ${pct}% of topics at Usable or above` }, h('span', { style: `width:${pct}%` })),
  );
}

function today(ctx) {
  const { plan } = ctx;
  const due = dueTopics(plan);
  const next = nextTopic(plan);
  const minutes = h(
    'select',
    { class: 'status-sel', 'aria-label': 'Daily study target', onChange: (e) => ctx.save({ ...plan, dailyMinutes: Number(e.target.value) || 45 }) },
    [30, 45, 60, 90].map((m) => h('option', { value: String(m) }, `${m} min a day`)),
  );
  minutes.value = String(plan.dailyMinutes);
  const prereqs = next.prereqs.map((id) => TOPIC_BY_ID[id]?.title).filter(Boolean);
  return h(
    'div',
    { class: 'scroll stack' },
    drillsToday(ctx),
    h('p', { class: 'meta' }, `Topics: ${due.length} due for review · ${startedTopics(plan).length} of ${ALL_TOPICS.length} started · ${durableTopics(plan).length} durable`),
    h(
      'div',
      { class: 'focus' },
      h('span', { class: 'meta' }, due.length ? 'Review first' : 'Recommended next'),
      h('strong', {}, due.length ? due[0].title : next.title),
      h('p', { class: 'meta' }, due.length ? `${due.length} topic${due.length === 1 ? '' : 's'} due. Recall from memory before anything new.` : next.why),
      !due.length && prereqs.length ? h('p', { class: 'meta' }, `Needs: ${prereqs.join(', ')}`) : null,
      h(
        'div',
        { class: 'bar' },
        due.length
          ? h('button', { type: 'button', class: 'btn small primary', onClick: () => prompt(ctx, due[0].id, 'recall') }, 'Recall it in the chat')
          : h('button', { type: 'button', class: 'btn small primary', onClick: () => prompt(ctx, next.id, 'learn') }, 'Start a focused lesson'),
        h('button', { type: 'button', class: 'btn small', onClick: open(ctx, due.length ? due[0].id : next.id) }, 'Open topic'),
      ),
    ),
    h('div', { class: 'bar' }, minutes, h('span', { class: 'meta' }, due.length ? `Start with ${Math.min(due.length, 3)} recall(s), then one new concept.` : 'One new concept, then retrieve an older one.')),
    TRACKS.map((tr) => trackBar(ctx, tr)),
  );
}

function topics(ctx) {
  const { state } = ctx;
  const track = TRACKS.find((t) => t.id === state.track) ?? TRACKS[0];
  const q = (state.query ?? '').trim().toLowerCase();
  const list = track.topics.map((t) => TOPIC_BY_ID[t.id]).filter((t) => !q || `${t.title} ${t.why} ${t.apply}`.toLowerCase().includes(q));
  const search = h('input', { class: 'search', type: 'search', placeholder: `Find a topic in ${track.name}…`, 'aria-label': 'Find a topic', value: state.query ?? '', onInput: (e) => ((state.query = e.target.value), ctx.rerender()) });
  return h(
    'div',
    { class: 'stack', style: 'flex:1 1 auto;min-height:0' },
    h(
      'div',
      { class: 'bar chips', role: 'tablist', 'aria-label': 'Tracks', onKeydown: onTablistKey },
      TRACKS.map((t) =>
        h('button', { type: 'button', role: 'tab', 'data-tab': t.id, tabindex: t.id === track.id ? '0' : '-1', class: `chip${t.id === track.id ? ' on' : ''}`, 'aria-selected': String(t.id === track.id), onClick: () => {
          state.track = t.id;
          state.query = '';
          ctx.save({ ...ctx.plan, activeTrack: t.id });
        } }, t.short),
      ),
    ),
    h('p', { class: 'meta' }, track.intro),
    search,
    h('div', { class: 'scroll' }, list.length ? list.map((t) => topicRow(ctx, t)) : h('p', { class: 'empty' }, 'No topic in this track matches.')),
  );
}

function review(ctx) {
  const due = dueTopics(ctx.plan);
  return h(
    'div',
    { class: 'scroll stack' },
    h('p', { class: 'meta' }, 'Close the explanation, explain the idea or write a small example from memory, let Claude check it, then grade honestly.'),
    due.length ? due.map((t) => topicRow(ctx, t)) : h('p', { class: 'empty' }, 'Nothing is due. Learn the next topic, or practise an old one on a new example.'),
  );
}

function progress(ctx) {
  const { plan } = ctx;
  return h(
    'div',
    { class: 'scroll stack' },
    h('p', { class: 'meta' }, `${startedTopics(plan).length} started · ${durableTopics(plan).length} durable · ${dueTopics(plan).length} due. This is your own practice record, not a certificate.`),
    TRACKS.map((tr) => trackBar(ctx, tr)),
    h(
      'div',
      { class: 'bar' },
      h('button', { type: 'button', class: 'btn small', title: 'A Markdown snapshot to paste into your Claude Project mentor chat', onClick: async () => ctx.actions.toast((await ctx.actions.copy(projectUpdate(plan))) ? 'Copied. Paste it into your Claude Project chat.' : 'Could not copy.', 'ok') }, 'Copy update for Claude Project'),
    ),
    h('p', { class: 'meta' }, 'Plan progress is part of the backup in the workspace Progress view.'),
  );
}

function topicDetail(ctx, t) {
  const { plan } = ctx;
  const s = stateOf(plan, t.id);
  const prereqs = t.prereqs.map((id) => TOPIC_BY_ID[id]).filter(Boolean);
  const weak = prereqs.filter((p) => stateOf(plan, p.id).stage < 2);
  const concepts = t.concepts.map((id) => CONCEPT_BY_ID[id]?.label).filter(Boolean);
  const modes = [
    ['learn', 'Learn', 'One diagnostic question, then a stepwise lesson'],
    ['recall', 'Recall', 'One question you answer from memory'],
    ['apply', 'Apply', 'A 10–15 minute task, no solution given'],
    ['contrast', 'Compare', 'Against the concept it is most often confused with'],
    ['bridge', t.track === 'spring' ? 'From Rails / Express' : 'From C++', t.track === 'spring' ? 'Map it to what you know, and where Spring differs' : 'Translate a C++ pattern into Java yourself'],
  ];
  const note = h('input', { class: 'search', style: 'flex:1 1 180px;width:auto', type: 'text', placeholder: 'A memory cue, a correction, a mistake to watch for…', 'aria-label': `Memory cue for ${t.title}`, value: s.note });
  const saveNote = async () => {
    await ctx.save(setNote(plan, t.id, note.value));
    ctx.actions.toast('Memory cue saved.');
  };
  note.addEventListener('keydown', (e) => e.key === 'Enter' && (e.preventDefault(), saveNote()));
  return h(
    'div',
    { class: 'scroll stack' },
    h('div', { class: 'bar' }, h('button', { type: 'button', class: 'btn small', onClick: () => ((ctx.state.topic = null), ctx.rerender()) }, '← Topics'), h('span', { class: 'meta' }, t.trackName)),
    h('strong', { class: 'plan-title' }, t.title),
    h('p', { class: 'pat' }, t.why),
    h('p', { class: 'meta' }, t.apply),
    h('p', { class: 'meta' }, `${stageLabel(s.stage)} · ${s.attempts} practice session${s.attempts === 1 ? '' : 's'} · ${s.good} recalled · ${s.forgot} forgotten${s.dueAt ? ` · next review ${new Date(s.dueAt).toLocaleDateString([], { day: 'numeric', month: 'short' })}` : ''}`),
    prereqs.length ? h('p', { class: 'meta' }, 'Needs: ', prereqs.map((p, i) => [i ? ', ' : '', h('button', { type: 'button', class: 'jump', style: 'display:inline;padding:0', onClick: open(ctx, p.id) }, p.title), ` (${stageLabel(stateOf(plan, p.id).stage)})`])) : null,
    weak.length ? h('p', { class: 'warn' }, 'Some prerequisites are still new to you; the prompt asks Claude to check them briefly first.') : null,
    h('div', { class: 'focus' }, h('span', { class: 'meta' }, 'Practise in the chat (the prompt goes into the message box; nothing is sent until you send it)'), h('div', { class: 'bar' }, modes.map(([mode, label, title], i) => h('button', { type: 'button', class: `btn small${i === 0 ? ' primary' : ''}`, title, onClick: () => prompt(ctx, t.id, mode) }, label)))),
    h(
      'div',
      { class: 'focus' },
      h('span', { class: 'meta' }, 'After Claude has checked your answer: how did it go? This schedules the next review.'),
      h(
        'div',
        { class: 'bar', role: 'group', 'aria-label': 'Grade your recall' },
        GRADES.map(([g, label]) =>
          h('button', { type: 'button', class: 'btn small', 'data-grade': g, onClick: async () => {
            const next = gradeTopic(plan, t.id, g);
            const kind = EVIDENCE_FOR_GRADE[g];
            // The concept map is a bonus: a failed evidence write must not lose the grade itself.
            if (kind && t.concepts.length) await Promise.resolve(ctx.actions.evidence(kind, t.concepts, `Plan: ${t.title} (${label})`)).catch(() => {});
            const ns = stateOf(next, t.id);
            ctx.actions.toast(`${t.title}: ${stageLabel(ns.stage)} · next review in ${ns.interval} day${ns.interval === 1 ? '' : 's'}.`);
            await ctx.save(next);
          } }, label),
        ),
      ),
      h('p', { class: 'meta' }, '"Easy" means you recalled and used it without help, not that the explanation felt easy.'),
      concepts.length ? h('p', { class: 'meta' }, `Counts on the concept map for: ${concepts.join(', ')}`) : null,
    ),
    h('div', { class: 'bar' }, note, h('button', { type: 'button', class: 'btn small', onClick: saveNote }, 'Save cue')),
  );
}
