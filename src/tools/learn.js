// Learning evidence: what you got right/wrong, where your code broke, what you asked about.
// Feeds the concept map, the review notebook (mistakes written automatically) and the motivation layer
// (XP, streak, badges). Every graded question has an id (qid) so a misread grade can be flipped and all
// its effects (evidence, mistake, XP) are replaced exactly.
//
// Storage: ccpEvidence  [{ at, concept, kind, detail, conv, qid? }]
//          ccpMarks     { [conceptId]: 'new'|'learning'|'learned'|'revise' }   (your own ticks)
//          ccpActivity  [{ at, kind, xp, label, qid? }]                       (XP log)
//          ccpQuizzes   [{ at, key, right, total }]                           (for badges)
//          ccpBadges    [badgeId]                                             (already announced)
//          ccpResults   { [replyKey]: result }                                (cards under grading replies)
//          ccpPendingQuiz { [conv]: { at, assistantTurns, questions } }
//          ccpSeenMsgs  [hash]
//          ccpRound     the round being played { kind, id, title, conv, startedAt, marker, ended? }
//          ccpRounds    { [kind]: { [problemId]: [{ at, conv, msg, scores, first_gap, missed }] } } (mock-round scorecards)
//          mistakes     the workspace's review notebook (same schema as entries added by hand)
import { classify, classifyQuestion, classifyError, parseGrading, summarize, CONCEPT_BY_ID, HLD_CONTEXT_RE, LLD_CONTEXT_RE, isHldConcept } from '../prep/concepts.js';
import { parseScorecard, scoreLine } from '../prep/scorecard.js';
import { xpFor, levelFor, earnedBadges, BADGES } from '../prep/progress.js';
import { store, hash } from './dom.js';
import { designChecks, detectPatterns, CHECK_CONCEPT } from '../prep/design-checks.js';
import { conversationId as conversation, listTurns } from './page.js';
import { BACKUP_KEYS } from '../prep/backup.js';
import { withStatus } from '../prep/kit.js';

// Caps live in the backup table so an imported backup keeps exactly as much as these writers do.
const MAX_EVIDENCE = BACKUP_KEYS.ccpEvidence.cap;
const MAX_ACTIVITY = BACKUP_KEYS.ccpActivity.cap;
const MAX_QUIZZES = BACKUP_KEYS.ccpQuizzes.cap;
const MAX_RESULTS = BACKUP_KEYS.ccpResults.cap;
const MAX_ROUNDS = BACKUP_KEYS.ccpRounds.cap; // per problem
const DEDUPE_MS = 10 * 60 * 1000;

let queue = Promise.resolve();
/**
 * Serialise read-modify-write on storage (several events can arrive together). A failed read writes nothing:
 * the history is never replaced by `fn(fallback)` because one read failed.
 */
function update(key, fallback, fn) {
  const run = queue.then(async () => {
    const cur = await store.read(key, fallback);
    const next = fn(cur);
    if (next !== cur && !(await store.set(key, next))) console.warn(`[Claude Chat Plus] Could not save ${key}: browser storage is unavailable or full.`);
    return next; // fn returns the same object when nothing changed
  });
  queue = run.catch(() => {});
  return run;
}

const short = (s, n = 200) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

/** `at` defaults to now; a corrected quiz grade passes the question's original time so it keeps its age. */
export function recordEvidence(kind, concepts, { detail = '', qid = null, at = Date.now() } = {}) {
  if (!concepts.length) return Promise.resolve();
  const conv = conversation();
  const d = short(detail);
  return update('ccpEvidence', [], (list) => {
    const fresh = concepts
      .filter((concept) => qid || !list.some((e) => e.concept === concept && e.kind === kind && e.detail === d && at - e.at < DEDUPE_MS))
      .map((concept) => ({ at, concept, kind, detail: d, conv, ...(qid ? { qid } : {}) }));
    return fresh.length ? [...list, ...fresh].slice(-MAX_EVIDENCE) : list;
  });
}

// ---------- XP, levels, badges ----------

/** Log XP-earning work. Returns { xp, levelUp?, badges: [labels] } for a celebration toast. */
async function recordActivity(kind, { label = '', qid = null, at = Date.now() } = {}) {
  const total = (l) => l.reduce((s, a) => s + a.xp, 0);
  let xp = 0;
  let lvBefore = 1;
  // Read and write in one queued step, so simultaneous events see each other (daily caps, level-ups).
  const after = await update('ccpActivity', [], (list) => {
    xp = xpFor(kind, list, at); // daily caps are keyed by day: evaluate them on the activity's own day
    lvBefore = levelFor(total(list)).level;
    return [...list, { at, kind, xp, label: short(label, 120), ...(qid ? { qid } : {}) }].slice(-MAX_ACTIVITY);
  });
  const lv = levelFor(total(after));
  return { xp, levelUp: lv.level > lvBefore ? lv : null, badges: await newBadges(after) };
}

async function newBadges(activity) {
  const [quizzes, evidence, marks, known] = await Promise.all([store.get('ccpQuizzes', []), store.get('ccpEvidence', []), store.get('ccpMarks', {}), store.get('ccpBadges', [])]);
  // The "concepts learned" badges are about the Java/LLD map; system design concepts have their own sheet.
  const learned = summarize(evidence, marks).filter((r) => r.status === 'learned' && !isHldConcept(r.id)).length;
  const comebacks = countComebacks(evidence);
  const earned = earnedBadges({ activity, quizzes, learned, comebacks });
  const fresh = earned.filter((b) => !known.includes(b));
  if (fresh.length) await store.set('ccpBadges', [...known, ...fresh]);
  return fresh.map((id) => BADGES.find((b) => b.id === id)?.label ?? id);
}

/** A concept answered right after it had a mistake or a wrong answer. */
function countComebacks(evidence) {
  const badAt = new Map();
  let n = 0;
  for (const e of [...evidence].sort((a, b) => a.at - b.at)) {
    if (e.kind === 'quiz-wrong' || e.kind === 'mistake') badAt.set(e.concept, e.at);
    // Coming back means a later session, not the next question of the same quiz.
    else if (e.kind === 'quiz-right' && badAt.has(e.concept) && e.at - badAt.get(e.concept) > 60 * 60 * 1000) {
      n += 1;
      badAt.delete(e.concept);
    }
  }
  return n;
}

// ---------- code runs, doubts, lessons ----------

/** Compile errors and runtime failures from the workspace or from ▶ Run in the chat. */
export function recordRunResult(res) {
  const diags = (res?.compile?.diagnostics ?? []).filter((d) => d.kind === 'error');
  for (const d of diags.slice(0, 5)) {
    const msg = d.message.split('\n')[0];
    recordEvidence('compile', classifyError(msg), { detail: msg });
  }
  const runs = [res?.run, ...(res?.tests ?? [])].filter(Boolean);
  for (const r of runs) {
    if (r.exitCode === 0 || !r.stderr) continue;
    const line = r.stderr.split('\n').find((l) => /Exception|Error/.test(l)) ?? '';
    recordEvidence('runtime', classifyError(line), { detail: line });
  }
  if (res?.compile?.success && runs.length && runs.every((r) => r.exitCode === 0 && !r.timedOut)) recordActivity('run-ok', { label: 'Code ran cleanly' });
  for (const d of diags.slice(0, 3)) noteRepeatedError(d.message.split('\n')[0]);
}

const errorKey = (m) => m.replace(/'[^']*'|"[^"]*"|\b\w+\(\)|\b[A-Z]\w*\b/g, '…').slice(0, 90);

async function noteRepeatedError(msg) {
  const list = await store.get('ccpEvidence', []);
  const key = errorKey(msg);
  const times = list.filter((e) => e.kind === 'compile' && errorKey(e.detail) === key).length;
  if (times >= 3) {
    addMistake({
      type: 'compiler',
      title: `Recurring: ${msg.slice(0, 100)}`,
      what: `This compiler error has come up ${times} times.`,
      principle: '',
      question: `Why does Java report "${msg.slice(0, 120)}", and how do you avoid it?`,
      concepts: classifyError(msg),
    });
  }
}

/**
 * Which catalogue this chat is about, from the prompts that started it: true = system design round or quiz,
 * false = low-level design round or Java/LLD quiz, undefined = unknown (classify decides from the text).
 * Inside a system design chat "queue" or "lock" is never Java, and a rate limiter LLD round is never HLD.
 * `turns`: the page's turns when the caller already has them (default: read the page).
 */
export function chatIsHld(turns) {
  try {
    const mine = (turns ?? listTurns()).filter((t) => t.role === 'user').map((t) => t.text);
    if (mine.some((t) => HLD_CONTEXT_RE.test(t))) return true;
    if (mine.some((t) => LLD_CONTEXT_RE.test(t))) return false;
  } catch {
    // no page (tests): fall through
  }
  return undefined;
}

/** Questions asked in the doubts chat (or about quoted lesson text). */
export function recordDoubt(text) {
  recordActivity('doubt', { label: short(text, 80) });
  return recordEvidence('doubt', classify(text, 2), { detail: text });
}

/** A finished lesson message from Claude: concepts you have now met. Counted once per message. */
const seenEls = new WeakSet();
export async function recordSeen(el, turns) {
  if (seenEls.has(el)) return; // already counted (this runs after every page update)
  const text = (el.innerText ?? '').slice(0, 6000);
  if (text.length < 200) return;
  const id = hash(text.slice(0, 2000));
  const seen = await store.get('ccpSeenMsgs', []);
  if (seen.includes(id)) return seenEls.add(el);
  seenEls.add(el);
  await store.set('ccpSeenMsgs', [...seen, id].slice(-800));
  const heads = [...el.querySelectorAll('h1, h2, h3')].map((x) => x.textContent).join('\n');
  // In a system design chat (or when the lesson reads as one) "queue" or "lock" must not count towards Java.
  recordEvidence('seen', classify(`${heads}\n${heads}\n${text}`, 3, { hld: chatIsHld(turns) }), { detail: heads.split('\n')[0] || text.slice(0, 80) });
}

/** The review notebook's buttons (I remembered / Easy / I forgot). */
export async function recordReview(mistake, rating) {
  const ok = rating !== 'forgot';
  const concepts = classify(`${mistake.topic ?? ''}\n${mistake.title ?? ''}\n${mistake.question ?? ''}`, 2);
  recordEvidence(ok ? 'review-right' : 'review-forgot', concepts, { detail: mistake.title });
  return recordActivity(ok ? 'review-remembered' : 'review-forgot', { label: mistake.title });
}

// ---------- quizzes ----------

export async function quizSubmitted(questions, answers, assistantTurns) {
  const conv = conversation();
  if (!conv) return;
  const qs = questions.map((q, i) => {
    const key = answers.choices?.[i];
    const opt = q.options?.find((o) => o.key === key);
    return { text: q.text, options: q.options ?? [], answer: opt ? (q.trueFalse ? opt.text : `${opt.key}) ${opt.text}`) : (answers.notes?.[i] ?? '').trim() || '(skipped)' };
  });
  await update('ccpPendingQuiz', {}, (all) => ({ ...all, [conv]: { at: Date.now(), assistantTurns, questions: qs } }));
}

export const replyKey = (el) => hash((el.innerText ?? '').slice(0, 400));

/**
 * The stored state checkGrading and checkScorecard start from, in one storage read (they run after every page
 * update): { pendingQuizzes, round }.
 */
export async function readLearnState() {
  try {
    const r = await chrome.storage.local.get(['ccpPendingQuiz', 'ccpRound']);
    return { pendingQuizzes: r.ccpPendingQuiz ?? {}, round: r.ccpRound ?? null };
  } catch {
    return { pendingQuizzes: {}, round: null };
  }
}

/**
 * When Claude finishes a message: if an answered quiz is waiting in this chat, read the grading and
 * apply it. Returns the stored result (for the card under the reply), or null.
 * `pendingQuizzes` / `turns`: already read by the caller this update (default: read them here).
 */
/** @param {HTMLElement[]} assistantEls @param {{ pendingQuizzes?: Record<string, any>, turns?: any[] }} [opts] */
export async function checkGrading(assistantEls, { pendingQuizzes, turns } = {}) {
  const conv = conversation();
  if (!conv) return null;
  const all = pendingQuizzes ?? (await store.get('ccpPendingQuiz', {}));
  const pending = all[conv];
  if (!pending) return null;
  if (Date.now() - pending.at > 30 * 60 * 1000) {
    delete all[conv];
    await store.set('ccpPendingQuiz', all);
    return null;
  }
  if (assistantEls.length <= pending.assistantTurns) return null;
  const reply = assistantEls[pending.assistantTurns];
  const text = reply.innerText ?? '';
  const grades = parseGrading(text, pending.questions.length);
  delete all[conv];
  await store.set('ccpPendingQuiz', all);
  if (!grades.length) return null;
  const key = replyKey(reply);
  const lines = text.split('\n');
  const hld = chatIsHld(turns);
  const items = pending.questions.map((q, i) => {
    const g = grades.find((x) => x.q === i + 1);
    return { n: i + 1, text: q.text, options: q.options, answer: q.answer, verdict: g?.verdict ?? null, concepts: classifyQuestion(q, { hld }), explanation: explanationFor(lines, i + 1), qid: `${key}:${i + 1}` };
  });
  const before = await conceptSnapshot();
  let xp = 0;
  const celebrations = [];
  for (const it of items) {
    if (!it.verdict) continue;
    const r = await applyVerdict(it, it.verdict);
    xp += r.xp;
    if (r.levelUp) celebrations.push(`Level ${r.levelUp.level}: ${r.levelUp.name}`);
    celebrations.push(...r.badges.map((b) => `Badge: ${b}`));
  }
  const { right, total } = tally(items);
  await update('ccpQuizzes', [], (l) => [...l, { at: Date.now(), key, right, total }].slice(-MAX_QUIZZES));
  const result = { key, at: Date.now(), items, xp, right, total, deltas: await deltasSince(before, items), celebrations };
  await update('ccpResults', {}, (r) => ({ ...trimResults(r), [key]: result }));
  return result;
}

const tally = (items) => {
  const graded = items.filter((i) => i.verdict);
  return { right: graded.filter((i) => i.verdict === 'right').length, total: graded.length };
};

const KIND = { right: 'quiz-right', partial: 'quiz-partial', wrong: 'quiz-wrong' };
const ACT = { right: 'answer-right', partial: 'answer-partial', wrong: 'answer-wrong' };

/**
 * Record one graded answer. `at` (default now) dates the evidence and XP; `keepMistake` updates the
 * question's existing notebook entry in place (keeps its review schedule) instead of adding one.
 */
async function applyVerdict(it, verdict, { at = Date.now(), keepMistake = false } = {}) {
  await recordEvidence(KIND[verdict], it.concepts, { detail: it.text, qid: it.qid, at });
  if (verdict !== 'right') {
    const what = `I answered: ${it.answer}${verdict === 'partial' ? ' (partly right)' : ''}`;
    const kept = keepMistake && (await updateMistake(it.qid, { what }));
    if (!kept) {
      await addMistake({
        type: 'concept',
        title: it.text.slice(0, 120),
        what,
        principle: it.explanation,
        question: [it.text, ...it.options.map((o) => `${o.key}) ${o.text}`)].join('\n'),
        concepts: it.concepts,
        evidence: false, // already counted as quiz-wrong/partial
        qid: it.qid,
      });
    }
  }
  return recordActivity(ACT[verdict], { label: it.text, qid: it.qid, at });
}

/** Change fields of the notebook entry made for a question. Returns true when that entry exists. */
async function updateMistake(qid, fields) {
  let found = false;
  await update('mistakes', [], (list) => {
    if (!list.some((m) => m.qid === qid)) return list;
    found = true;
    return list.map((m) => (m.qid === qid ? { ...m, ...fields, updatedAt: Date.now() } : m));
  });
  return found;
}

/**
 * When a question was originally answered: the oldest of its evidence and XP rows, else the stored result's
 * time. Used so that correcting a grade keeps the original date (decay, streak and daily XP stay put).
 */
function originalTime(evidence, activity, qid, fallback) {
  const times = [...evidence, ...activity].filter((r) => r.qid === qid && Number.isFinite(r.at)).map((r) => r.at);
  return times.length ? Math.min(...times) : fallback;
}

/** Your correction of a misread grade: undo everything that question did, then apply the new verdict. */
export async function flipVerdict(key, n, verdict) {
  const results = await store.get('ccpResults', {});
  const res = results[key];
  const it = res?.items.find((i) => i.n === n);
  if (!it || it.verdict === verdict) return res;
  const before = await conceptSnapshot();
  // The correction keeps the original date: read it before the old rows are removed.
  const [oldEvidence, oldActivity] = await Promise.all([store.get('ccpEvidence', []), store.get('ccpActivity', [])]);
  const at = originalTime(oldEvidence, oldActivity, it.qid, res.at);
  // Wrong/partial -> wrong/partial: the notebook entry stays (same review schedule), only its text changes.
  const keepMistake = it.verdict !== 'right' && verdict !== 'right';
  await update('ccpEvidence', [], (l) => l.filter((e) => e.qid !== it.qid));
  if (!keepMistake) await update('mistakes', [], (l) => l.filter((m) => m.qid !== it.qid));
  await update('ccpActivity', [], (l) => l.filter((a) => a.qid !== it.qid));
  it.verdict = verdict;
  await applyVerdict(it, verdict, { at, keepMistake });
  const act = await store.get('ccpActivity', []);
  Object.assign(res, tally(res.items));
  res.xp = act.filter((a) => res.items.some((i) => i.qid === a.qid)).reduce((s, a) => s + a.xp, 0);
  const moved = await deltasSince(before, [it]);
  res.deltas = mergeDeltas(res.deltas, moved);
  await update('ccpResults', {}, (r) => ({ ...r, [key]: res }));
  await update('ccpQuizzes', [], (l) => l.map((q) => (q.key === key ? { ...q, right: res.right, total: res.total } : q)));
  return res;
}

async function conceptSnapshot() {
  const [ev, marks] = await Promise.all([store.get('ccpEvidence', []), store.get('ccpMarks', {})]);
  return Object.fromEntries(summarize(ev, marks).map((r) => [r.id, { strength: r.strength, status: r.status }]));
}

async function deltasSince(before, items) {
  await queue;
  const after = await conceptSnapshot();
  const ids = [...new Set(items.flatMap((i) => i.concepts))];
  return ids.map((id) => ({ id, label: CONCEPT_BY_ID[id]?.label ?? id, from: before[id]?.strength ?? null, to: after[id]?.strength ?? null, statusFrom: before[id]?.status, statusTo: after[id]?.status }));
}

function mergeDeltas(old, moved) {
  const out = (old ?? []).map((d) => ({ ...d }));
  for (const m of moved) {
    const d = out.find((x) => x.id === m.id);
    if (d) Object.assign(d, { to: m.to, statusTo: m.statusTo });
    else out.push(m);
  }
  return out;
}

/** The newest results but one, so the result about to be added makes MAX_RESULTS. */
function trimResults(r) {
  const entries = Object.entries(r).sort((a, b) => b[1].at - a[1].at).slice(0, MAX_RESULTS - 1);
  return Object.fromEntries(entries);
}

/** Claude's explanation for question n: its line plus the following lines until the next numbered one. */
function explanationFor(lines, n) {
  const start = lines.findIndex((l) => new RegExp(`^\\s*(?:\\*\\*)?(?:q(?:uestion)?\\s*)?${n}\\s*[.):\\-—–]`, 'i').test(l));
  if (start < 0) return '';
  const out = [lines[start]];
  for (let i = start + 1; i < lines.length && out.length < 5; i += 1) {
    if (/^\s*(?:\*\*)?(?:q(?:uestion)?\s*)?\d{1,2}\s*[.):\-—–]/i.test(lines[i])) break;
    if (lines[i].trim()) out.push(lines[i]);
  }
  return out.join('\n').replace(/\*\*/g, '').trim().slice(0, 600);
}

// ---------- mock-round scorecards ----------

const scoredEls = new WeakMap(); // assistant element -> textContent length when its text was last parsed

/**
 * When Claude finishes a message in a chat that has a mock round (the Interview tab's Start button), read its
 * ```scorecard block and keep it under ccpRounds[kind][problemId]. A round started from /new has no conversation
 * yet: it is bound to the first chat whose user message carries the round's opening line. Returns the stored
 * scorecard { kind, id, title, scores, first_gap, missed, line } for a toast, or null (nothing new, garbled or absent).
 * `round` / `turns`: already read by the caller this update (default: read them here).
 */
/** @param {HTMLElement[]} assistantEls @param {{ round?: any, turns?: any[] }} [opts] */
export async function checkScorecard(assistantEls, { round: known, turns } = {}) {
  const conv = conversation();
  const last = assistantEls[assistantEls.length - 1];
  if (!conv || !last) return null;
  // Cheap exits first (this runs after every page update): a message already read at this length, or one that
  // cannot hold a scorecard. textContent is free; innerText (below) lays the message out.
  const raw = last.textContent;
  if (typeof raw === 'string' && (scoredEls.get(last) === raw.length || !raw.includes('dimensions'))) return null;
  let round = known !== undefined ? known : await store.get('ccpRound', null);
  if (!round?.kind || !round.id) return null;
  if (round.conv && round.conv !== conv) return null;
  const text = last.innerText ?? '';
  if (!text.includes('dimensions')) return null; // cheap exit: nearly every message
  if (!round.conv) {
    if (!round.marker || !(turns ?? listTurns()).some((t) => t.role === 'user' && t.text.includes(round.marker))) return null;
    round = { ...round, conv };
    await store.set('ccpRound', round);
  }
  const card = parseScorecard(text, round.kind);
  const seen = () => typeof raw === 'string' && scoredEls.set(last, raw.length);
  if (!card) {
    seen(); // the same text will not parse next time either
    return null;
  }
  const msg = hash(text.slice(-2000));
  let fresh = false;
  await update('ccpRounds', {}, (all) => {
    const list = all[round.kind]?.[round.id] ?? [];
    if (list.some((r) => r.msg === msg)) return all;
    fresh = true;
    const entry = { at: Date.now(), conv, msg, scores: card.scores, first_gap: card.first_gap, missed: card.missed };
    return { ...all, [round.kind]: { ...all[round.kind], [round.id]: [...list, entry].slice(-MAX_ROUNDS) } };
  });
  seen();
  if (!fresh) return null;
  // done / redo / attempted stay as they are
  await update('ccpKit', { lld: {}, hld: {} }, (kit) => (kit[round.kind]?.[round.id]?.status ? kit : withStatus(kit, round.kind, round.id, 'attempted')));
  return { ...card, id: round.id, title: round.title, line: scoreLine(card.scores, round.kind) };
}

// ---------- the review notebook ----------

/** Mistakes Claude named in a practice review (type 'dsa' for C++, 'sql') join the review notebook (1-2-4-8… days). */
export async function addPracticeMistakes(type, problem, review) {
  for (const m of review.mistakes) {
    await addMistake({
      type,
      title: m.title,
      what: `${problem.title}: ${m.what}`.slice(0, 700),
      principle: m.fix,
      question: `In "${problem.title}" you made this mistake: ${m.title}. What is the rule, and how would you code it correctly?`,
      evidence: false,
    });
  }
}

export const addDsaMistakes = (problem, review) => addPracticeMistakes('dsa', problem, review);

async function addMistake({ type, title, what, principle, question, concepts = [], evidence = true, qid = null }) {
  const now = Date.now();
  const topic = concepts.map((c) => CONCEPT_BY_ID[c]?.label).filter(Boolean).join(', ');
  await update('mistakes', [], (list) => {
    if (list.some((m) => m.title === title && m.type === type)) return list;
    return [
      ...list,
      {
        id: `m${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`,
        type,
        title,
        what,
        why: '',
        principle,
        example: '',
        question,
        projectKey: null,
        topic,
        auto: true,
        ...(qid ? { qid } : {}),
        createdAt: now,
        updatedAt: now,
        card: { box: 0, due: now, reviews: 0, lapses: 0, lastReviewed: null },
      },
    ];
  });
  if (evidence && concepts.length) recordEvidence('mistake', concepts, { detail: title });
}

// ---------- Claude's topic ratings (from ⇣ Collect) ----------

/** Replace each topic's previous rating with the new one. Returns { strong, ok, weak, notSeen }. */
export async function applyAssessment(list) {
  const at = Date.now();
  const rated = new Set(list.map((a) => a.id));
  await update('ccpEvidence', [], (l) => [
    ...l.filter((e) => !(e.kind.startsWith('assessment-') && rated.has(e.concept))),
    ...list.filter((a) => a.level !== 'not-seen').map((a) => ({ at, concept: a.id, kind: `assessment-${a.level}`, detail: short(a.why || `Claude rated you ${a.level}`), conv: conversation() })),
  ]);
  const count = (lv) => list.filter((a) => a.level === lv).length;
  return { strong: count('strong'), ok: count('ok'), weak: count('weak'), notSeen: count('not-seen') };
}

// ---------- evidence from your code (LLD sheet) ----------

/**
 * Patterns you applied (+) and design smells (-) in a project's current code. One snapshot per project:
 * the latest code replaces that project's previous code evidence; unchanged code is not re-dated, so the
 * evidence ages like everything else. Smells count once per topic (the count goes in the detail).
 */
export async function recordCodeEvidence(projectKey, files, checks = null) {
  if (!projectKey) return;
  const java = files.filter((f) => f.name.endsWith('.java'));
  const sig = hash(java.map((f) => f.name + f.content).join('\0'));
  const src = `code:${projectKey}`;
  const at = Date.now();
  const applied = detectPatterns(java).map((p) => ({ at, concept: p.id, kind: 'code-applied', detail: short(`Used in ${p.where}: ${p.why}`), src, sig }));
  const perConcept = new Map();
  for (const c of (checks ?? designChecks(java)).filter((x) => CHECK_CONCEPT[x.id])) {
    const k = CHECK_CONCEPT[c.id];
    perConcept.set(k, [...(perConcept.get(k) ?? []), c]);
  }
  const smells = [...perConcept].map(([concept, list]) => ({ at, concept, kind: 'code-smell', detail: short(`${list.length > 1 ? `${list.length} design checks: ` : ''}${list.map((c) => `${c.title} (${c.file}:${c.line})`).join('; ')}`), src, sig }));
  await update('ccpEvidence', [], (l) => {
    const old = l.filter((e) => e.src === src);
    if (old.length ? old.every((e) => e.sig === sig) : !applied.length && !smells.length) return l; // nothing new
    return [...l.filter((e) => e.src !== src), ...applied, ...smells].slice(-MAX_EVIDENCE);
  });
}
