// Drills: type Java from memory, get it checked, see it again on a spaced schedule. Pure
// (test/unit/drills.test.mjs). Decks: prep/drill-decks.js. View: tools/drills-view.js.
//
// Storage: ccpDrills { version: 1, deck, pace, bonus: { day, n }, state: { [drillId]: DrillState },
//                      log: [{ id, ok, at, peek?, hint?, sec? }], skeletons: [{ problem, at, score, seconds }],
//                      custom: { [drillId]: drill written by Claude (prep/claude-drills.js) } }
// DrillState: { interval (days), dueAt, firstAt, lastAt, lastRightAt, lastWrongAt, right, wrong, lastSec, bestSec }
//
// Schedule (successive relearning: recall it correctly, then again in later, wider-spaced sessions):
// - a clean answer comes back in 2, 4, 8, 16, 32, 60 days; clean AND within the drill's target time skips a step
//   (time is not spent on what is already fluent);
// - a miss (wrong, or the answer was peeked) comes back tomorrow, and getting it right later the same day does
//   not promote it: recalling something you were shown a minute ago is not proof;
// - a correct answer after the faded hint counts, but does not move the drill up.
import { DECKS, DRILL_BY_ID } from './drill-decks.js';
import { splitTypes } from './collect.js';
import { vet } from './claude-drills.js';

export const DRILLS_KEY = 'ccpDrills';
export const MAX_LOG = 1000;
export const MAX_SKELETONS = 100;
const DAY = 86400000;
const INTERVALS = [2, 4, 8, 16, 32, 60];
export const DUE_PER_SESSION = 5;

export const MAX_CUSTOM = 150;
export const PACES = [3, 5, 10];
export const BONUS_DRILLS = 3;
export const MINE = 'mine';

export const emptyDrills = () => ({ version: 1, deck: 'dsa', pace: 5, bonus: null, state: {}, log: [], skeletons: [], custom: {} });

/** A stored value of any age or shape → a usable one. */
export function normalizeDrills(d) {
  const base = emptyDrills();
  if (!d || typeof d !== 'object' || Array.isArray(d)) return base;
  return {
    ...base,
    ...d,
    deck: DECKS.some((x) => x.id === d.deck) || d.deck === MINE ? d.deck : base.deck,
    pace: PACES.includes(d.pace) ? d.pace : base.pace,
    custom: d.custom && typeof d.custom === 'object' && !Array.isArray(d.custom) ? d.custom : {},
    state: d.state && typeof d.state === 'object' && !Array.isArray(d.state) ? d.state : {},
    log: Array.isArray(d.log) ? d.log : [],
    skeletons: Array.isArray(d.skeletons) ? d.skeletons : [],
  };
}

const EMPTY = { interval: 0, dueAt: 0, firstAt: 0, lastAt: 0, lastRightAt: 0, lastWrongAt: 0, right: 0, wrong: 0, lastSec: 0, bestSec: 0 };
export const drillState = (data, id) => ({ ...EMPTY, ...(data.state?.[id] ?? {}) });
const dayOf = (t) => new Date(t).toDateString();
/** Local midnight `days` days after `t`: a drill due "tomorrow" is in tomorrow morning's session, not 24 h later (DST-safe). */
export const dayStart = (t, days = 0) => {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + days);
  return d.getTime();
};

/** The next day any drill falls due after `now`: { at, count } (count = drills due that day) or null. */
export function nextDue(data, now = Date.now()) {
  const later = Object.values(data.state ?? {}).map((s) => s?.dueAt).filter((t) => Number.isFinite(t) && t > now).sort((x, y) => x - y);
  return later.length ? { at: later[0], count: later.filter((t) => dayStart(t) === dayStart(later[0])).length } : null;
}
/** A due date in words: "later today", "tomorrow", "in 3 days". */
export function dueWords(at, now = Date.now()) {
  const days = Math.round((dayStart(at) - dayStart(now)) / 86400000);
  return days <= 0 ? 'later today' : days === 1 ? 'tomorrow' : `in ${days} days`;
}

/** Drills Claude wrote for you (the "From Claude" deck), oldest first. */
export const customDrills = (data) => Object.values(data.custom ?? {}).sort((a, b) => (a.addedAt ?? 0) - (b.addedAt ?? 0));
export const findDrill = (data, id) => DRILL_BY_ID[id] ?? data.custom?.[id] ?? null;
/** The built-in decks plus your "From Claude" deck. */
export const decksFor = (data) => [...DECKS, { id: MINE, name: 'From Claude', short: 'From Claude', intro: 'Drills Claude wrote for you. Each one is proven with your JDK before it counts: its own answer must pass its check, and an empty answer must not.', drills: customDrills(data) }];

/**
 * Seconds a fluent answer takes: thinking time plus typing at about two characters a second.
 * null for drills that are not typed code (blanks, choices).
 */
export function targetSeconds(drill) {
  if (drill?.kind !== 'code') return null;
  return Math.min(300, Math.max(20, 15 + Math.round(drill.answer.replace(/\s+/g, ' ').length / 2)));
}

/**
 * Record one attempt: the new data (input untouched).
 * peek: the answer was looked at (a miss). hint: the faded answer was shown (correct counts, no promotion).
 * seconds: how long the answer took, for the fluency rule.
 */
export function gradeDrill(data, id, ok, { peek = false, hint = false, seconds = 0, now = Date.now() } = {}) {
  const drill = findDrill(data, id);
  if (!drill) return data;
  const s = drillState(data, id);
  const clean = ok && !peek;
  s.firstAt ||= now;
  s.lastAt = now;
  let fast = false;
  if (clean) {
    const missedToday = s.lastWrongAt && dayOf(s.lastWrongAt) === dayOf(now);
    const target = targetSeconds(drill);
    fast = !hint && !missedToday && !!target && seconds > 0 && seconds <= target;
    s.right += 1;
    s.lastRightAt = now;
    if (seconds > 0) (s.lastSec = Math.round(seconds)), (s.bestSec = s.bestSec ? Math.min(s.bestSec, s.lastSec) : s.lastSec);
    const up = INTERVALS.filter((x) => x > s.interval);
    s.interval = missedToday ? 1 : hint ? Math.max(1, s.interval) : (fast ? up[1] : up[0]) ?? 60;
  } else {
    s.wrong += 1;
    s.lastWrongAt = now;
    s.interval = 1;
  }
  s.dueAt = dayStart(now, s.interval);
  const entry = { id, ok: clean, at: now, ...(peek ? { peek: true } : {}), ...(clean && hint ? { hint: true } : {}), ...(clean && seconds > 0 ? { sec: Math.round(seconds) } : {}), ...(fast ? { fast: true } : {}) };
  return { ...data, state: { ...data.state, [id]: s }, log: [entry, ...data.log].slice(0, MAX_LOG) };
}

/**
 * The answer with only its shape left: the first letter of every word, numbers and punctuation.
 * `PriorityQueue<int[]> pq = new …` → `P············<i··[]> p· = n·· …`. Enough to jog a memory, not enough to copy.
 */
export function fadeAnswer(answer) {
  return answer.replace(/"(?:[^"\\\n]|\\.)*"/g, (str) => `"${'·'.repeat(Math.max(0, str.length - 2))}"`).replace(/[A-Za-z_$][\w$]*/g, (w) => (w.length < 2 ? w : w[0] + '·'.repeat(w.length - 1)));
}

/** Drills you keep missing, most missed first: [{ drill, right, wrong }] (for "drill me on my weak spots"). */
export function weakDrills(data, max = 6) {
  return Object.entries(data.state)
    .map(([id, st]) => ({ drill: findDrill(data, id), right: st?.right ?? 0, wrong: st?.wrong ?? 0 }))
    .filter((x) => x.drill && x.wrong > 0 && x.wrong >= x.right)
    .sort((a, b) => b.wrong - b.right - (a.wrong - a.right))
    .slice(0, max);
}

/** Compile and runtime errors → the drills that practise what went wrong. Matched on the stored first line. */
export const ERROR_DRILLS = /** @type {[RegExp, string[]][]} */ ([
  [/possible lossy conversion|integer number too large/i, ['dsa-int-long']],
  [/cannot be dereferenced|incomparable types/i, ['dsa-list-to-array', 'dsa-string-compare']],
  [/missing return statement/i, ['dsa-binary-search']],
  [/bad return type in lambda|incompatible parameter types in lambda|lambda body is neither/i, ['dsa-sort-2d', 'dsa-pq-pair']],
  [/no suitable method found for sort|no suitable constructor found for PriorityQueue/i, ['dsa-arr-sort-desc', 'dsa-pq-pair']],
  [/unreported exception/i, ['lld-custom-exception']],
  [/cannot be referenced from a static context/i, ['lld-class-basic', 'lld-constants']],
  [/is not abstract and does not override abstract method/i, ['lld-interface-impl', 'lld-abstract']],
  [/might not have been initialized|not initialized in the default constructor/i, ['lld-class-basic', 'lld-immutable']],
  [/attempting to assign weaker access privileges|does not override or implement a method from a supertype/i, ['lld-equals', 'lld-comparable']],
  [/cannot infer type arguments|generic array creation|incompatible types: inference variable/i, ['lld-generic-box', 'lld-repository']],
  [/array required, but|cannot find symbol.*length/i, ['dsa-list-basic', 'dsa-arr-decl']],
  [/NullPointerException/, ['lld-optional', 'dsa-map-count']],
  [/ConcurrentModificationException/, ['dsa-remove-if']],
  [/IndexOutOfBoundsException/, ['dsa-binary-search', 'dsa-sliding-window']],
  [/cannot be cast to class java\.lang\.Comparable/, ['lld-comparable']],
  [/NoSuchElementException/, ['dsa-deque-queue', 'dsa-deque-stack']],
  [/NumberFormatException/, ['dsa-char-convert']],
  [/StackOverflowError/, ['dsa-memo', 'dsa-dfs']],
]);
export const MISTAKE_TIMES = 3;
const MISTAKE_WINDOW = 30 * DAY;

/**
 * Drills earned by your own repeated errors: an error pattern seen 3+ times in the last 30 days, counted since
 * you last got that drill right. → [{ id, times, sample }] most frequent first.
 * `evidence`: ccpEvidence ([{ at, kind, detail }]; one error is stored once per concept, so (at, detail) dedupes).
 */
export function mistakeDrills(evidence, data, now = Date.now()) {
  const seen = new Set();
  const errors = (evidence ?? []).filter((e) => {
    if ((e?.kind !== 'compile' && e?.kind !== 'runtime') || !e.detail || now - e.at > MISTAKE_WINDOW) return false;
    const k = `${e.at}|${e.detail}`;
    return seen.has(k) ? false : seen.add(k);
  });
  const found = new Map();
  for (const [re, ids] of ERROR_DRILLS) {
    const hits = errors.filter((e) => re.test(e.detail));
    for (const id of ids) {
      if (!findDrill(data, id)) continue;
      const since = drillState(data, id).lastRightAt;
      const mine = hits.filter((e) => e.at > since);
      if (mine.length < MISTAKE_TIMES) continue;
      const cur = found.get(id);
      if (!cur || mine.length > cur.times) found.set(id, { id, times: mine.length, sample: mine[mine.length - 1].detail });
    }
  }
  return [...found.values()].sort((a, b) => b.times - a.times);
}

/** New drills still allowed today: your daily pace (plus any "more" you asked for today) minus those already started. */
export function newAllowance(data, now = Date.now()) {
  const today = dayOf(now);
  const newToday = Object.values(data.state).filter((s) => s?.firstAt && dayOf(s.firstAt) === today).length;
  return Math.max(0, data.pace + (data.bonus?.day === today ? data.bonus.n : 0) - newToday);
}

/** Ask for a few more new drills today (on top of the daily pace). */
export function moreToday(data, now = Date.now()) {
  const today = dayOf(now);
  return { ...data, bonus: { day: today, n: (data.bonus?.day === today ? data.bonus.n : 0) + BONUS_DRILLS } };
}

/**
 * Today's session: drills from your own errors first (max 3), then up to 5 that are due (oldest first), then
 * new ones up to your daily pace, taken in turn from every deck (starting with the one you last opened):
 * mixing topics in one sitting is harder and sticks better than finishing one deck first.
 * → [{ drill, why: 'mistake' | 'due' | 'new', times? }]
 */
export function sessionQueue(data, evidence = [], now = Date.now()) {
  const out = [];
  const taken = new Set();
  for (const m of mistakeDrills(evidence, data, now).slice(0, 3)) {
    out.push({ drill: findDrill(data, m.id), why: 'mistake', times: m.times, sample: m.sample });
    taken.add(m.id);
  }
  const decks = decksFor(data);
  const due = decks.flatMap((x) => x.drills).filter((d) => !taken.has(d.id) && data.state[d.id]?.dueAt && data.state[d.id].dueAt <= now).sort((a, b) => data.state[a.id].dueAt - data.state[b.id].dueAt);
  for (const d of due.slice(0, DUE_PER_SESSION)) out.push({ drill: d, why: 'due' });
  const at = Math.max(0, decks.findIndex((x) => x.id === data.deck));
  const fresh = [...decks.slice(at), ...decks.slice(0, at)].map((x) => x.drills.filter((d) => !data.state[d.id] && !taken.has(d.id)));
  for (let left = newAllowance(data, now), i = 0; left > 0 && fresh.some((f) => f.length); i = (i + 1) % fresh.length) {
    const d = fresh[i].shift();
    if (d) out.push({ drill: d, why: 'new' }), (left -= 1);
  }
  return out;
}

export const attemptsToday = (data, now = Date.now()) => data.log.filter((l) => dayOf(l.at) === dayOf(now)).length;

/** { total, started, solid (interval of 8+ days), due } for one deck. */
export function deckStats(data, deckId, now = Date.now()) {
  const decks = decksFor(data);
  const deck = decks.find((d) => d.id === deckId) ?? decks[0];
  const st = deck.drills.map((d) => data.state[d.id]).filter(Boolean);
  return { total: deck.drills.length, started: st.length, solid: st.filter((s) => s.interval >= 8).length, due: st.filter((s) => s.dueAt && s.dueAt <= now).length };
}

// ---------- checking a code drill ----------

export const IMPORTS = 'import java.util.*; import java.util.function.*; import java.util.stream.*; import java.util.concurrent.*; import java.util.concurrent.atomic.*; import java.util.concurrent.locks.*; import java.time.*; import java.lang.annotation.*;';
// Spring drills compile against stand-in annotations in the default package: framework imports are not needed,
// and typing them is harmless (blanked, same line count).
const FRAMEWORK_IMPORT = /^[ \t]*import\s+(?:static\s+)?(?:org\.springframework|jakarta|javax|org\.junit|org\.mockito)\.[\w.*]+\s*;[ \t]*$/gm;
export const OK_MARK = 'DRILL_OK';
export const FAIL_MARK = 'DRILL_FAIL: ';
export const ANSWER_FILE = 'Answer.java';
export const CHECK_FILE = 'DrillCheck.java';
/** `public` on a top-level type would force the file's name; without it any file name compiles (same line count). */
// Also when the line is indented or starts with an annotation (`@Service public class …`).
const dropPublic = (src) => src.replace(/^([ \t]*(?:@[\w.]+(?:\([^)\n]*\))?[ \t]+)*)public[ \t]+(?=(?:(?:abstract|final|sealed|non-sealed|strictfp|static)[ \t]+)*(?:class|interface|enum|record|@interface)\b)/gm, '$1');
const indent = (s, pad) => s.split('\n').map((l) => (l ? pad + l : l)).join('\n');

/**
 * The files that check one answer: { files, mainClass, userFile, lineOffset } where a compiler line N in
 * `userFile` is line N - lineOffset of what you typed. The check class prints OK_MARK when every check holds,
 * or FAIL_MARK + the reason, and always exits (a forgotten thread pool must not hang the run).
 */
export function buildCheck(drill, answer, { nonce = Math.random().toString(36).slice(2, 10) } = {}) {
  // The pass line carries a fresh token, so an answer that prints the marker itself cannot pass.
  const okLine = `${OK_MARK} ${nonce}`;
  const typed = answer.replace(/\r\n?/g, '\n').replace(/\s+$/, '');
  const user = drill.lib ? typed.replace(FRAMEWORK_IMPORT, '') : typed;
  const type = drill.scope === 'type';
  const head = [IMPORTS, 'public class DrillCheck {', '    static void check(boolean ok, String what) { if (!ok) throw new IllegalStateException(what); }'];
  if (drill.scope === 'method') head.push(user);
  const methodOffset = 3;
  head.push('    public static void main(String[] args) {', '        try {');
  if (drill.pre) head.push(indent(drill.pre, '            '));
  const stmtOffset = head.join('\n').split('\n').length;
  if (drill.scope === 'stmt') head.push(user);
  const tail = [
    indent(drill.post, '            '),
    `            System.out.println("${okLine}");`,
    '            System.exit(0);',
    '        } catch (Throwable t) {',
    `            System.out.println("${FAIL_MARK}" + (t instanceof IllegalStateException ? t.getMessage() : String.valueOf(t)));`,
    '            System.exit(1);',
    '        }',
    '    }',
    '}',
    drill.support ?? '',
    drill.lib ?? '',
  ];
  const files = [{ name: CHECK_FILE, content: [...head, ...tail].join('\n') + '\n' }];
  if (type) files.push({ name: ANSWER_FILE, content: `${IMPORTS}\n${dropPublic(user)}\n` });
  return { files, mainClass: 'DrillCheck', okLine, userFile: type ? ANSWER_FILE : CHECK_FILE, lineOffset: type ? 1 : drill.scope === 'method' ? methodOffset : stmtOffset };
}

/** The idiom a drill is about is missing from the answer → what to use (the first one), else null. */
export function missingIdiom(drill, answer) {
  const src = answer.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
  return (drill.must ?? []).find(([re]) => !new RegExp(re).test(src))?.[1] ?? null;
}

/**
 * Read the runner's response for buildCheck(): { ok, kind, lines: [text] }.
 * kind: 'pass' | 'compile' | 'fail' | 'timeout' | 'unavailable'
 */
export function readCheck(res, built, answer) {
  if (!res?.compile) return { ok: false, kind: 'unavailable', lines: [res?.error ?? 'The Java runner did not answer.'] };
  const userLines = answer.replace(/\s+$/, '').split('\n').length;
  if (!res.compile.success) {
    const errs = (res.compile.diagnostics ?? []).filter((d) => d.kind === 'error');
    const mine = errs.filter((d) => d.file === built.userFile && d.line - built.lineOffset >= 1 && d.line - built.lineOffset <= userLines);
    // An error outside your lines is the check failing to find what the question asked for (a name, a signature).
    const lines = mine.length
      ? mine.slice(0, 6).map((d) => `line ${d.line - built.lineOffset}: ${d.message.split('\n')[0]}`)
      : errs.slice(0, 3).map((d) => `The check could not use your answer: ${d.message.split('\n').slice(0, 3).join(' ').replace(/\s+/g, ' ')}. Check the names and types the question asks for.`);
    return { ok: false, kind: 'compile', lines: lines.length ? lines : ['It did not compile.'] };
  }
  const run = res.run;
  if (!run) return { ok: false, kind: 'unavailable', lines: [res.error ?? 'It compiled, but could not be run.'] };
  if (run.timedOut) return { ok: false, kind: 'timeout', lines: ['It ran too long and was stopped: look for a loop that never ends.'] };
  const out = String(run.stdout ?? '');
  // The check's own line, and a clean exit (an answer can print anything, or exit early).
  const passed = out.split('\n').some((l) => l.trim() === built.okLine) && (run.exitCode == null || run.exitCode === 0);
  if (passed) return { ok: true, kind: 'pass', lines: [] };
  const why = out.split('\n').find((l) => l.startsWith(FAIL_MARK))?.slice(FAIL_MARK.length);
  return { ok: false, kind: 'fail', lines: [why ? `Not yet: ${why}` : 'It ran, but did not finish the check.'] };
}

// ---------- blanks and choices ----------

export const BLANK = '___';
export const blankCount = (drill) => drill.code.split(BLANK).length - 1;
const tidy = (s) => String(s ?? '').trim().replace(/^@/, '').replace(/\(\)$/, '').replace(/^["']|["']$/g, '');

/** → { ok, each: [true | false], expected: [first accepted answer] } (case matters: Java is case-sensitive). */
export function gradeBlanks(drill, given) {
  const each = drill.answers.map((accepted, i) => accepted.includes(tidy(given[i])));
  return { ok: each.every(Boolean), each, expected: drill.answers.map((a) => a[0]) };
}

/** A stable shuffle of a choice drill's options per day, so the right one is not always first. → [originalIndex] */
export function optionOrder(drill, now = Date.now()) {
  let seed = [...`${drill.id}${dayOf(now)}`].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
  const idx = drill.options.map((_, i) => i);
  for (let i = idx.length - 1; i > 0; i--) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const j = seed % (i + 1);
    [idx[i], idx[j]] = [idx[j], idx[i]];
  }
  return idx;
}

// ---------- retype: compare what you typed with the original ----------

const squeeze = (line) => line.replace(/\/\/.*$/, '').trim().replace(/\s+/g, ' ').replace(/ ?([^\w\s]) ?/g, '$1');
const meaningful = (text) =>
  text
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n')
    .map((raw) => ({ raw: raw.trimEnd(), key: squeeze(raw) }))
    .filter((l) => l.key);

/**
 * Line-by-line comparison that ignores spacing, blank lines and comments.
 * → { total, matched, score (0..1), missing: [original lines you did not type], extra: [your lines not in the original] }
 */
export function compareCode(original, typed) {
  const a = meaningful(original);
  const b = meaningful(typed);
  // Longest common subsequence, so one missing line does not make every later line look wrong.
  const lcs = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) lcs[i][j] = a[i].key === b[j].key ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
  const missing = [];
  const extra = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i].key === b[j].key) (i += 1), (j += 1);
    else if (lcs[i + 1][j] >= lcs[i][j + 1]) missing.push({ line: i + 1, text: a[i++].raw.trim() });
    else extra.push({ line: j + 1, text: b[j++].raw.trim() });
  }
  for (; i < a.length; i++) missing.push({ line: i + 1, text: a[i].raw.trim() });
  for (; j < b.length; j++) extra.push({ line: j + 1, text: b[j].raw.trim() });
  const matched = a.length - missing.length;
  return { total: a.length, matched, score: a.length ? matched / a.length : 0, missing, extra };
}

// ---------- timed LLD skeleton rounds ----------

export const SKELETON_MINUTES = 15;
// What an interviewer expects to see named in the first skeleton: each entry lists acceptable name fragments.
const S = (id, entities, hint) => ({ id, entities, hint });
export const SKELETONS = [
  S('parking-lot', [['ParkingLot', 'Lot'], ['Spot', 'Slot'], ['Vehicle'], ['Ticket'], ['Pricing', 'Fee', 'Strategy']], 'a pricing or spot-allocation strategy interface, and enums for vehicle and spot type'),
  S('vending-machine', [['VendingMachine', 'Machine'], ['Product', 'Item'], ['Inventory', 'Stock'], ['State'], ['Coin', 'Payment', 'Money']], 'a State interface with one class per machine state'),
  S('tic-tac-toe', [['Board'], ['Player'], ['Game'], ['Symbol', 'Mark', 'Piece'], ['Win', 'Rule', 'Strategy']], 'an enum for the marks and a win-check strategy that works for N×N'),
  S('logger', [['Logger'], ['Level'], ['Appender', 'Sink', 'Handler'], ['Message', 'Record', 'Event'], ['Format']], 'a level enum, an appender interface and a formatter'),
  S('lru-cache', [['Cache'], ['Node', 'Entry'], ['Evict', 'Policy'], ['List', 'Deque']], 'a Cache interface, a doubly linked node and an eviction policy'),
  S('rate-limiter', [['RateLimiter', 'Limiter'], ['Bucket', 'Window'], ['Strategy', 'Algorithm', 'Policy'], ['Request', 'Client', 'User']], 'a limiter interface with token-bucket and sliding-window implementations'),
  S('elevator', [['Elevator', 'Lift'], ['Request', 'Call'], ['Direction'], ['Scheduler', 'Dispatch', 'Strategy'], ['State', 'Status'], ['Floor', 'Door', 'Building', 'Controller']], 'direction and state enums, and a scheduling strategy interface'),
  S('library', [['Library', 'Catalog'], ['Book'], ['Member', 'User'], ['Loan', 'Lending', 'Issue', 'Borrow'], ['Fine', 'Reservation']], 'a book-copy status enum and a fine policy'),
  S('splitwise', [['User'], ['Expense'], ['Split'], ['Balance', 'Ledger'], ['Group']], 'a Split hierarchy (equal, exact, percent) or a split strategy'),
  S('bookmyshow', [['Movie'], ['Show', 'Screening'], ['Seat'], ['Booking', 'Ticket'], ['Theatre', 'Theater', 'Screen', 'Hall'], ['Payment', 'Lock']], 'a seat status enum and a seat-lock service'),
  S('atm', [['Atm', 'ATM'], ['Card'], ['Account'], ['State'], ['Dispenser', 'Cash'], ['Transaction']], 'a State interface and a chain of cash dispensers'),
  S('notification', [['Notification', 'Message'], ['Channel', 'Sender'], ['Template'], ['Factory'], ['Retry', 'Status']], 'a channel interface (SMS, email, push) and a factory'),
];
export const SKELETON_BY_ID = Object.fromEntries(SKELETONS.map((s) => [s.id, s]));

export const SKELETON_FILE = 'Skeleton.java';
export const skeletonFiles = (text) => [{ name: SKELETON_FILE, content: `${IMPORTS}\n${dropPublic(text.replace(/\r\n?/g, '\n'))}\n` }];

/**
 * Score a typed skeleton out of 10: compiles 3 · expected entities named 4 · an interface with a method 1 ·
 * an enum 1 · at least five types 1. → { score, parts: [{ label, got, of, note }], types: [{ name, kind }] }
 * `compiled`: true | false | null (the runner was not available: that part is left out and the rest rescaled).
 */
export function scoreSkeleton(problemId, text, compiled) {
  const spec = SKELETON_BY_ID[problemId];
  const types = splitTypes(text).map((t) => ({ name: t.name, kind: t.kind, source: t.source }));
  const names = types.map((t) => t.name.toLowerCase());
  const has = (alts) => alts.some((a) => names.some((n) => n.includes(a.toLowerCase())));
  const found = spec ? spec.entities.filter(has) : [];
  const absent = spec ? spec.entities.filter((e) => !has(e)).map((e) => e[0]) : [];
  const ifaceWithMethod = types.some((t) => t.kind === 'interface' && /\w\s*\([^)]*\)\s*;/.test(t.source));
  const parts = [
    { label: 'Compiles', got: compiled ? 3 : 0, of: compiled === null ? 0 : 3, note: compiled === null ? 'not checked: the Java runner is not available' : compiled ? '' : 'fix the errors below; a method needs a body ({ } or a throw) unless it is abstract or in an interface' },
    { label: 'Core entities named', got: spec ? Math.round((found.length / spec.entities.length) * 4) : 0, of: 4, note: absent.length ? `not found: ${absent.join(', ')}` : '' },
    { label: 'An interface with at least one method', got: ifaceWithMethod ? 1 : 0, of: 1, note: ifaceWithMethod ? '' : `consider ${spec?.hint ?? 'the behaviour that will vary'}` },
    { label: 'An enum for fixed choices', got: types.some((t) => t.kind === 'enum') ? 1 : 0, of: 1, note: '' },
    { label: 'Five or more types', got: types.length >= 5 ? 1 : 0, of: 1, note: types.length >= 5 ? '' : `${types.length} so far` },
  ];
  const of = parts.reduce((s, p) => s + p.of, 0);
  const got = parts.reduce((s, p) => s + p.got, 0);
  return { score: of ? Math.round((got / of) * 10) : 0, parts, types: types.map(({ name, kind }) => ({ name, kind })) };
}

export function recordSkeleton(data, problem, score, seconds, now = Date.now()) {
  return { ...data, skeletons: [{ problem, at: now, score, seconds }, ...data.skeletons].slice(0, MAX_SKELETONS) };
}

export function skeletonReviewPrompt(title, text, result) {
  return [
    `I am practising the first 15 minutes of a low-level design interview for "${title}": only the skeleton (interfaces, enums, class signatures, key fields), no method bodies.`,
    `My own check scored it ${result.score}/10${result.parts.filter((p) => p.note && p.got < p.of).map((p) => `; ${p.label.toLowerCase()}: ${p.note}`).join('')}.`,
    'Review it as the interviewer: which entity or relationship is missing or wrong, which responsibility sits in the wrong class, and where an interface or enum should replace what I wrote. Point to my lines. Do not rewrite the whole design; give me at most five concrete changes and one question you would ask next.',
    '',
    '```java',
    text.trim(),
    '```',
  ].join('\n');
}

const usableCustom = (d) => !!d && typeof d === 'object' && ['title', 'ask', 'scope', 'pre', 'support', 'post', 'answer'].every((k) => typeof (d[k] ?? '') === 'string') && !vet({ ...d, pre: d.pre ?? '', support: d.support ?? '' });

/** Backup merge: per drill the more recently practised state wins; the log and skeleton rounds are unioned, newest first. */
export function mergeDrills(current, incoming) {
  const cur = normalizeDrills(current);
  const inc = normalizeDrills(incoming);
  const state = { ...cur.state };
  for (const [id, s] of Object.entries(inc.state)) if (!state[id] || (s?.lastAt ?? 0) >= (state[id]?.lastAt ?? 0)) state[id] = s;
  // A drill proven on either side stays proven.
  // A drill proven here stays proven; one that arrives in a backup is proven again with your JDK before it counts
  // (a backup file is only data), and one missing its parts is left out.
  const custom = { ...cur.custom };
  for (const [id, d] of Object.entries(inc.custom))
    if (usableCustom(d)) custom[id] = { ...d, deck: MINE, kind: 'code', verified: !!(custom[id]?.verified && custom[id].answer === d.answer && custom[id].post === d.post) };
  const union = (a, b, key, cap) => {
    const seen = new Set();
    return [...a, ...b]
      .filter((x) => {
        const k = key(x);
        return seen.has(k) ? false : seen.add(k);
      })
      .sort((x, y) => (y?.at ?? 0) - (x?.at ?? 0))
      .slice(0, cap);
  };
  return {
    ...inc,
    ...cur, // this browser's deck, pace and today's extra drills stay as they are
    state,
    custom: Object.fromEntries(Object.entries(custom).sort((a, b) => (b[1]?.addedAt ?? 0) - (a[1]?.addedAt ?? 0)).slice(0, MAX_CUSTOM)),
    log: union(inc.log, cur.log, (x) => `${x?.id}|${x?.at}`, MAX_LOG),
    skeletons: union(inc.skeletons, cur.skeletons, (x) => `${x?.problem}|${x?.at}`, MAX_SKELETONS),
  };
}
