// Study plan (the Plan tab): the learning coordinator. The extension decides what to learn next, which
// prerequisite is missing, what to revise and when you are ready to progress; Claude decides how to teach.
// Merged from the standalone "Claude Learning Companion" 1.0.0 (26-Nov-2026). Pure (test/unit/plan.test.mjs).
//
// Storage: ccpPlan { version: 2, dailyMinutes, activeTrack, topicState: { [topicId]: TopicState }, sessions, capstone }
// TopicState (v2): { mastery 0-4, evidence {explain, trace, reconstruct, transfer}, hints, mistakes [{cat, note, at}],
//                    interval, dueAt, lastAt, attempts, good, hard, forgot, note, stage }
// `stage` is the version-1 self-grade (Introduced … Durable). It is kept as a legacy record and never counted as
// demonstrated mastery; only recordSession() raises `mastery`.
import { TRACKS, PATH, CAPSTONE } from './plan-curriculum.js';

export { TRACKS, PATH, CAPSTONE, STAGE_BEHAVIOUR } from './plan-curriculum.js';
export { planPrompt, capstonePrompt, MODES, LEGACY_MODES, PROFILE } from './plan-prompts.js';

export const PLAN_KEY = 'ccpPlan';
/** Where the bolted-on companion script (the unsigned "1.2.4 Learning Integrated" build) kept the same data. */
export const LEGACY_PLAN_KEY = 'ccpLearningCompanionV1';
export const PLAN_VERSION = 2;
export const MAX_SESSIONS = 500;
const MAX_MISTAKES = 30;
const DAY = 86400000;

export const ALL_TOPICS = TRACKS.flatMap((tr) => tr.topics.map((t, order) => ({ ...t, track: tr.id, trackName: tr.name, order, deferred: !!tr.deferred })));
export const TOPIC_BY_ID = Object.fromEntries(ALL_TOPICS.map((t) => [t.id, t]));

// ---------- levels ----------

/** Demonstrated mastery: a level is reached only by showing the skill, never by reading an explanation. */
export const MASTERY = ['Not yet shown', 'Understand', 'Reproduce', 'Apply', 'Transfer'];
export const MASTERY_HELP = ['', 'Can explain the idea', 'Can reconstruct the syntax or behaviour', 'Can use it independently', 'Can use it in a different problem'];
export const masteryLabel = (m) => MASTERY[Math.max(0, Math.min(4, m || 0))];
/** Version-1 self-grades, shown as an earlier record only. */
export const STAGES = ['Not started', 'Introduced', 'Developing', 'Usable', 'Durable'];
export const stageLabel = (s) => STAGES[Math.max(0, Math.min(4, s || 0))];

export const MISTAKE_CATS = [
  ['syntax', 'Syntax', 'Wrong declaration, generic type, method signature'],
  ['language', 'Language understanding', 'References, equality, mutability, object lifecycle'],
  ['api', 'API selection', 'Choosing the wrong collection or Java method'],
  ['dsa', 'DSA reasoning', 'Incorrect invariant, boundary or complexity'],
  ['oop', 'OOP design', 'Poor responsibility allocation or coupling'],
  ['framework', 'Framework understanding', 'Incorrect assumptions about Spring\'s behaviour'],
];
export const MISTAKE_LABEL = Object.fromEntries(MISTAKE_CATS.map(([id, label]) => [id, label]));

// Version-1 grades (still accepted: old backups and the legacy gradeTopic path).
export const GRADES = [
  ['forgot', 'Forgot'],
  ['hard', 'Hard'],
  ['good', 'Got it'],
  ['easy', 'Easy'],
];
/** Concept-map evidence a grade records (hard = recalled with help: neither proof nor a miss). */
export const EVIDENCE_FOR_GRADE = { forgot: 'review-forgot', hard: null, good: 'review-right', easy: 'review-right' };

// ---------- state ----------

export const emptyPlan = (now = Date.now()) => ({ version: PLAN_VERSION, createdAt: now, dailyMinutes: 45, activeTrack: 'java-essentials', topicState: {}, sessions: [], capstone: { done: {} } });
const EMPTY_STATE = { stage: 0, mastery: 0, hints: 0, interval: 0, dueAt: 0, lastAt: 0, attempts: 0, good: 0, hard: 0, forgot: 0, note: '' };
const EVIDENCE_KEYS = ['explain', 'trace', 'reconstruct', 'transfer'];
const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const num = (x, d = 0) => (Number.isFinite(x) ? x : d);

/** One stored topic state of any age → a clean v2 one (unknown fields kept; junk replaced by defaults). */
function cleanState(s) {
  if (!isObj(s)) return null;
  const out = { ...s };
  for (const [k, d] of Object.entries(EMPTY_STATE)) out[k] = typeof d === 'number' ? num(s[k], d) : typeof s[k] === 'string' ? s[k] : d;
  out.mastery = Math.max(0, Math.min(4, Math.round(out.mastery)));
  out.stage = Math.max(0, Math.min(4, Math.round(out.stage)));
  const ev = isObj(s.evidence) ? s.evidence : {};
  out.evidence = Object.fromEntries(EVIDENCE_KEYS.map((k) => [k, ev[k] === true]));
  out.mistakes = Array.isArray(s.mistakes) ? s.mistakes.filter((m) => isObj(m) && MISTAKE_LABEL[m.cat]).map((m) => ({ cat: m.cat, note: String(m.note ?? '').slice(0, 200), at: num(m.at) })).slice(0, MAX_MISTAKES) : [];
  return out;
}

/**
 * A stored plan of any age or shape → a usable v2 plan. Idempotent; never drops a topic id, note, attempt,
 * review date or session (unknown topic ids are kept too, so a newer backup is not trimmed by an older build).
 */
export function normalizePlan(p, now = Date.now()) {
  if (!isObj(p)) return emptyPlan(now);
  const base = emptyPlan(now);
  const topicState = {};
  if (isObj(p.topicState)) for (const [id, s] of Object.entries(p.topicState)) {
    const c = cleanState(s);
    if (c) topicState[id] = c;
  }
  // v1 started on "Java for LLD": its first topics now open Java Essentials.
  const active = p.activeTrack === 'java-lld' ? 'java-essentials' : p.activeTrack;
  const done = isObj(p.capstone?.done) ? Object.fromEntries(Object.entries(p.capstone.done).filter(([id, at]) => CAPSTONE.some((c) => c.id === id) && Number.isFinite(at))) : {};
  return {
    ...base,
    ...p,
    version: PLAN_VERSION,
    ...((p.version ?? 1) < PLAN_VERSION && !p.migratedFrom ? { migratedFrom: p.version ?? 1 } : {}),
    dailyMinutes: [30, 45, 60, 90].includes(p.dailyMinutes) ? p.dailyMinutes : base.dailyMinutes,
    topicState,
    sessions: Array.isArray(p.sessions) ? p.sessions.filter(isObj) : [],
    activeTrack: TRACKS.some((t) => t.id === active) ? active : base.activeTrack,
    capstone: { ...(isObj(p.capstone) ? p.capstone : {}), done },
  };
}

export const stateOf = (plan, id) => cleanState({ ...EMPTY_STATE, ...(plan.topicState?.[id] ?? {}) });

/** Met = shown at Reproduce or better, or self-graded Usable in version 1 (to be confirmed, not re-taught). */
export const prereqMet = (plan, id) => {
  const s = stateOf(plan, id);
  return s.mastery >= 2 || s.stage >= 3;
};
/** The prerequisites of a topic not yet met, deepest first (a missing prerequisite's own gaps come before it). */
export function missingPrereqs(plan, id, seen = new Set()) {
  const t = TOPIC_BY_ID[id];
  if (!t) return [];
  const out = [];
  for (const p of t.prereqs) {
    if (seen.has(p) || !TOPIC_BY_ID[p]) continue;
    seen.add(p);
    if (prereqMet(plan, p)) continue;
    out.push(...missingPrereqs(plan, p, seen), TOPIC_BY_ID[p]);
  }
  return out;
}

// ---------- recording a session ----------

const INTERVALS = [1, 2, 4, 8, 16, 32, 60];

/**
 * Learner-confirmed evidence from one Claude session. Claude's replies are never scraped: you record what
 * you showed. outcome: { mode, explain, trace, reconstruct, transfer (booleans), hints: 0 | 1 | 2 (several),
 * forgot (could not recall), mistakes: [{ cat, note }] }. Returns { plan, level, interval, evidenceKind }.
 *
 * Schedule: forgot → relearn, tomorrow · several hints → tomorrow · one hint → 2 days · independent
 * reconstruction → 4 days · independent transfer → 8 days, then doubling (max 60).
 */
export function recordSession(plan, id, outcome = {}, now = Date.now()) {
  if (!TOPIC_BY_ID[id]) return { plan, level: 0, interval: 0, evidenceKind: null };
  const s = stateOf(plan, id);
  const hints = Math.max(0, Math.min(2, Math.round(num(outcome.hints))));
  const shown = Object.fromEntries(EVIDENCE_KEYS.map((k) => [k, !outcome.forgot && outcome[k] === true]));
  const prev = s.mastery;
  s.attempts += 1;
  s.lastAt = now;
  s.hints += hints;
  const mistakes = (Array.isArray(outcome.mistakes) ? outcome.mistakes : []).filter((m) => m && MISTAKE_LABEL[m.cat]).map((m) => ({ cat: m.cat, note: String(m.note ?? '').trim().slice(0, 200), at: now }));
  s.mistakes = [...mistakes, ...s.mistakes].slice(0, MAX_MISTAKES);
  let level;
  if (outcome.forgot) {
    s.forgot += 1;
    level = 0;
    s.mastery = Math.max(0, prev - 1);
    s.interval = 1;
  } else {
    for (const k of EVIDENCE_KEYS) if (shown[k]) s.evidence[k] = true;
    level = shown.transfer && hints === 0 ? 4 : shown.reconstruct && hints === 0 ? 3 : shown.reconstruct || shown.transfer ? 2 : shown.explain || shown.trace ? 1 : 0;
    if (hints >= 2) {
      // Needed a lot of help: what was shown before is not current any more.
      s.hard += 1;
      s.mastery = Math.max(Math.min(prev, 2), Math.min(level, 1));
      s.interval = 1;
    } else {
      if (level >= 2) s.good += 1;
      s.mastery = Math.max(prev, level);
      s.interval =
        level === 4 ? (prev === 4 && s.interval >= 8 ? Math.min(60, s.interval * 2) : 8)
        : level === 3 ? 4
        : hints === 1 ? 2
        : level >= 1 ? 2
        : 1;
    }
  }
  s.dueAt = now + s.interval * DAY;
  const evidenceKind = outcome.forgot ? 'review-forgot' : level >= 3 ? 'review-right' : null;
  const session = { topic: id, at: now, mode: String(outcome.mode ?? ''), level, hints, forgot: !!outcome.forgot, mistakes: mistakes.map((m) => m.cat) };
  return {
    plan: { ...plan, topicState: { ...plan.topicState, [id]: s }, sessions: [session, ...plan.sessions].slice(0, MAX_SESSIONS) },
    level,
    interval: s.interval,
    evidenceKind,
  };
}

/** Version-1 self-grade (kept for old callers and backups): moves the legacy stage, never `mastery`. */
export function gradeTopic(plan, id, grade, now = Date.now()) {
  if (!TOPIC_BY_ID[id] || !GRADES.some(([g]) => g === grade)) return plan;
  const s = stateOf(plan, id);
  s.attempts += 1;
  s.lastAt = now;
  if (grade === 'forgot') {
    s.forgot += 1;
    s.stage = Math.max(0, s.stage - 1);
    s.interval = 1;
  } else if (grade === 'hard') {
    s.hard += 1;
    s.stage = Math.max(1, s.stage);
    s.interval = Math.max(1, Math.round((s.interval || 1) * 1.3));
  } else if (grade === 'good') {
    s.good += 1;
    s.stage = Math.min(4, Math.max(1, s.stage + 1));
    s.interval = INTERVALS.find((x) => x > s.interval) ?? Math.min(90, Math.round(s.interval * 1.5));
  } else {
    s.good += 1;
    s.stage = Math.min(4, Math.max(2, s.stage + 2));
    s.interval = Math.min(90, Math.max(3, Math.round((s.interval || 3) * 1.8)));
  }
  s.dueAt = now + s.interval * DAY;
  return { ...plan, topicState: { ...plan.topicState, [id]: s }, sessions: [{ topic: id, grade, at: now }, ...plan.sessions].slice(0, MAX_SESSIONS) };
}

export const setNote = (plan, id, note) => ({ ...plan, topicState: { ...plan.topicState, [id]: { ...stateOf(plan, id), note: String(note ?? '').trim().slice(0, 500) } } });

/** Remove one recorded mistake (recorded by mistake, or fixed and no longer worth testing). */
export function dropMistake(plan, id, index) {
  const s = stateOf(plan, id);
  s.mistakes = s.mistakes.filter((_, i) => i !== index);
  return { ...plan, topicState: { ...plan.topicState, [id]: s } };
}

// ---------- queries ----------

export const dueTopics = (plan, now = Date.now()) =>
  ALL_TOPICS.filter((t) => {
    const d = stateOf(plan, t.id).dueAt;
    return d && d <= now;
  }).sort((a, b) => stateOf(plan, a.id).dueAt - stateOf(plan, b.id).dueAt);
export const startedTopics = (plan) => ALL_TOPICS.filter((t) => {
  const s = stateOf(plan, t.id);
  return s.stage > 0 || s.mastery > 0 || s.attempts > 0;
});
/** Topics shown at Apply or Transfer. */
export const durableTopics = (plan) => ALL_TOPICS.filter((t) => stateOf(plan, t.id).mastery >= 3);
export const trackTopics = (trackId) => (TRACKS.find((t) => t.id === trackId) ?? TRACKS[0]).topics.map((t) => TOPIC_BY_ID[t.id]);

/** Percent of a track's topics shown at Apply or above. */
export function trackPct(plan, trackId) {
  const list = trackTopics(trackId);
  return list.length ? Math.round((list.filter((t) => stateOf(plan, t.id).mastery >= 3).length / list.length) * 100) : 0;
}

const UNLOCK_SHARE = 0.75;
/**
 * A path track is open when it is the first, when you have already practised in it, or when 75% of the
 * previous track is met (Reproduce, or Usable in version 1). Locked tracks can still be opened by hand.
 */
export function trackUnlocked(plan, trackId) {
  const i = PATH.findIndex((t) => t.id === trackId);
  if (i <= 0) return true;
  if (trackTopics(trackId).some((t) => stateOf(plan, t.id).attempts > 0)) return true;
  const prev = trackTopics(PATH[i - 1].id);
  return prev.filter((t) => prereqMet(plan, t.id)).length >= Math.ceil(prev.length * UNLOCK_SHARE);
}
export const trackDone = (plan, trackId) => trackTopics(trackId).every((t) => stateOf(plan, t.id).mastery >= 3);

/** The path track you are working in: your chosen one if open, else the first open one not finished. */
export function currentTrack(plan) {
  const chosen = PATH.find((t) => t.id === plan.activeTrack);
  if (chosen && trackUnlocked(plan, chosen.id) && !trackDone(plan, chosen.id)) return chosen;
  return PATH.find((t) => trackUnlocked(plan, t.id) && !trackDone(plan, t.id)) ?? PATH[PATH.length - 1];
}

/** First topic of the track not yet shown at Apply. */
export function nextTopic(plan, trackId = currentTrack(plan).id) {
  const list = trackTopics(trackId);
  return list.find((t) => stateOf(plan, t.id).mastery < 3) ?? list[0];
}

/**
 * Mistakes worth testing in a lesson on `id`: its own, its prerequisites' and those of topics sharing a concept,
 * from the last 60 days, newest first. Unrelated history is never sent.
 */
export function relatedMistakes(plan, id, now = Date.now(), limit = 4) {
  const t = TOPIC_BY_ID[id];
  if (!t) return [];
  const related = new Set([id, ...t.prereqs]);
  for (const o of ALL_TOPICS) if (o.concepts.some((c) => t.concepts.includes(c))) related.add(o.id);
  const seen = new Set();
  return [...related]
    .flatMap((rid) => stateOf(plan, rid).mistakes.map((m) => ({ ...m, topic: rid })))
    .filter((m) => now - m.at < 60 * DAY)
    .sort((a, b) => b.at - a.at)
    .filter((m) => {
      const k = `${m.cat}|${m.note.toLowerCase()}`;
      return seen.has(k) ? false : seen.add(k);
    })
    .slice(0, limit);
}

/** Topics with the same kind of mistake at least twice in three weeks: [{ topic, cat, count }], most first. */
export function repeatedMistakes(plan, now = Date.now()) {
  const out = [];
  for (const t of ALL_TOPICS) {
    const counts = {};
    for (const m of stateOf(plan, t.id).mistakes) if (now - m.at < 21 * DAY) counts[m.cat] = (counts[m.cat] ?? 0) + 1;
    for (const [cat, count] of Object.entries(counts)) if (count >= 2) out.push({ topic: t, cat, count });
  }
  return out.sort((a, b) => b.count - a.count);
}

export function mistakeTotals(plan) {
  const totals = Object.fromEntries(MISTAKE_CATS.map(([id]) => [id, 0]));
  for (const t of ALL_TOPICS) for (const m of stateOf(plan, t.id).mistakes) totals[m.cat] += 1;
  return totals;
}

// ---------- capstone ----------

/** Capstone milestones with status: done (you marked it built), ready (its topics reach Reproduce), locked. */
export function capstoneStatus(plan) {
  const done = plan.capstone?.done ?? {};
  return CAPSTONE.map((m) => ({ ...m, status: done[m.id] ? 'done' : m.needs.every((id) => prereqMet(plan, id)) ? 'ready' : 'locked', missing: m.needs.filter((id) => !prereqMet(plan, id)).map((id) => TOPIC_BY_ID[id]) }));
}
export const currentMilestone = (plan) => capstoneStatus(plan).find((m) => m.status !== 'done') ?? null;
export function markMilestone(plan, id, built, now = Date.now()) {
  if (!CAPSTONE.some((c) => c.id === id)) return plan;
  const done = { ...(plan.capstone?.done ?? {}) };
  if (built) done[id] = now;
  else delete done[id];
  return { ...plan, capstone: { ...(plan.capstone ?? {}), done } };
}

// ---------- recommendation ----------

/** Rough minutes per session mode, for the daily budget. */
export const MODE_MINUTES = { understand: 20, diagnose: 10, trace: 10, reconstruct: 15, transfer: 15, translate: 15, design: 25 };
const designTrack = (t) => t.track === 'lld' || t.track === 'spring';

/** The mode a topic is ready for: learn it, then reproduce it, then transfer it. */
export function modeFor(plan, id) {
  const t = TOPIC_BY_ID[id];
  const s = stateOf(plan, id);
  if (s.mastery === 0) return s.stage >= 3 ? 'diagnose' : 'understand';
  if (s.mastery < 3) return 'reconstruct';
  return designTrack(t) ? 'design' : 'transfer';
}

/**
 * Today's queue, by an explainable rule order (no model involved):
 *  1. a missing prerequisite of the next lesson → a short check of only that concept
 *  2. overdue revision, most overdue first
 *  3. a repeated mistake → a targeted diagnose session
 *  4. the next lesson in your current track
 *  5. a transfer exercise for a topic already shown at Apply
 * Filled to the daily time budget (at least one item). Items: { kind, topic, mode, minutes, reason }.
 */
export function recommend(plan, now = Date.now()) {
  const items = [];
  const used = new Set();
  const add = (kind, topic, mode, reason) => {
    if (!topic || used.has(topic.id)) return;
    used.add(topic.id);
    items.push({ kind, topic, mode, minutes: MODE_MINUTES[mode] ?? 15, reason });
  };
  const track = currentTrack(plan);
  const next = nextTopic(plan, track.id);
  const gap = missingPrereqs(plan, next.id)[0];
  if (gap) add('gap', gap, 'diagnose', `${next.title} needs it, and you have not shown it yet. Claude checks only this concept.`);
  for (const t of dueTopics(plan, now)) {
    const days = Math.max(0, Math.floor((now - stateOf(plan, t.id).dueAt) / DAY));
    add('review', t, stateOf(plan, t.id).mastery >= 3 ? (designTrack(t) ? 'design' : 'transfer') : 'reconstruct', days ? `Review due ${days} day${days === 1 ? '' : 's'} ago. Recall it before anything new.` : 'Review due today. Recall it before anything new.');
  }
  for (const r of repeatedMistakes(plan, now)) add('mistake', r.topic, 'diagnose', `${r.count} ${MISTAKE_LABEL[r.cat].toLowerCase()} mistakes recently. A session aimed at that gap.`);
  const s = stateOf(plan, next.id);
  add('lesson', next, modeFor(plan, next.id), s.mastery === 0 && s.stage >= 3 ? `Earlier self-grade: ${stageLabel(s.stage)}. One quick check confirms it instead of re-teaching it.` : s.mastery ? `You have shown ${masteryLabel(s.mastery)}. Next: reproduce it without help.` : `Next in ${track.name}.`);
  // after the next lesson: the following topics of the track, then transfers
  for (const t of trackTopics(track.id)) if (stateOf(plan, t.id).mastery < 3 && !missingPrereqs(plan, t.id).length) add('lesson', t, modeFor(plan, t.id), `Next in ${track.name}.`);
  for (const t of ALL_TOPICS) if (stateOf(plan, t.id).mastery === 3) add('transfer', t, designTrack(t) ? 'design' : 'transfer', 'Shown at Apply. Use it on a different problem to reach Transfer.');
  const budget = plan.dailyMinutes || 45;
  const queue = [];
  let total = 0;
  for (const it of items) {
    if (queue.length && total + it.minutes > budget) continue;
    queue.push(it);
    total += it.minutes;
  }
  return queue;
}

// ---------- export / backup ----------

/** A Markdown snapshot of the plan, worded for a Claude Project's learning-state file. */
export function planMarkdown(plan, now = Date.now()) {
  const lines = ['# Study plan: progress snapshot', '', `Exported: ${new Date(now).toISOString().slice(0, 10)}`, `Daily target: ${plan.dailyMinutes} minutes`, '', 'Mastery levels: Understand (explain) · Reproduce (reconstruct) · Apply (independently) · Transfer (different problem). All learner-confirmed; code was not necessarily compiled.', '', '## Learning record'];
  for (const tr of TRACKS) {
    const rows = [];
    for (const t of tr.topics) {
      const s = stateOf(plan, t.id);
      if (!s.attempts && !s.stage && !s.note && !s.mastery) continue;
      const ev = EVIDENCE_KEYS.filter((k) => s.evidence[k]);
      const mistakes = s.mistakes.slice(0, 3).map((m) => `${MISTAKE_LABEL[m.cat]}${m.note ? `: ${m.note}` : ''}`);
      rows.push(`- **${t.title}**: ${masteryLabel(s.mastery)}${s.stage ? ` (earlier self-grade: ${stageLabel(s.stage)})` : ''}; ${s.attempts} practice sessions; ${s.forgot} forgotten reviews${ev.length ? `; shown: ${ev.join(', ')}` : ''}${mistakes.length ? `; recent mistakes: ${mistakes.join('; ')}` : ''}.${s.note ? ` Memory cue: ${s.note}` : ''}`);
    }
    if (rows.length) lines.push('', `### ${tr.name}`, ...rows);
  }
  const due = dueTopics(plan, now);
  lines.push('', '## Due for revision', ...(due.length ? due.map((t) => `- ${t.title}`) : ['- None currently due.']));
  const cap = capstoneStatus(plan);
  lines.push('', '## Wallet capstone', ...cap.map((m) => `- ${m.title}: ${m.status}`));
  lines.push('', '## Instructions', 'Use this as supporting evidence, not proof of mastery. Verify independently through recall and implementation. Update 02_LEARNING_STATE.md only where the evidence supports it.');
  return lines.join('\n');
}

export const projectUpdate = (plan, now = Date.now()) =>
  `Update my 02_LEARNING_STATE.md using this progress snapshot. Preserve all previous evidence. Do not mark a topic mastered solely because of a level here; treat the levels as my own recorded evidence and ask for verification when necessary.\n\n${planMarkdown(plan, now)}`;

/**
 * Backup merge: per topic the more recently practised state wins; sessions are unioned, newest first; built
 * capstone milestones are unioned. Both sides are normalized first, so a version-1 backup merges cleanly and a
 * malformed one cannot corrupt the current plan.
 */
export function mergePlan(current, incoming) {
  const cur = normalizePlan(current);
  const inc = normalizePlan(incoming);
  const topicState = { ...cur.topicState };
  for (const [id, s] of Object.entries(inc.topicState)) if (!topicState[id] || (s?.lastAt ?? 0) >= (topicState[id]?.lastAt ?? 0)) topicState[id] = s;
  const seen = new Set();
  const sessions = [...inc.sessions, ...cur.sessions]
    .filter((x) => {
      const k = `${x?.topic}|${x?.grade ?? x?.mode}|${x?.at}`;
      return seen.has(k) ? false : seen.add(k);
    })
    .sort((a, b) => (b?.at ?? 0) - (a?.at ?? 0))
    .slice(0, MAX_SESSIONS);
  const done = { ...cur.capstone.done };
  for (const [id, at] of Object.entries(inc.capstone.done)) done[id] = Math.min(at, done[id] ?? at);
  return { ...cur, ...inc, version: PLAN_VERSION, topicState, sessions, capstone: { ...cur.capstone, ...inc.capstone, done } };
}
