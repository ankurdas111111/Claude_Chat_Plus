// Learning evidence: what you got right/wrong, where your code broke, what you asked about.
// Feeds the concept map (Concepts tab) and writes mistakes into the review notebook automatically.
//
// Storage: ccpEvidence  [{ at, concept, kind, detail, conv }]   (newest last, capped)
//          ccpMarks     { [conceptId]: 'new'|'learning'|'learned'|'revise' }   (your own ticks)
//          ccpPendingQuiz { [conv]: { at, assistantTurns, questions: [{ text, options, answer }] } }
//          ccpSeenMsgs  [hash]   lesson messages already counted as "seen"
//          mistakes     the workspace's review notebook (same schema as entries you add by hand)
import { classify, classifyQuestion, classifyError, parseGrading, CONCEPT_BY_ID } from '../prep/concepts.js';
import { store, hash } from './dom.js';

const EVIDENCE = 'ccpEvidence';
const MAX_EVIDENCE = 3000;
const DEDUPE_MS = 10 * 60 * 1000;

let queue = Promise.resolve();
/** Serialise read-modify-write on one storage key (several events can arrive together). */
function update(key, fallback, fn) {
  queue = queue.then(async () => store.set(key, fn(await store.get(key, fallback)))).catch(() => {});
  return queue;
}

const conversation = () => location.pathname.match(/\/chat\/([^/?#]+)/)?.[1] ?? null;

export function recordEvidence(kind, concepts, detail = '') {
  if (!concepts.length) return Promise.resolve();
  const at = Date.now();
  const conv = conversation();
  const short = String(detail).replace(/\s+/g, ' ').trim().slice(0, 200);
  return update(EVIDENCE, [], (list) => {
    for (const concept of concepts) {
      const dup = list.some((e) => e.concept === concept && e.kind === kind && e.detail === short && at - e.at < DEDUPE_MS);
      if (!dup) list.push({ at, concept, kind, detail: short, conv });
    }
    return list.slice(-MAX_EVIDENCE);
  });
}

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
  // A recurring compile error becomes a mistake to review (once it has happened 3 times).
  for (const d of diags.slice(0, 3)) noteRepeatedError(d.message.split('\n')[0]);
}

async function noteRepeatedError(msg) {
  const key = msg.replace(/'[^']*'|"[^"]*"|\b\w+\(\)|\b[A-Z]\w*\b/g, '…').slice(0, 90);
  const list = await store.get(EVIDENCE, []);
  const times = list.filter((e) => e.kind === 'compile' && e.detail.replace(/'[^']*'|"[^"]*"|\b\w+\(\)|\b[A-Z]\w*\b/g, '…').slice(0, 90) === key).length;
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

/** Questions you asked in the doubts chat (or quoted from the lesson). */
export function recordDoubt(text) {
  return recordEvidence('doubt', classify(text, 2), text);
}

/** A finished lesson message from Claude: concepts you have now met. Counted once per message. */
export async function recordSeen(el) {
  const text = (el.innerText ?? '').slice(0, 6000);
  if (text.length < 200) return;
  const id = hash(text.slice(0, 2000));
  const seen = await store.get('ccpSeenMsgs', []);
  if (seen.includes(id)) return;
  await store.set('ccpSeenMsgs', [...seen, id].slice(-800));
  const heads = [...el.querySelectorAll('h1, h2, h3')].map((x) => x.textContent).join('\n');
  recordEvidence('seen', classify(`${heads}\n${heads}\n${text}`, 3), heads.split('\n')[0] || text.slice(0, 80));
}

// ---------- quizzes: answers sent from an answer card, grading read from Claude's reply ----------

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

/**
 * Called when Claude finishes a message. If an answered quiz is waiting in this chat, read the grading,
 * record right/wrong per concept, and put wrong answers in the review notebook.
 * Returns a summary for a toast, or null.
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
  if (!grades.length) return { graded: 0 };
  const lines = text.split('\n');
  let right = 0;
  let wrong = 0;
  for (const g of grades) {
    const q = pending.questions[g.q - 1];
    if (!q) continue;
    const concepts = classifyQuestion(q);
    if (g.verdict === 'right') {
      right += 1;
      recordEvidence('quiz-right', concepts, q.text);
    } else {
      wrong += 1;
      recordEvidence('quiz-wrong', concepts, q.text);
      addMistake({
        type: 'concept',
        title: q.text.slice(0, 120),
        what: `I answered: ${q.answer}${g.verdict === 'partial' ? ' (partly right)' : ''}`,
        principle: explanationFor(lines, g.q),
        question: [q.text, ...q.options.map((o) => `${o.key}) ${o.text}`)].join('\n'),
        concepts,
        evidence: false, // already counted as quiz-wrong
      });
    }
  }
  return { graded: grades.length, right, wrong };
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

export async function addMistake({ type, title, what, principle, question, concepts = [], evidence = true }) {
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
        createdAt: now,
        updatedAt: now,
        card: { box: 0, due: now, reviews: 0, lapses: 0, lastReviewed: null },
      },
    ];
  });
  if (evidence && concepts.length) recordEvidence('mistake', concepts, title);
}
