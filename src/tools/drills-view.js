// Drills (inside the Plan tab): type Java from memory and have it checked by the local Java runner (Spring too,
// against stand-in annotations); fill-in and multiple choice; drills Claude writes for you, proven before they
// count; timed LLD skeleton rounds. Logic and data: prep/drills.js, prep/drill-decks.js, prep/claude-drills.js.
import { drillState, gradeDrill, sessionQueue, attemptsToday, deckStats, buildCheck, missingIdiom, readCheck, BLANK, gradeBlanks, optionOrder, mistakeDrills, SKELETONS, SKELETON_MINUTES, skeletonFiles, scoreSkeleton, recordSkeleton, skeletonReviewPrompt, SKELETON_FILE, decksFor, findDrill, fadeAnswer, targetSeconds, weakDrills, newAllowance, moreToday, PACES, BONUS_DRILLS, MINE, nextDue, dueWords } from '../prep/drills.js';
import { drillRequest, dropDrill, markVerified } from '../prep/claude-drills.js';
import { LLD_PROBLEMS } from '../prep/kit.js';
import { h, onTablistKey, insertFailed } from './dom.js';

const WHY = { mistake: 'from your own errors', due: 'due for review', new: 'new', again: 'again, from memory this time' };
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
/** This drill was missed earlier in the session and is on screen for its second, from-memory try. */
const secondTry = (d, id) => !!d.again[id] && d.queue.indexOf(id) < d.pos;

/** `text` with `code spans` → nodes. */
function rich(text) {
  return text.split(/(`[^`]+`)/).map((part) => (part.startsWith('`') && part.length > 2 ? h('code', {}, part.slice(1, -1)) : part));
}

const summary = (queue) => {
  const n = (why) => queue.filter((q) => q.why === why).length;
  return [n('mistake') ? `${n('mistake')} from your own errors` : '', n('due') ? `${n('due')} due` : '', n('new') ? `${n('new')} new` : ''].filter(Boolean).join(' · ');
};

/** The state of a fresh run over `items` ([{ drill, why }]); also used to start drills just added from Claude. */
export const newRun = (items) => ({ view: 'run', queue: items.map((q) => q.drill.id), why: Object.fromEntries(items.map((q) => [q.drill.id, q])), pos: 0, tally: { right: 0, missed: 0, relearned: 0 }, again: {} });

function start(ctx, items) {
  ctx.state.drill = newRun(items);
  ctx.state.section = 'drills';
  ctx.rerender();
}

/** The card on Plan → Today. */
export function drillsToday(ctx) {
  const queue = sessionQueue(ctx.drills, ctx.evidence);
  const done = attemptsToday(ctx.drills);
  return h(
    'div',
    { class: 'focus drill-today' },
    h('span', { class: 'meta' }, 'Syntax drills: type it from memory, the Java runner checks it'),
    h('strong', {}, queue.length ? `${plural(queue.length, 'drill')} today` : done ? 'Today\'s drills are done' : 'No drills waiting'),
    h('p', { class: 'meta' }, queue.length ? `${summary(queue)}${done ? ` · ${done} done today` : ''}. About 10 minutes.` : 'Come back tomorrow, or practise any drill from a deck.'),
    h(
      'div',
      { class: 'bar' },
      queue.length ? h('button', { type: 'button', class: 'btn small primary', 'data-k': 'drills-start', onClick: () => start(ctx, queue) }, 'Start drills') : null,
      h('button', { type: 'button', class: 'btn small', onClick: () => ((ctx.state.section = 'drills'), (ctx.state.drill = null), ctx.rerender()) }, 'All decks'),
    ),
  );
}

/** Plan → Drills. */
export function drills(ctx) {
  const d = ctx.state.drill;
  if (d?.view === 'run') {
    // A drill can vanish under a session (a faulty one from Claude is removed): step over it.
    while (d.pos < d.queue.length && !findDrill(ctx.drills, d.queue[d.pos])) d.pos += 1;
    return d.pos >= d.queue.length ? sessionDone(ctx) : runDrill(ctx, findDrill(ctx.drills, d.queue[d.pos]));
  }
  if (d?.view === 'skeleton') return skeletonRound(ctx);
  return home(ctx);
}

function home(ctx) {
  const { drills: data, state } = ctx;
  const queue = sessionQueue(data, ctx.evidence);
  state.drillDeck ??= data.deck;
  const decks = decksFor(data);
  const tabs = [...decks.map((x) => [x.id, x.short]), ['skeleton', 'LLD skeleton']];
  const flagged = new Map(mistakeDrills(ctx.evidence, data).map((m) => [m.id, m]));
  const deck = decks.find((x) => x.id === state.drillDeck);
  const stats = deck ? deckStats(data, deck.id) : null;
  const unseen = decks.reduce((n, x) => n + x.drills.filter((y) => !data.state[y.id]).length, 0);
  const pace = h('select', { class: 'status-sel', 'aria-label': 'New drills a day', onChange: (e) => ctx.saveDrills({ ...data, pace: Number(e.target.value) }) }, PACES.map((n) => h('option', { value: String(n) }, `${n} new a day`)));
  pace.value = String(data.pace);
  return h(
    'div',
    { class: 'stack fill' },
    h(
      'div',
      { class: 'focus' },
      h('strong', {}, queue.length ? `Today: ${plural(queue.length, 'drill')}` : 'Nothing waiting today'),
      h('p', { class: 'meta' }, queue.length ? `${summary(queue)}, mixed across the decks. Clean comes back in 2, 4, 8 days (clean and fast skips a step); a miss or a peek comes back tomorrow.` : 'Pick any drill below, or add a few new ones for today.'),
      h(
        'div',
        { class: 'bar' },
        queue.length ? h('button', { type: 'button', class: 'btn small primary', 'data-k': 'drills-start', onClick: () => start(ctx, queue) }, 'Start today\'s drills') : null,
        unseen && !newAllowance(data) ? h('button', { type: 'button', class: 'btn small', 'data-k': 'drills-more', title: 'On top of your daily pace, for today only', onClick: () => ctx.saveDrills(moreToday(data)) }, `+${BONUS_DRILLS} new today`) : null,
        pace,
      ),
    ),
    h(
      'div',
      { class: 'bar chips', role: 'tablist', 'aria-label': 'Drill decks', onKeydown: onTablistKey },
      tabs.map(([id, label]) =>
        h('button', { type: 'button', role: 'tab', 'data-tab': `deck-${id}`, tabindex: id === state.drillDeck ? '0' : '-1', class: `chip${id === state.drillDeck ? ' on' : ''}`, 'aria-selected': String(id === state.drillDeck), onClick: () => {
          state.drillDeck = id;
          // New drills are drawn from the deck you last opened.
          if (id !== 'skeleton' && id !== data.deck) ctx.saveDrills({ ...data, deck: id });
          else ctx.rerender();
        } }, label),
      ),
    ),
    deck
      ? [
          h('p', { class: 'meta' }, `${deck.intro} ${stats.started} of ${stats.total} started · ${stats.solid} solid (8+ days) · ${stats.due} due.`),
          deck.id === MINE ? askClaude(ctx) : null,
          h(
            'div',
            { class: 'scroll' },
            deck.id === MINE && !deck.drills.length ? h('p', { class: 'empty' }, 'No drills from Claude yet. Ask for some above; they appear here once Claude has answered and you press "Add to my drills".') : null,
            deck.drills.map((x) => {
              const s = data.state[x.id];
              const due = s?.dueAt && s.dueAt <= Date.now();
              return h(
                'div',
                { class: `problem st-${s ? (s.interval >= 8 ? 'learned' : 'learning') : 'new'}` },
                h(
                  'div',
                  { class: 'concept-row' },
                  h('span', { class: 'st-icon', 'aria-hidden': 'true' }, s ? (s.interval >= 8 ? '●' : '◐') : '○'),
                  h('span', { class: 'sr-only' }, s ? (s.interval >= 8 ? 'Solid: ' : 'Learning: ') : 'New: '),
                  h('button', { type: 'button', class: 'jump pname', 'data-k': `drill-${x.id}`, onClick: () => start(ctx, [{ drill: x, why: flagged.has(x.id) ? 'mistake' : due ? 'due' : s ? 'practice' : 'new', times: flagged.get(x.id)?.times }]) }, x.title),
                  flagged.has(x.id) ? h('span', { class: 'badge-rev' }, 'your errors') : due ? h('span', { class: 'badge-rev' }, 'due', h('span', { class: 'sr-only' }, ' for review')) : null,
                  x.deck === MINE && !x.verified ? h('span', { class: 'lvl-chip', title: 'Proven with your JDK the first time you check an answer' }, 'not proven yet') : null,
                  s ? h('span', { class: 'lvl-chip' }, `${s.right}✓ ${s.wrong}✗${s.bestSec ? ` · ${s.bestSec}s` : ''}`) : null,
                  x.deck === MINE ? h('button', { type: 'button', class: 'icon', 'aria-label': `Remove the drill ${x.title}`, title: 'Remove this drill', onClick: () => ctx.saveDrills(dropDrill(data, x.id)) }, '✕') : null,
                ),
              );
            }),
          ),
        ]
      : skeletonList(ctx),
  );
}

/** Plan → Drills → From Claude: ask for new drills (your weak spots, this chat, or a topic), and add the ones Claude wrote. */
function askClaude(ctx) {
  const { drills: data, state } = ctx;
  const weak = weakDrills(data).map((w) => w.drill.title);
  const errors = [...new Set(mistakeDrills(ctx.evidence, data).map((m) => m.sample))].slice(0, 3);
  const avoid = decksFor(data).find((x) => x.id === MINE).drills.map((x) => x.title);
  const ask = (about) => ctx.actions.ask(drillRequest({ count: 5, avoid, ...about }));
  const waiting = ctx.actions.chatDrills();
  const topic = h('input', { class: 'search grow', type: 'text', placeholder: 'A topic, e.g. Comparator chains, or Spring validation', 'aria-label': 'Topic for new drills', value: state.drillTopic ?? '', onInput: (e) => (state.drillTopic = e.target.value) });
  const go = () => (state.drillTopic ?? '').trim() && ask({ topic: state.drillTopic.trim() });
  topic.addEventListener('keydown', (e) => e.key === 'Enter' && (e.preventDefault(), go()));
  return h(
    'div',
    { class: 'focus' },
    waiting ? h('div', { class: 'bar' }, h('strong', {}, `Claude wrote ${plural(waiting, 'drill block')} in this chat.`), h('button', { type: 'button', class: 'btn small primary', 'data-k': 'drills-add', onClick: () => ctx.actions.addChatDrills() }, 'Add to my drills')) : null,
    h('span', { class: 'meta' }, 'Ask Claude for 5 new drills (added to the message box for you to send; the answers stay hidden):'),
    h(
      'div',
      { class: 'bar' },
      h('button', { type: 'button', class: 'btn small', 'data-k': 'ask-weak', title: weak.length || errors.length ? `Practises: ${[...weak, ...errors].join('; ')}` : 'Nothing missed yet, so Claude picks core interview syntax', onClick: () => ask({ weak, errors }) }, 'On my weak spots'),
      h('button', { type: 'button', class: 'btn small', 'data-k': 'ask-chat', title: 'The constructs covered in this conversation', onClick: () => ask({ fromChat: true }) }, 'From this chat'),
    ),
    h('div', { class: 'bar' }, topic, h('button', { type: 'button', class: 'btn small', 'data-k': 'ask-topic', onClick: go }, 'On this topic')),
  );
}

function sessionDone(ctx) {
  const d = ctx.state.drill;
  const left = sessionQueue(ctx.drills, ctx.evidence);
  const upcoming = nextDue(ctx.drills);
  const more = async () => {
    const next = moreToday(ctx.drills);
    const queue = sessionQueue(next, ctx.evidence);
    if (queue.length) start(ctx, queue); // sets the view; the save below redraws it
    await ctx.saveDrills(next);
  };
  return h(
    'div',
    { class: 'scroll stack' },
    h('strong', { class: 'plan-title', role: 'status' }, d.queue.length > 1 ? 'Session done' : 'Done'),
    h('p', { class: 'pat' }, d.tally.right + d.tally.relearned + d.tally.missed ? [`${d.tally.right} right first time`, d.tally.relearned ? `${d.tally.relearned} missed, then typed from memory` : '', d.tally.missed ? `${d.tally.missed} to see again tomorrow` : ''].filter(Boolean).join(' · ') + '.' : 'Nothing was recorded.'),
    left.length ? h('p', { class: 'meta' }, `${plural(left.length, 'drill')} still waiting today.`) : h('p', { class: 'meta' }, 'Nothing else is waiting today.'),
    h('p', { class: 'meta', 'data-k': 'next-due' }, upcoming ? `Next drills are due ${dueWords(upcoming.at)} (${plural(upcoming.count, 'drill')}).` : 'No later drills are scheduled yet.'),
    h(
      'div',
      { class: 'bar' },
      left.length ? h('button', { type: 'button', class: 'btn small primary', 'data-k': 'drills-start', 'data-autofocus': true, onClick: () => start(ctx, left) }, 'Keep going') : null,
      h('button', { type: 'button', class: `btn small${left.length ? '' : ' primary'}`, 'data-k': 'drills-back', onClick: () => ((ctx.state.drill = null), ctx.rerender()) }, 'Back to drills'),
      !left.length ? h('button', { type: 'button', class: 'btn small', 'data-k': 'drills-more', title: 'On top of your daily pace, for today only', onClick: more }, `+${BONUS_DRILLS} new drills`) : null,
    ),
  );
}

/** A plain code box: Tab indents, Enter keeps the indent, no completion of any kind. */
function codeBox(d, { label, rows, onSubmit, onPeek = null }) {
  const ta = /** @type {HTMLTextAreaElement} */ (h('textarea', { class: 'code-in', rows: String(rows), spellcheck: 'false', autocomplete: 'off', autocapitalize: 'off', autocorrect: 'off', 'aria-label': label, 'aria-describedby': 'ccp-drill-keys', 'data-autofocus': !d.done }));
  ta.value = d.input ?? '';
  if (d.caret != null) ta.setSelectionRange(d.caret, d.caret);
  const sync = () => ((d.input = ta.value), (d.caret = ta.selectionStart));
  ta.addEventListener('input', sync);
  ta.addEventListener('keyup', sync);
  ta.addEventListener('click', sync);
  ta.addEventListener('keydown', (e) => {
    // An input method is composing (accents, CJK): its Enter and Tab belong to it.
    if (e.isComposing || e.keyCode === 229) return;
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') return e.preventDefault(), sync(), onSubmit();
    if (e.ctrlKey && e.code === 'Space' && onPeek) return e.preventDefault(), sync(), onPeek();
    // Escape hands Tab back to the page, so the box is not a keyboard trap.
    if (e.key === 'Escape') return (d.tabOut = true), e.stopPropagation();
    if (e.key === 'Tab' && !e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey && !d.tabOut) {
      e.preventDefault();
      ta.setRangeText('    ', ta.selectionStart, ta.selectionEnd, 'end');
      return sync();
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      const before = ta.value.slice(0, ta.selectionStart);
      const line = before.slice(before.lastIndexOf('\n') + 1);
      const pad = line.match(/^[ \t]*/)[0] + (/[{(]\s*$/.test(line) ? '    ' : '');
      ta.setRangeText(`\n${pad}`, ta.selectionStart, ta.selectionEnd, 'end');
      return sync();
    }
    d.tabOut = false;
  });
  return ta;
}

const keysHelp = (peek) => h('p', { class: 'meta', id: 'ccp-drill-keys' }, `Ctrl/⌘+Enter checks${peek ? ' · Ctrl+Space peeks (counts as a miss)' : ''} · Tab indents (Esc, then Tab, leaves the box).`);

/** `base`: the data to build on when the caller has just changed it (a drill proven a moment ago). */
async function grade(ctx, drill, ok, { peek = false, base = ctx.drills } = {}) {
  const d = ctx.state.drill;
  const clean = ok && !peek && !d.peeked;
  // One miss per visit: a second failed check on the same drill is the same miss.
  if (!clean && d.missed) return base === ctx.drills ? ctx.rerender() : ctx.saveDrills(base);
  const again = secondTry(d, drill.id);
  if (clean && again) d.tally.relearned += d.missed ? 0 : 1;
  else if (clean) d.tally.right += d.missed ? 0 : 1;
  else {
    d.missed = true;
    if (!again) d.tally.missed += 1;
    // Relearn to the point of one correct recall today: a missed drill returns once at the end of the session,
    // after the others, to be typed with nothing on screen (unless nothing else is left in between).
    if (!again && d.pos < d.queue.length - 1) (d.again[drill.id] = true), d.queue.push(drill.id);
  }
  const wasMissed = d.wasMissed;
  d.wasMissed = d.missed;
  d.seconds = clean ? Math.min(900, Math.max(1, Math.round((Date.now() - d.shownAt) / 1000))) : 0;
  const graded = gradeDrill(base, drill.id, ok, { peek: peek || !!d.peeked, hint: !!d.hinted, seconds: drill.kind === 'code' && !d.selfGrade ? d.seconds : 0 });
  if (drill.concepts.length && (!clean || !wasMissed) && !again) await Promise.resolve(ctx.actions.evidence(clean ? 'review-right' : 'review-forgot', drill.concepts, `Drill: ${drill.title}`)).catch(() => {});
  await ctx.saveDrills(graded);
}

function next(ctx) {
  const d = ctx.state.drill;
  // A new visit: a check still running for the previous drill must not land on this one.
  Object.assign(d, { visit: (d.visit ?? 0) + 1, pos: d.pos + 1, input: '', caret: null, result: null, peeked: false, hinted: false, missed: false, wasMissed: false, done: false, blanks: null, choice: null, busy: false, proving: false, selfGrade: false, tabOut: false, shownAt: 0, seconds: 0 });
  ctx.rerender();
}

/**
 * A drill Claude wrote is used only after your JDK has proven it: its own answer passes its check, and an
 * empty answer does not. → 'proven' | 'faulty' | 'later' (the runner could not be reached this time)
 */
async function prove(ctx, drill) {
  const run = async (answer) => {
    const built = buildCheck(drill, answer);
    const res = await ctx.actions.run({ action: 'run', files: built.files, mainClass: built.mainClass, stdin: '', timeoutMs: 10000 }).catch(() => null);
    return readCheck(res, built, answer);
  };
  const own = await run(drill.answer);
  if (own.kind === 'unavailable') return 'later';
  if (!own.ok) return 'faulty';
  const empty = await run(drill.scope === 'stmt' ? '// nothing typed' : '');
  if (empty.kind === 'unavailable') return 'later';
  return empty.ok ? 'faulty' : 'proven';
}

function resultBox(ctx, drill) {
  const d = ctx.state.drill;
  const r = d.result;
  if (!r && !d.peeked && !d.hinted) return h('div', { class: 'drill-res', role: 'status' });
  const s = drillState(ctx.drills, drill.id);
  const target = targetSeconds(drill);
  const timed = d.seconds && target && !d.selfGrade ? ` ${d.seconds} s (fluent is ${target} s or less).` : '';
  const fast = ctx.drills.log[0]?.id === drill.id && ctx.drills.log[0].fast;
  const when = `${timed} ${fast ? 'Fast and clean, so it skips a step: next' : 'Next'} review in ${plural(s.interval, 'day')}.`.trim();
  const answer = drill.kind === 'code' ? [h('p', { class: 'meta' }, d.done ? 'One way to write it:' : 'The answer (type it yourself now, then Check):'), h('pre', { class: 'code' }, drill.answer)] : null;
  const body = [];
  if (r?.ok) body.push(h('p', { class: 'ok' }, d.peeked || d.missed ? `Got it. Back ${d.again[drill.id] && !secondTry(d, drill.id) ? 'at the end of this session and ' : ''}tomorrow, to make it stick.` : secondTry(d, drill.id) ? 'Correct, from memory this time. It still comes back tomorrow.' : d.hinted ? `Correct, with the hint. It counts, but stays at ${plural(s.interval, 'day')} until you do it without one.` : `Correct, from memory. ${when}`));
  else if (r) body.push(h('p', { class: 'bad' }, r.kind === 'unavailable' ? 'Could not check it with Java.' : r.kind === 'compile' ? 'It does not compile yet:' : 'Not yet.'), h('ul', { class: 'drill-errs' }, r.lines.map((l) => h('li', {}, l))));
  if (d.peeked && !r?.ok) body.push(h('p', { class: 'warn' }, d.selfGrade ? 'Marked as missed: this drill comes back tomorrow.' : 'Peeked: this drill comes back tomorrow.'));
  if (d.hinted && !d.peeked && !r?.ok && drill.kind === 'code') body.push(h('p', { class: 'meta' }, 'Hint: the shape of one answer (first letters only).'), h('pre', { class: 'code' }, fadeAnswer(drill.answer)));
  if ((r?.ok || d.peeked || d.selfGrade) && answer) body.push(answer);
  if (r?.ok && drill.why) body.push(h('p', { class: 'pat' }, drill.why));
  if (d.selfGrade && !d.done)
    body.push(
      h('p', { class: 'meta' }, 'Java drills need the native runner, which is not available; fill-in and choice drills still work. Compare with the answer and grade yourself honestly, or set the runner up from the extension popup.'),
      h(
        'div',
        { class: 'bar' },
        h('button', { type: 'button', class: 'btn small', 'data-k': 'self-right', onClick: () => !d.done && ((d.done = true), (d.result = { ok: true, kind: 'pass', lines: [] }), grade(ctx, drill, true)) }, 'I had it right'),
        h('button', { type: 'button', class: 'btn small', 'data-k': 'self-missed', onClick: () => !d.done && ((d.done = true), (d.result = null), (d.peeked = true), grade(ctx, drill, false)) }, 'I missed it'),
      ),
    );
  return h('div', { class: 'drill-res', role: 'status' }, body);
}

function runDrill(ctx, drill) {
  const d = ctx.state.drill;
  const item = secondTry(d, drill.id) ? { why: 'again' } : d.why[drill.id] ?? {};
  const last = d.pos === d.queue.length - 1;
  d.shownAt ||= Date.now();
  const peek = () => {
    if (d.done || d.peeked || d.busy) return;
    d.peeked = true;
    grade(ctx, drill, false, { peek: true });
  };
  const header = h(
    'div',
    { class: 'bar' },
    h('button', { type: 'button', class: 'btn small', onClick: () => ((ctx.state.drill = null), ctx.rerender()) }, '← Drills'),
    h('span', { class: 'meta' }, [d.queue.length > 1 ? `${d.pos + 1} of ${d.queue.length}` : '', WHY[item.why] ?? ''].filter(Boolean).join(' · ')),
  );
  const title = [h('strong', { class: 'plan-title' }, drill.title), item.why === 'mistake' ? h('p', { class: 'warn' }, `You hit a related error ${item.times} times lately${item.sample ? ` (“${item.sample.slice(0, 90)}”)` : ''}.`) : null, h('p', { class: 'pat drill-ask' }, rich(drill.ask))];
  const nextBtn = d.done || (d.peeked && d.result?.ok) ? h('button', { type: 'button', class: 'btn small primary', 'data-k': 'drill-next', 'data-autofocus': true, onClick: () => next(ctx) }, last ? 'Finish' : 'Next drill') : null;
  const skip = !d.done ? h('button', { type: 'button', class: 'btn small', 'data-k': 'drill-skip', title: 'Leave it for later; nothing is recorded', onClick: () => next(ctx) }, 'Skip') : null;

  if (drill.kind === 'choice') {
    const order = optionOrder(drill);
    const check = () => {
      if (d.choice == null || d.done) return;
      const ok = d.choice === drill.correct;
      d.result = ok ? { ok: true, kind: 'pass', lines: [] } : { ok: false, kind: 'fail', lines: ['That is not it. Think about what Spring does at runtime, then choose again.'] };
      d.done = ok;
      grade(ctx, drill, ok);
    };
    return h(
      'div',
      { class: 'scroll stack drill' },
      header,
      title,
      h(
        'div',
        { class: 'stack', role: 'radiogroup', 'aria-label': drill.title },
        order.map((i) => {
          const input = h('input', { type: 'radio', name: 'ccp-choice', value: String(i), 'data-k': `opt-${i}`, onChange: () => (d.choice = i) });
          input.checked = d.choice === i;
          input.disabled = !!d.done;
          return h('label', { class: 'opt' }, input, h('span', {}, drill.options[i]));
        }),
      ),
      h('div', { class: 'bar' }, !d.done ? h('button', { type: 'button', class: 'btn small primary', 'data-k': 'drill-check', onClick: check }, 'Check') : null, nextBtn, skip),
      resultBox(ctx, drill),
    );
  }

  if (drill.kind === 'blank') {
    d.blanks ??= drill.answers.map(() => '');
    const marks = d.result?.each;
    const parts = drill.code.split(BLANK);
    const check = () => {
      if (d.done) return;
      const g = gradeBlanks(drill, d.blanks);
      d.result = { ok: g.ok, kind: g.ok ? 'pass' : 'fail', each: g.each, lines: g.ok ? [] : [`${g.each.filter((x) => !x).length} of ${g.each.length} not right yet (marked). Capital letters matter.`] };
      d.done = g.ok;
      grade(ctx, drill, g.ok);
    };
    const pre = h('pre', { class: 'code blanks' });
    parts.forEach((text, i) => {
      pre.append(text);
      if (i === parts.length - 1) return;
      const shown = d.peeked ? drill.answers[i][0] : d.blanks[i];
      const input = h('input', { class: `blank${marks ? (marks[i] ? ' good' : ' wrong') : ''}`, type: 'text', size: String(Math.max(8, drill.answers[i][0].length + 1)), spellcheck: 'false', autocomplete: 'off', autocapitalize: 'off', 'aria-label': `Blank ${i + 1} of ${parts.length - 1}`, 'data-autofocus': i === 0 && !d.done && !d.peeked, value: shown, onInput: (e) => (d.blanks[i] = e.target.value) });
      if (marks) input.setAttribute('aria-invalid', String(!marks[i]));
      input.addEventListener('keydown', (e) => e.key === 'Enter' && (e.preventDefault(), check()));
      pre.append(input);
    });
    return h(
      'div',
      { class: 'scroll stack drill' },
      header,
      title,
      pre,
      h('div', { class: 'bar' }, !d.done && !d.peeked ? h('button', { type: 'button', class: 'btn small primary', 'data-k': 'drill-check', onClick: check }, 'Check') : null, !d.done && !d.peeked ? h('button', { type: 'button', class: 'btn small', 'data-k': 'drill-peek', title: 'Show the answers; the drill comes back tomorrow', onClick: peek }, 'Show answers') : null, d.peeked && !d.done ? h('button', { type: 'button', class: 'btn small primary', 'data-k': 'drill-next', 'data-autofocus': true, onClick: () => next(ctx) }, last ? 'Finish' : 'Next drill') : nextBtn, skip),
      d.peeked && !d.done ? h('p', { class: 'pat' }, drill.why) : null,
      resultBox(ctx, drill),
    );
  }

  const check = async () => {
    if (d.busy || d.done) return;
    const answer = d.input ?? '';
    if (!answer.trim()) return (d.result = { ok: false, kind: 'fail', lines: ['Type your answer first.'] }), ctx.rerender();
    const idiom = missingIdiom(drill, answer);
    const visit = d.visit;
    const gone = () => ctx.state.drill !== d || d.visit !== visit;
    d.busy = true;
    d.proving = false;
    ctx.rerender();
    const built = buildCheck(drill, answer);
    const res = await ctx.actions.run({ action: 'run', files: built.files, mainClass: built.mainClass, stdin: '', timeoutMs: 10000 }).catch((e) => ({ ok: false, error: e?.message ?? String(e) }));
    if (gone()) return;
    d.busy = false;
    const v = readCheck(res, built, answer);
    if (v.kind === 'unavailable') {
      d.result = { ...v, lines: [res?.state === 'needs-gesture' ? 'Press Check again (the browser needs your own click to run code).' : v.lines[0]] };
      d.selfGrade = res?.state !== 'needs-gesture';
      return ctx.rerender();
    }
    let base = ctx.drills;
    if (drill.deck === MINE && !drill.verified) {
      d.busy = true;
      d.proving = true;
      ctx.rerender();
      const proof = await prove(ctx, drill);
      if (gone()) return;
      d.busy = false;
      d.proving = false;
      if (proof === 'later') {
        d.result = { ok: false, kind: 'unavailable', lines: ['This drill is new and still has to be proven with your JDK. Press Check again.'] };
        return ctx.rerender();
      }
      if (proof === 'faulty') {
        ctx.actions.toast(`Claude's drill "${drill.title}" was faulty (its own answer does not pass its own check), so it was removed. Nothing was recorded.`, 'warn');
        Object.assign(d, { input: '', caret: null, result: null, peeked: false, hinted: false, missed: false, wasMissed: false, done: false, shownAt: 0 });
        return ctx.saveDrills(dropDrill(ctx.drills, drill.id));
      }
      base = markVerified(ctx.drills, drill.id);
    }
    // It works but dodges the idiom the drill is about: say so instead of passing it.
    if (v.ok && idiom) {
      d.result = { ok: false, kind: 'fail', lines: [`It works, but this drill is about ${idiom}. Write it with ${idiom}.`] };
      return grade(ctx, drill, false, { base });
    }
    d.result = v;
    d.done = v.ok;
    return grade(ctx, drill, v.ok, { base });
  };
  const hint = () => {
    if (d.done || d.peeked || d.hinted) return;
    d.hinted = true;
    ctx.rerender();
  };
  const given = [drill.support, drill.scope === 'stmt' ? drill.pre : ''].filter(Boolean).join('\n\n');
  const lines = drill.answer.split('\n').length;
  const box = codeBox(d, { label: `Your Java for: ${drill.title}`, rows: Math.min(18, Math.max(4, lines + 2)), onSubmit: check, onPeek: peek });
  box.readOnly = !!d.done;
  return h(
    'div',
    { class: 'scroll stack drill' },
    header,
    title,
    given ? [h('p', { class: 'meta' }, 'Already there for you:'), h('pre', { class: 'code' }, given)] : null,
    h('p', { class: 'meta' }, drill.lib ? 'Type the whole class(es). Spring\'s annotations and types are available; imports are not needed.' : drill.scope === 'stmt' ? 'Type only the statements (imports and main are provided).' : drill.scope === 'method' ? 'Type the whole method (imports are provided).' : 'Type the whole type(s) (java.util and friends are imported).'),
    box,
    keysHelp(true),
    h(
      'div',
      { class: 'bar' },
      !d.done ? h('button', { type: 'button', class: 'btn small primary', 'data-k': 'drill-check', disabled: d.busy, onClick: check }, d.busy ? 'Checking…' : 'Check') : null,
      !d.done && !d.peeked && !d.hinted ? h('button', { type: 'button', class: 'btn small', 'data-k': 'drill-hint', title: 'Show only the shape of the answer (first letters). A correct answer still counts, but the drill does not move up.', onClick: hint }, 'Hint') : null,
      !d.done && !d.peeked ? h('button', { type: 'button', class: 'btn small', 'data-k': 'drill-peek', title: 'Show the answer; the drill comes back tomorrow (Ctrl+Space)', onClick: peek }, 'Peek') : null,
      nextBtn,
      skip,
    ),
    d.busy ? h('p', { class: 'meta', role: 'status', 'aria-live': 'polite', 'data-k': 'drill-status' }, d.proving ? 'First use: proving this drill with your JDK (it compiles Claude\'s answer and an empty one)…' : 'Checking your answer with the Java runner…') : null,
    resultBox(ctx, drill),
  );
}

// ---------- timed LLD skeleton rounds ----------

const problemTitle = (id) => LLD_PROBLEMS.find((p) => p.id === id)?.title ?? id;
const clock = (sec) => `${sec < 0 ? '-' : ''}${Math.floor(Math.abs(sec) / 60)}:${String(Math.abs(sec) % 60).padStart(2, '0')}`;

function skeletonList(ctx) {
  const best = (id) => ctx.drills.skeletons.filter((s) => s.problem === id).reduce((m, s) => Math.max(m, s.score), -1);
  return [
    h('p', { class: 'meta' }, `${SKELETON_MINUTES} minutes: type only the interfaces, enums, class signatures and key fields for a design problem. It is compiled and scored out of 10.`),
    h(
      'div',
      { class: 'scroll' },
      SKELETONS.map((s) => {
        const b = best(s.id);
        return h(
          'div',
          { class: 'problem' },
          h(
            'div',
            { class: 'concept-row' },
            h('button', { type: 'button', class: 'jump pname', 'data-k': `skel-${s.id}`, onClick: () => ((ctx.state.drill = { view: 'skeleton', problem: s.id, startedAt: Date.now(), input: '' }), ctx.rerender()) }, problemTitle(s.id)),
            b >= 0 ? h('span', { class: 'lvl-chip' }, `best ${b}/10`) : null,
          ),
        );
      }),
    ),
  ];
}

function skeletonRound(ctx) {
  const d = ctx.state.drill;
  const title = problemTitle(d.problem);
  const focus = LLD_PROBLEMS.find((p) => p.id === d.problem)?.focus;
  const left = () => SKELETON_MINUTES * 60 - Math.round(((d.endedAt ?? Date.now()) - d.startedAt) / 1000);
  const timer = h('span', { class: 'meta drill-timer', role: 'timer', 'aria-label': 'Time left in this skeleton round' }, clock(left()));
  if (!d.endedAt) {
    const tick = setInterval(() => {
      if (!timer.isConnected) return clearInterval(tick);
      const s = left();
      timer.textContent = s < 0 ? `time is up (${clock(s)})` : clock(s);
      timer.classList.toggle('late', s < 0);
    }, 1000);
  }
  const score = async () => {
    if (d.busy) return;
    const text = d.input ?? '';
    if (!text.trim()) return ctx.actions.toast('Type your skeleton first.', 'warn');
    d.busy = true;
    ctx.rerender();
    const res = await ctx.actions.run({ action: 'compile', files: skeletonFiles(text) }).catch(() => null);
    d.busy = false;
    if (ctx.state.drill !== d) return;
    const compiled = res?.compile ? !!res.compile.success : null;
    d.endedAt ??= Date.now();
    d.result = scoreSkeleton(d.problem, text, compiled);
    d.errors = (res?.compile?.diagnostics ?? []).filter((x) => x.kind === 'error' && x.file === SKELETON_FILE).slice(0, 6).map((x) => `line ${x.line - 1}: ${x.message.split('\n')[0]}`);
    await ctx.saveDrills(recordSkeleton(ctx.drills, d.problem, d.result.score, Math.round((d.endedAt - d.startedAt) / 1000)));
  };
  const box = codeBox(d, { label: `Your skeleton for ${title}`, rows: 16, onSubmit: score });
  const r = d.result;
  return h(
    'div',
    { class: 'scroll stack drill' },
    h('div', { class: 'bar' }, h('button', { type: 'button', class: 'btn small', onClick: () => ((ctx.state.drill = null), (ctx.state.drillDeck = 'skeleton'), ctx.rerender()) }, '← Drills'), h('span', { class: 'spacer' }), timer),
    h('strong', { class: 'plan-title' }, `${title}: skeleton`),
    h('p', { class: 'pat' }, `Think about ${focus ?? 'the entities and what varies'}. Signatures only: an interface method ends with ";", a class method needs "{ }" or a throw.`),
    box,
    keysHelp(false),
    h(
      'div',
      { class: 'bar' },
      h('button', { type: 'button', class: 'btn small primary', 'data-k': 'skel-score', disabled: d.busy, onClick: score }, d.busy ? 'Scoring…' : r ? 'Score again' : 'Score it'),
      r ? h('button', { type: 'button', class: 'btn small', 'data-k': 'skel-review', title: 'Puts a review request with your skeleton into the message box', onClick: async () => {
        const text = skeletonReviewPrompt(title, d.input ?? '', r);
        try {
          await ctx.actions.insert(text);
          ctx.actions.toast('Added to the message box. Send it when ready.');
        } catch {
          insertFailed(ctx.actions, text);
        }
      } }, 'Ask Claude to review') : null,
    ),
    h(
      'div',
      { class: 'drill-res', role: 'status' },
      r
        ? [
            h('p', { class: r.score >= 7 ? 'ok' : 'bad' }, `${r.score}/10 in ${clock(Math.round((d.endedAt - d.startedAt) / 1000))}`),
            h('ul', { class: 'drill-errs plain' }, r.parts.filter((p) => p.of).map((p) => h('li', {}, `${p.got === p.of ? '✓' : p.got ? '◐' : '✗'} ${p.label} (${p.got}/${p.of})${p.note ? `: ${p.note}` : ''}`))),
            d.errors?.length ? h('ul', { class: 'drill-errs' }, d.errors.map((e) => h('li', {}, e))) : null,
          ]
        : null,
    ),
  );
}
