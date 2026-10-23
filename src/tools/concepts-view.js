// Concepts tab: Java concept checklist with status, strength from evidence, and what to focus on next.
import { GROUPS, CONCEPT_BY_ID, summarize, focusList, quizPrompt } from '../prep/concepts.js';
import { h, store } from './dom.js';

const STATUS = [
  ['new', 'To learn', '○'],
  ['learning', 'Learning', '◐'],
  ['learned', 'Learned', '●'],
  ['revise', 'Revise', '↻'],
];
const STATUS_LABEL = Object.fromEntries(STATUS.map(([id, label]) => [id, label]));
const STATUS_ICON = Object.fromEntries(STATUS.map(([id, , icon]) => [id, icon]));
const KIND_LABEL = { 'quiz-right': '✓ quiz', 'quiz-wrong': '✗ quiz', mistake: '✗ mistake', compile: '✗ compile', runtime: '✗ runtime', doubt: '? doubt', seen: '· lesson' };

/**
 * actions: { quiz(ids), explain(id), toast(text) }; state: { filter, query, open } (kept by the panel)
 */
export async function renderConcepts(actions, state, rerender) {
  const [events, marks] = await Promise.all([store.get('ccpEvidence', []), store.get('ccpMarks', {})]);
  const rows = summarize(events, marks);
  const focus = focusList(rows);
  const counts = Object.fromEntries(STATUS.map(([id]) => [id, rows.filter((r) => r.status === id).length]));
  const setMark = async (id, value) => {
    const m = { ...(await store.get('ccpMarks', {})) };
    if (value === 'auto') delete m[id];
    else m[id] = value;
    await store.set('ccpMarks', m);
    rerender();
  };

  const filterChip = (id, label) =>
    h('button', { type: 'button', class: `chip${state.filter === id ? ' on' : ''}`, 'aria-pressed': String(state.filter === id), onClick: () => ((state.filter = state.filter === id ? 'all' : id), rerender()) }, label);

  const search = h('input', {
    class: 'search',
    type: 'search',
    placeholder: 'Find a concept…',
    'aria-label': 'Find a concept',
    value: state.query ?? '',
    onInput: () => ((state.query = search.value), drawList()),
  });

  const list = h('div', { class: 'scroll concepts' });
  const drawList = () => {
    const q = (state.query ?? '').trim().toLowerCase();
    const shown = rows.filter((r) => (state.filter === 'all' || !state.filter ? true : state.filter === 'focus' ? focus.some((f) => f.id === r.id) : r.status === state.filter) && (!q || r.label.toLowerCase().includes(q)));
    list.replaceChildren(
      ...GROUPS.map((g) => {
        const items = shown.filter((r) => r.group === g);
        if (!items.length) return null;
        return h('section', { class: 'group' }, h('h3', {}, g), items.map((r) => conceptRow(r)));
      }).filter(Boolean),
      shown.length ? null : h('p', { class: 'empty' }, 'Nothing matches.'),
    );
  };

  const conceptRow = (r) => {
    const open = state.open === r.id;
    const sel = h(
      'select',
      { class: 'status-sel', 'aria-label': `Status of ${r.label}`, title: r.manual ? 'Set by you' : 'Set automatically from your answers, code and doubts', onChange: () => setMark(r.id, sel.value) },
      h('option', { value: 'auto' }, `Auto: ${STATUS_LABEL[r.auto]}`),
      STATUS.map(([id, label]) => h('option', { value: id }, label)),
    );
    sel.value = r.manual ? r.status : 'auto';
    return h(
      'div',
      { class: `concept st-${r.status}${open ? ' open' : ''}` },
      h(
        'div',
        { class: 'concept-row' },
        h('span', { class: 'st-icon', 'aria-hidden': 'true', title: STATUS_LABEL[r.status] }, STATUS_ICON[r.status]),
        h('button', { type: 'button', class: 'jump concept-name', 'aria-expanded': String(open), onClick: () => ((state.open = open ? null : r.id), rerender()) }, r.label, r.needsRevision ? h('span', { class: 'badge-rev' }, 'revise') : null),
        r.strength == null ? h('span', { class: 'meter-na', title: 'No evidence yet' }, '—') : h('span', { class: 'meter', title: `Strength ${r.strength}/100 from ${r.n} signals` }, h('span', { style: `width:${r.strength}%`, class: r.strength < 40 ? 'weak' : r.strength >= 70 ? 'strong' : '' })),
        sel,
      ),
      open
        ? h(
            'div',
            { class: 'concept-detail' },
            h('p', { class: 'meta' }, r.n ? `${r.right} right · ${r.wrong} wrong · ${r.errors} code errors · ${r.doubts} doubts` : 'No evidence yet. Quiz yourself to find out where you stand.'),
            r.recent.length
              ? h('ul', { class: 'evidence' }, r.recent.map((e) => h('li', {}, h('span', { class: `ev ev-${e.kind}` }, KIND_LABEL[e.kind] ?? e.kind), ' ', h('span', { class: 'when' }, new Date(e.at).toLocaleDateString([], { day: 'numeric', month: 'short' })), ' ', e.detail)))
              : null,
            h('div', { class: 'bar' }, h('button', { class: 'btn small primary', type: 'button', onClick: () => actions.quiz([r.id]) }, 'Quiz me'), h('button', { class: 'btn small', type: 'button', onClick: () => actions.explain(r.id) }, 'Explain in doubts chat')),
          )
        : null,
    );
  };

  drawList();
  return h(
    'div',
    { class: 'view' },
    focus.length
      ? h(
          'div',
          { class: 'focus' },
          h('strong', {}, 'Focus next'),
          h('ol', {}, focus.map((f) => h('li', {}, h('button', { type: 'button', class: 'jump small', onClick: () => ((state.open = f.id), (state.filter = 'all'), rerender()) }, f.label), h('span', { class: 'meta' }, ` ${f.reason}`)))),
          h('button', { class: 'btn small primary', type: 'button', onClick: () => actions.quiz(focus.map((f) => f.id)) }, `Quiz me on ${focus.length === 1 ? 'it' : `these ${focus.length}`}`),
        )
      : h('p', { class: 'meta' }, 'Answer a quiz, run some code or ask a doubt, and this fills in by itself. Tick concepts yourself any time.'),
    h(
      'div',
      { class: 'bar chips' },
      filterChip('focus', `Focus ${focus.length}`),
      filterChip('learning', `${STATUS_ICON.learning} Learning ${counts.learning}`),
      filterChip('revise', `${STATUS_ICON.revise} Revise ${counts.revise}`),
      filterChip('learned', `${STATUS_ICON.learned} Learned ${counts.learned}`),
      filterChip('new', `${STATUS_ICON.new} To learn ${counts.new}`),
    ),
    h('div', { class: 'bar' }, search),
    list,
  );
}

export function conceptLabel(id) {
  return CONCEPT_BY_ID[id]?.label ?? id;
}

export { quizPrompt };
