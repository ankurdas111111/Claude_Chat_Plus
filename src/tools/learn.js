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
//          mistakes     the workspace's review notebook (same schema as entries added by hand)
import { classify, classifyQuestion, classifyError, parseGrading, summarize, CONCEPT_BY_ID } from '../prep/concepts.js';
import { xpFor, levelFor, earnedBadges, BADGES } from '../prep/progress.js';
import { store, hash } from './dom.js';
import { designChecks, detectPatterns, CHECK_CONCEPT } from '../prep/design-checks.js';
import { conversationId as conversation } from './page.js';

const MAX_EVIDENCE = 3000;
const DEDUPE_MS = 10 * 60 * 1000;

let queue = Promise.resolve();
/** Serialise read-modify-write on storage (several events can arrive together). */
function update(key, fallback, fn) {
  const run = queue.then(async () => {
    const cur = await store.get(key, fallback);
    const next = fn(cur);
    if (next !== cur) await store.set(key, next); // fn returns the same object when nothing changed
    return next;
  });
  queue = run.catch(() => {});
  return run;
}

const short = (s, n = 200) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

export function recordEvidence(kind, concepts, detail = '', qid = null) {
  if (!concepts.length) return Promise.resolve();
  const at = Date.now();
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
async function recordActivity(kind, label = '', qid = null) {
  const total = (l) => l.reduce((s, a) => s + a.xp, 0);
  let xp = 0;
  let lvBefore = 1;
  // Read and write in one queued step, so simultaneous events see each other (daily caps, level-ups).
  const after = await update('ccpActivity', [], (list) => {
    xp = xpFor(kind, list);
    lvBefore = levelFor(total(list)).level;
    return [...list, { at: Date.now(), kind, xp, label: short(label, 120), ...(qid ? { qid } : {}) }].slice(-5000);
  });
  const lv = levelFor(total(after));
  return { xp, levelUp: lv.level > lvBefore ? lv : null, badges: await newBadges(after) };
}

async function newBadges(activity) {
  const [quizzes, evidence, marks, known] = await Promise.all([store.get('ccpQuizzes', []), store.get('ccpEvidence', []), store.get('ccpMarks', {}), store.get('ccpBadges', [])]);
  const learned = summarize(evidence, marks).filter((r) => r.status === 'learned').length;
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
    recordEvidence('compile', classifyError(msg), msg);
  }
  const runs = [res?.run, ...(res?.tests ?? [])].filter(Boolean);
  for (const r of runs) {
    if (r.exitCode === 0 || !r.stderr) continue;
    const line = r.stderr.split('\n').find((l) => /Exception|Error/.test(l)) ?? '';
    recordEvidence('runtime', classifyError(line), line);
  }
  if (res?.compile?.success && runs.length && runs.every((r) => r.exitCode === 0 && !r.timedOut)) recordActivity('run-ok', 'Code ran cleanly');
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

/** Questions asked in the doubts chat (or about quoted lesson text). */
export function recordDoubt(text) {
  recordActivity('doubt', short(text, 80));
  return recordEvidence('doubt', classify(text, 2), text);
}

/** A finished lesson message from Claude: concepts you have now met. Counted once per message. */
const seenEls = new WeakSet();
export async function recordSeen(el) {
  if (seenEls.has(el)) return; // already counted (this runs after every page update)
  const text = (el.innerText ?? '').slice(0, 6000);
  if (text.length < 200) return;
  const id = hash(text.slice(0, 2000));
  const seen = await store.get('ccpSeenMsgs', []);
  if (seen.includes(id)) return seenEls.add(el);
  seenEls.add(el);
  await store.set('ccpSeenMsgs', [...seen, id].slice(-800));
  const heads = [...el.querySelectorAll('h1, h2, h3')].map((x) => x.textContent).join('\n');
  recordEvidence('seen', classify(`${heads}\n${heads}\n${text}`, 3), heads.split('\n')[0] || text.slice(0, 80));
}

/** The review notebook's buttons (I remembered / Easy / I forgot). */
export async function recordReview(mistake, rating) {
  const ok = rating !== 'forgot';
  const concepts = classify(`${mistake.topic ?? ''}\n${mistake.title ?? ''}\n${mistake.question ?? ''}`, 2);
  recordEvidence(ok ? 'review-right' : 'review-forgot', concepts, mistake.title);
  return recordActivity(ok ? 'review-remembered' : 'review-forgot', mistake.title);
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
 * When Claude finishes a message: if an answered quiz is waiting in this chat, read the grading and
 * apply it. Returns the stored result (for the card under the reply), or null.
 */
export async function checkGrading(assistantEls) {
  const conv = conversation();
  if (!conv) return null;
  const all = await store.get('ccpPendingQuiz', {});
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
  const items = pending.questions.map((q, i) => {
    const g = grades.find((x) => x.q === i + 1);
    return { n: i + 1, text: q.text, options: q.options, answer: q.answer, verdict: g?.verdict ?? null, concepts: classifyQuestion(q), explanation: explanationFor(lines, i + 1), qid: `${key}:${i + 1}` };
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
  await update('ccpQuizzes', [], (l) => [...l, { at: Date.now(), key, right, total }].slice(-500));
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

async function applyVerdict(it, verdict) {
  recordEvidence(KIND[verdict], it.concepts, it.text, it.qid);
  if (verdict !== 'right') {
    addMistake({
      type: 'concept',
      title: it.text.slice(0, 120),
      what: `I answered: ${it.answer}${verdict === 'partial' ? ' (partly right)' : ''}`,
      principle: it.explanation,
      question: [it.text, ...it.options.map((o) => `${o.key}) ${o.text}`)].join('\n'),
      concepts: it.concepts,
      evidence: false, // already counted as quiz-wrong/partial
      qid: it.qid,
    });
  }
  return recordActivity(ACT[verdict], it.text, it.qid);
}

/** Your correction of a misread grade: undo everything that question did, then apply the new verdict. */
export async function flipVerdict(key, n, verdict) {
  const results = await store.get('ccpResults', {});
  const res = results[key];
  const it = res?.items.find((i) => i.n === n);
  if (!it || it.verdict === verdict) return res;
  const before = await conceptSnapshot();
  await update('ccpEvidence', [], (l) => l.filter((e) => e.qid !== it.qid));
  await update('mistakes', [], (l) => l.filter((m) => m.qid !== it.qid));
  await update('ccpActivity', [], (l) => l.filter((a) => a.qid !== it.qid));
  it.verdict = verdict;
  await applyVerdict(it, verdict);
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

function trimResults(r) {
  const entries = Object.entries(r).sort((a, b) => b[1].at - a[1].at).slice(0, 199);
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

// ---------- the review notebook ----------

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
  if (evidence && concepts.length) recordEvidence('mistake', concepts, title);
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
