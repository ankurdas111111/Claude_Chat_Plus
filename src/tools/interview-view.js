// Interview tab: LLD + system design problem banks (start a round with Claude), timed phase guide,
// design patterns with Java skeletons, back-of-the-envelope calculator, latency numbers.
import { LLD_PROBLEMS, HLD_PROBLEMS, HLD_PHASES, PATTERNS, LATENCY, THROUGHPUT, lldPrompt, hldPrompt, roundMarker, withStatus, capacity, capacityText, rate, bytes } from '../prep/kit.js';
import { splitTypes } from '../prep/collect.js';
import { DIMENSIONS, trendText, scoreLine, oldestFirst } from '../prep/scorecard.js';
import { h, store, onTablistKey } from './dom.js';
import { conversationId } from './page.js';

const SECTIONS = [
  ['lld', 'LLD'],
  ['hld', 'System design'],
  ['patterns', 'Patterns'],
  ['estimate', 'Estimate'],
  ['numbers', 'Numbers'],
];
const STATUS = [
  ['', '—'],
  ['attempted', 'Attempted'],
  ['done', 'Done'],
  ['redo', 'Redo'],
];

/** actions: { start(prompt), addFiles(files), explain(text), insert(text) } */
export async function renderInterview(actions, state, rerender) {
  const [kit, round, rounds] = await Promise.all([store.get('ccpKit', { lld: {}, hld: {} }), store.get('ccpRound', null), store.get('ccpRounds', {})]);
  const sec = state.section ?? 'lld';
  const save = async (k) => {
    await store.set('ccpKit', k);
    rerender();
  };
  const tabs = h(
    'div',
    { class: 'bar chips', role: 'tablist', 'aria-label': 'Interview sections', onKeydown: onTablistKey },
    SECTIONS.map(([id, label]) => h('button', { type: 'button', role: 'tab', 'data-tab': id, tabindex: sec === id ? '0' : '-1', class: `chip${sec === id ? ' on' : ''}`, 'aria-selected': String(sec === id), onClick: () => ((state.section = id), rerender()) }, label)),
  );
  const done = (bank, kind) => bank.filter((p) => kit[kind]?.[p.id]?.status === 'done').length;
  const head = h('p', { class: 'meta' }, `LLD ${done(LLD_PROBLEMS, 'lld')}/${LLD_PROBLEMS.length} done · System design ${done(HLD_PROBLEMS, 'hld')}/${HLD_PROBLEMS.length} done`);

  const problemList = (bank, kind, promptFor) =>
    h(
      'div',
      { class: 'scroll' },
      bank.map((p) => {
        const st = kit[kind]?.[p.id] ?? {};
        const sel = h(
          'select',
          {
            class: 'status-sel',
            'aria-label': `Status of ${p.title}`,
            onChange: () => save(withStatus(kit, kind, p.id, sel.value)),
          },
          STATUS.map(([v, label]) => h('option', { value: v }, label)),
        );
        sel.value = st.status ?? '';
        return h(
          'div',
          { class: `problem st-${st.status || 'none'}` },
          h('div', { class: 'concept-row' }, h('span', { class: 'st-icon' }, st.status === 'done' ? '●' : st.status ? '◐' : '○'), h('span', { class: 'pname' }, p.title, ' ', h('span', { class: `lvl-chip ${p.level}` }, p.level)), sel, h('button', { class: 'btn small primary', type: 'button', title: 'Start this round in the chat (Claude plays the interviewer)', onClick: async () => {
            const prompt = promptFor(p);
            await actions.start(prompt);
            // The round belongs to the chat it was sent in (null on /new until the chat exists: learn.js binds it by `marker`).
            await store.set('ccpRound', { kind, id: p.id, title: p.title, conv: conversationId(), startedAt: Date.now(), marker: roundMarker(p, kind) });
            save(withStatus(kit, kind, p.id, st.status === 'done' ? 'done' : 'attempted'));
          } }, 'Start')),
          h('p', { class: 'meta pfocus' }, p.focus),
          scoreSummary(rounds[kind]?.[p.id], kind),
        );
      }),
    );

  let body;
  if (sec === 'lld') body = problemList(LLD_PROBLEMS, 'lld', lldPrompt);
  else if (sec === 'hld') body = h('div', { class: 'stack' }, round && round.kind !== 'lld' && !round.ended ? roundGuide(round, rerender) : null, problemList(HLD_PROBLEMS, 'hld', hldPrompt));
  else if (sec === 'patterns') body = patternList(actions, state, rerender);
  else if (sec === 'estimate') body = estimator(actions, state);
  else body = numbers();
  return h('div', { class: 'view' }, tabs, sec === 'lld' || sec === 'hld' ? head : null, body);
}

/** The last round's scores, its first gap, and how each dimension moved when there are two or more rounds. */
function scoreSummary(list, kind) {
  if (!list?.length) return null;
  const last = list[list.length - 1];
  const ordered = oldestFirst(list); // once per problem, not once per dimension
  const trends = DIMENSIONS[kind].map((d) => trendText(ordered, d, { sorted: true })).filter(Boolean);
  const when = new Date(last.at).toLocaleDateString([], { day: 'numeric', month: 'short' });
  return h(
    'div',
    { class: 'pscore', title: last.missed?.length ? `Missed: ${last.missed.join('; ')}` : null },
    h('p', { class: 'meta' }, `Last round (${when}): ${scoreLine(last.scores, kind)}`),
    last.first_gap ? h('p', { class: 'meta' }, `First gap: ${last.first_gap}`) : null,
    trends.length ? h('p', { class: 'meta' }, `Trend over ${list.length} rounds: ${trends.join(' · ')}`) : null,
  );
}

function roundGuide(round, rerender) {
  const mins = (Date.now() - round.startedAt) / 60000;
  let acc = 0;
  const rows = HLD_PHASES.map((p) => {
    const start = acc;
    acc += p.min;
    const state = mins >= acc ? 'past' : mins >= start ? 'now' : 'next';
    return h('li', { class: `phase ${state}` }, h('strong', {}, `${p.name}`), h('span', { class: 'meta' }, ` ${start}–${acc} min · ${p.hint}`));
  });
  const over = mins > acc;
  return h(
    'div',
    { class: 'round' },
    h('div', { class: 'concept-row' }, h('strong', {}, `${round.title}`), h('span', { class: `meta${over ? ' late' : ''}` }, ` ${Math.floor(mins)} / ${acc} min`), h('span', { class: 'spacer' }), h('button', { class: 'btn small', type: 'button', onClick: async () => (await store.set('ccpRound', { ...round, ended: true }), rerender()) }, 'End round')),
    h('ol', { class: 'phases' }, rows),
  );
}

function patternList(actions, state, rerender) {
  return h(
    'div',
    { class: 'scroll' },
    PATTERNS.map((p) => {
      const open = state.pattern === p.id;
      return h(
        'div',
        { class: `concept${open ? ' open' : ''}` },
        h('div', { class: 'concept-row' }, h('button', { type: 'button', class: 'jump concept-name', 'aria-expanded': String(open), onClick: () => ((state.pattern = open ? null : p.id), rerender()) }, p.name), h('span', { class: 'meta' }, p.kind)),
        open
          ? h(
              'div',
              { class: 'concept-detail' },
              h('p', { class: 'pat' }, h('strong', {}, 'Intent: '), p.intent),
              h('p', { class: 'pat' }, h('strong', {}, 'Use when: '), p.when),
              h('p', { class: 'pat' }, h('strong', {}, 'Interview cue: '), p.cue),
              h('pre', { class: 'code' }, p.java),
              h(
                'div',
                { class: 'bar' },
                h('button', { class: 'btn small primary', type: 'button', onClick: () => actions.addFiles(splitTypes(p.java).map((t) => ({ name: `${t.name}.java`, content: t.source }))) }, 'Add to workspace'),
                h('button', { class: 'btn small', type: 'button', onClick: () => actions.explain(`Explain the ${p.name} pattern for a low-level design interview: when to use it, a real example, and when it is overkill.`) }, 'Explain in doubts chat'),
              ),
            )
          : null,
      );
    }),
  );
}

function estimator(actions, state) {
  const v = (state.est ??= { dau: 100000000, writesPerUser: 1, readsPerWrite: 100, payloadBytes: 500, retentionYears: 5, peakFactor: 3, replication: 3 });
  const out = h('pre', { class: 'code est-out' });
  const fields = [
    ['dau', 'Daily active users'],
    ['writesPerUser', 'Writes per user per day'],
    ['readsPerWrite', 'Reads per write (read:write)'],
    ['payloadBytes', 'Bytes per write'],
    ['retentionYears', 'Retention (years)'],
    ['peakFactor', 'Peak ÷ average'],
    ['replication', 'Replication factor'],
  ];
  const draw = () => {
    const r = capacity(v);
    out.textContent = `Writes   ${rate(r.writeQps)} avg · ${rate(r.peakWriteQps)} peak\nReads    ${rate(r.readQps)} avg · ${rate(r.peakReadQps)} peak\nStorage  ${bytes(r.storagePerDay)}/day · ${bytes(r.storageTotal)} total\nNetwork  ${bytes(r.ingressPerSec)}/s in · ${bytes(r.egressPerSec)}/s out`;
  };
  const grid = h(
    'div',
    { class: 'est' },
    fields.map(([k, label]) => {
      const inp = h('input', { type: 'number', min: '0', step: 'any', value: String(v[k]), 'aria-label': label, onInput: () => ((v[k] = Math.max(0, Number(inp.value) || 0)), draw()) });
      return h('label', {}, h('span', {}, label), inp);
    }),
  );
  draw();
  return h(
    'div',
    { class: 'scroll stack' },
    grid,
    out,
    h('div', { class: 'bar' }, h('button', { class: 'btn small primary', type: 'button', onClick: () => actions.insert(capacityText(v, capacity(v))) }, 'Add to message'), h('span', { class: 'meta' }, '1 day ≈ 10⁵ s · round numbers in an interview')),
  );
}

function numbers() {
  const table = (title, rows) => h('section', { class: 'group' }, h('h3', {}, title), h('table', { class: 'nums' }, h('tbody', {}, rows.map(([a, b]) => h('tr', {}, h('td', {}, a), h('td', {}, b))))));
  return h('div', { class: 'scroll' }, table('Latency (order of magnitude)', LATENCY), table('Throughput rules of thumb', THROUGHPUT), h('p', { class: 'meta' }, 'Approximations for interviews; measure before planning real capacity.'));
}
