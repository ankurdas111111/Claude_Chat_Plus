// C++ DSA practice: the problem Claude sends in a ```dsa-problem block, sample tests and their verdicts, the
// review Claude sends back in a ```dsa-review block, and the stored state. Pure (test/unit/dsa.test.mjs).
import { TRACKS } from './plan-curriculum.js';

export const DSA_KEY = 'ccpDsa';
export const PROBLEM_FENCE = 'dsa-problem';
export const REVIEW_FENCE = 'dsa-review';

/** The Plan's DSA topics (id, name): a problem's topic links it to the learning path. */
export const DSA_TOPICS = (TRACKS.find((t) => t.id === 'java-dsa')?.topics ?? []).map((t) => ({ id: t.id, name: t.title }));
const TOPIC_IDS = new Set(DSA_TOPICS.map((t) => t.id));
export const topicName = (id) => DSA_TOPICS.find((t) => t.id === id)?.name ?? '';
export const DIFFICULTIES = ['Easy', 'Medium', 'Hard'];
/** Kinds of mistake a review names; the same ids as the Plan's mistake categories. */
export const MISTAKE_KINDS = { dsa: 'DSA reasoning', syntax: 'C++ syntax', language: 'C++ semantics', api: 'STL choice' };

const MAX = { title: 120, statement: 6000, example: 4000, examples: 8, constraints: 12, starter: 12000, code: 20000 };
const str = (v, max) => (typeof v === 'string' ? v.replace(/\r\n/g, '\n').slice(0, max) : '');

export const STARTER = `#include <bits/stdc++.h>
using namespace std;

int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    // Read the input exactly as in the examples, solve, print the answer.
    return 0;
}
`;

// ---------- prompts ----------

const PROBLEM_SHAPE = `{"title": "short name", "difficulty": "Easy|Medium|Hard", "topic": "one of: ${DSA_TOPICS.map((t) => t.id).join(', ')}", "statement": "the problem in Markdown, without the examples", "constraints": ["1 <= n <= 10^5", "..."], "examples": [{"input": "exact stdin", "output": "exact expected stdout", "explanation": "why"}], "starter": "complete C++17 program"}`;

/** First words of the test-case request: hide-collect.js hides that exchange like a Collect one. */
export const TESTS_ASK = '⇣ C++ practice: send the test cases';
export const isTestsRequest = (text) => String(text ?? '').slice(0, 300).includes(TESTS_ASK);

/**
 * Ask Claude for something to practise. fromChat: the sample tests and a starter for the problem already in this
 * chat (a hidden exchange: the reply is only the block). Else a new problem on `topic` (an id from DSA_TOPICS, or ''
 * for any) at `difficulty`, written out to read in the chat, ending with the block.
 */
export function problemPrompt({ fromChat = false, topic = '', difficulty = 'Medium' } = {}) {
  const rules = `Rules for the block:
- 3 examples, one of them an edge case. "input" is the exact text my program reads from stdin and "output" the exact text it must print.
- "starter": #include <bits/stdc++.h>, a class Solution with the one method to fill in (body: a "// your code here" comment and a placeholder return), and a main() that reads stdin in exactly the examples' input format, calls the method and prints the result in exactly the output format.
Do not solve it and do not hint at the approach.`;
  if (fromChat)
    return `${TESTS_ASK} for the DSA problem we are working on in this chat. I will solve it in C++ in my own editor and run the tests locally.

Reply with ONLY one fenced code block tagged ${PROBLEM_FENCE} that holds JSON only (no comments, no trailing commas, no other text), in this shape:
${PROBLEM_SHAPE}
("statement" may be one line: the problem is already in the chat.)

${rules}`;
  const what = `Give me one new ${DIFFICULTIES.includes(difficulty) ? difficulty : 'Medium'} DSA problem${topic && TOPIC_IDS.has(topic) ? ` on ${topicName(topic)}` : ''}, interview style, that I have not solved in this chat.`;
  return `${what} I will solve it in C++ in my own editor and run the examples locally.

Write the problem for me to read, then end your reply with ONE fenced code block tagged ${PROBLEM_FENCE} that holds JSON only (no comments, no trailing commas), in this shape:
${PROBLEM_SHAPE}

${rules}`;
}

/**
 * Hand Claude the solution for a review that teaches. results: runSummary() of the last run; minutes: time spent.
 */
export function reviewPrompt({ problem, code, summary, minutes = 0 }) {
  const ran = summary ? `It ${summary.label.toLowerCase()} in my editor.` : 'I have not run it.';
  return `Here is my C++ solution to "${problem.title}" (${problem.difficulty}${problem.topic ? `, ${topicName(problem.topic)}` : ''}). ${ran}${minutes ? ` I spent about ${minutes} min on it.` : ''}

\`\`\`cpp
${code.trim()}
\`\`\`

Review it as a patient DSA teacher, slowly, so it stays with me:
1. Is it correct? Name a specific input it fails on (edge cases, overflow, empty input) and why. Do not give me fixed code yet.
2. Time and space complexity of my code, and of the best known approach.
3. If there is a better approach, teach it step by step: the key observation first, then ask me one question and wait for my answer before showing the full code.
4. One thing I did well, and the C++ habits to fix (STL choice, integer overflow, references and copies, undefined behaviour).

End with ONE fenced code block tagged ${REVIEW_FENCE} that holds JSON only, in this shape:
{"verdict": "accepted|wrong|tle|partial", "time": "O(...)", "space": "O(...)", "bestTime": "O(...)", "bestSpace": "O(...)", "pattern": "the key pattern", "mistakes": [{"kind": "dsa|syntax|language|api", "title": "short name", "what": "what I did wrong", "fix": "the rule to remember"}], "better": "one line: the better idea, or empty"}
Use an empty mistakes list when there were none.`;
}

// ---------- parsing Claude's blocks ----------

/** A fenced JSON block's text -> the object, or null (one trailing comma is forgiven). */
export function json(text) {
  const s = String(text ?? '').trim().replace(/^```[\w-]*\n?/, '').replace(/```\s*$/, '');
  try {
    return JSON.parse(s);
  } catch {
    // A trailing comma is the usual slip: drop it before } or ] and try once more.
    try {
      return JSON.parse(s.replace(/,\s*([}\]])/g, '$1'));
    } catch {
      return null;
    }
  }
}

/** FNV-1a, base 36: a stable id from the problem's text. */
export function shortHash(s) {
  let x = 2166136261;
  for (let i = 0; i < s.length; i += 1) x = Math.imul(x ^ s.charCodeAt(i), 16777619);
  return (x >>> 0).toString(36);
}

/** A ```dsa-problem block -> a problem, or null when it is not usable (no title, statement or example). */
export function parseProblem(text) {
  const j = json(text);
  if (!j || typeof j !== 'object') return null;
  const title = str(j.title, MAX.title).trim();
  const statement = str(j.statement, MAX.statement).trim();
  const examples = (Array.isArray(j.examples) ? j.examples : [])
    .filter((e) => e && typeof e.input === 'string' && typeof e.output === 'string')
    .slice(0, MAX.examples)
    .map((e) => ({ input: str(e.input, MAX.example), output: str(e.output, MAX.example), explanation: str(e.explanation, 600).trim() }));
  if (!title || !examples.length) return null;
  const diff = DIFFICULTIES.find((d) => d.toLowerCase() === String(j.difficulty ?? '').toLowerCase()) ?? 'Medium';
  const topic = TOPIC_IDS.has(j.topic) ? j.topic : '';
  const constraints = (Array.isArray(j.constraints) ? j.constraints : []).filter((c) => typeof c === 'string').slice(0, MAX.constraints).map((c) => c.slice(0, 200));
  const starter = str(j.starter, MAX.starter).trim();
  return {
    id: `p${shortHash(`${title}\n${examples.map((e) => e.input).join('\n')}`)}`,
    title,
    difficulty: diff,
    topic,
    statement,
    constraints,
    examples,
    starter: starter && /\bmain\s*\(/.test(starter) ? `${starter}\n` : STARTER,
  };
}

/** A ```dsa-review block -> the review, or null. */
export function parseReview(text) {
  const j = json(text);
  if (!j || typeof j !== 'object') return null;
  const verdict = ['accepted', 'wrong', 'tle', 'partial'].includes(j.verdict) ? j.verdict : null;
  if (!verdict) return null;
  const s = (v) => str(v, 80).trim();
  const mistakes = (Array.isArray(j.mistakes) ? j.mistakes : [])
    .filter((m) => m && typeof m.title === 'string' && m.title.trim())
    .slice(0, 8)
    .map((m) => ({ kind: MISTAKE_KINDS[m.kind] ? m.kind : 'dsa', title: str(m.title, 120).trim(), what: str(m.what, 600).trim(), fix: str(m.fix, 600).trim() }));
  return { verdict, time: s(j.time), space: s(j.space), bestTime: s(j.bestTime), bestSpace: s(j.bestSpace), pattern: s(j.pattern), mistakes, better: str(j.better, 400).trim() };
}

export const VERDICT_LABEL = { accepted: 'Accepted', wrong: 'Wrong answer', tle: 'Too slow', partial: 'Partly right' };

// ---------- running the tests ----------

/** Output as compared: \r\n -> \n, no trailing spaces on a line, no trailing blank lines. */
export const normalizeOutput = (s) => String(s ?? '').replace(/\r\n/g, '\n').split('\n').map((l) => l.replace(/\s+$/, '')).join('\n').replace(/\n+$/, '');

/** Same answer: identical after normalizing, or the same tokens (spacing differs only). */
export function sameOutput(expected, got) {
  const a = normalizeOutput(expected);
  const b = normalizeOutput(got);
  if (a === b) return true;
  const t = (x) => x.split(/\s+/).filter(Boolean);
  const ta = t(a);
  const tb = t(b);
  return ta.length > 0 && ta.length === tb.length && ta.every((x, i) => x === tb[i]);
}

/** The first line a crash wrote that says why (AddressSanitizer / UBSan / terminate), else the first line. */
export function crashLine(stderr) {
  const lines = String(stderr ?? '').split('\n').map((l) => l.trim()).filter(Boolean);
  return lines.find((l) => /ERROR: AddressSanitizer|runtime error:|terminate called|Assertion|Segmentation|what\(\)/.test(l)) ?? lines[0] ?? '';
}

/**
 * One case's verdict from the runner's result. expected: the output to match, or null for a case that only runs.
 * -> { status: 'passed' | 'wrong' | 'error' | 'timeout' | 'skipped' | 'ran', ... }
 */
export function caseVerdict(r, expected) {
  if (!r || r.skipped) return { status: 'skipped', note: r?.stderr ?? 'Not run.' };
  const base = { stdout: r.stdout ?? '', stderr: r.stderr ?? '', ms: r.durationMs ?? null };
  if (r.timedOut) return { ...base, status: 'timeout' };
  if (r.exitCode !== 0) return { ...base, status: 'error', exitCode: r.exitCode, signal: r.signal ?? null, why: crashLine(r.stderr) };
  if (expected == null || expected === '') return { ...base, status: 'ran' };
  return { ...base, status: sameOutput(expected, r.stdout) ? 'passed' : 'wrong' };
}

/** verdicts (caseVerdict results, examples first) -> { passed, total, ok, label }. */
export function runSummary(verdicts) {
  const judged = verdicts.filter((v) => v.status !== 'ran');
  const passed = judged.filter((v) => v.status === 'passed').length;
  const firstBad = verdicts.findIndex((v) => !['passed', 'ran'].includes(v.status));
  const ok = judged.length > 0 && passed === judged.length;
  const what = { wrong: 'Wrong answer', error: 'Runtime error', timeout: 'Time limit exceeded', skipped: 'Not run' };
  const label = ok ? `Passed all ${judged.length} test${judged.length === 1 ? '' : 's'}` : firstBad >= 0 ? `${what[verdicts[firstBad].status]} on test ${firstBad + 1} (${passed}/${judged.length} passed)` : 'Ran';
  return { passed, total: judged.length, ok, label };
}

// ---------- stored state ----------

/**
 * ccpDsa: { problems: { [id]: problem + { at, conv } }, order: [id] (newest first), current: id | null,
 *   work: { [id]: { code, custom: [{ input, output }], startedAt, runs, submissions: [{ at, conv, ...review }] } },
 *   pending: { kind: 'problem' | 'review', id?, conv, at, assistants } | null }
 */
export const emptyDsa = () => ({ problems: {}, order: [], current: null, work: {}, pending: null });

export function normalizeDsa(v) {
  const d = v && typeof v === 'object' ? v : {};
  const problems = d.problems && typeof d.problems === 'object' ? d.problems : {};
  return {
    problems,
    order: (Array.isArray(d.order) ? d.order : []).filter((id) => problems[id]),
    current: problems[d.current] ? d.current : null,
    work: d.work && typeof d.work === 'object' ? d.work : {},
    pending: d.pending && typeof d.pending === 'object' ? d.pending : null,
    ...(Number.isFinite(d.width) ? { width: d.width } : {}),
  };
}

/** Add (or refresh) a problem and make it current. Your code for it is kept. */
export function addProblem(state, problem, { conv = null, now = Date.now() } = {}) {
  const s = normalizeDsa(state);
  const old = s.problems[problem.id];
  return {
    ...s,
    problems: { ...s.problems, [problem.id]: { ...problem, at: old?.at ?? now, conv: old?.conv ?? conv } },
    order: [problem.id, ...s.order.filter((id) => id !== problem.id)].slice(0, 200),
    current: problem.id,
  };
}

export const workOf = (state, id) => ({ code: '', custom: [], startedAt: null, runs: 0, submissions: [], ...(state.work?.[id] ?? {}) });

export function setWork(state, id, fields) {
  return { ...state, work: { ...state.work, [id]: { ...workOf(state, id), ...fields } } };
}

/** Attach Claude's review to the problem it answers. */
export function addSubmission(state, id, review, { conv = null, now = Date.now() } = {}) {
  const w = workOf(state, id);
  return setWork(state, id, { submissions: [{ at: now, conv, ...review }, ...w.submissions].slice(0, 20) });
}

/** Minutes since you opened the problem (whole minutes, at least 1 once started). */
export const minutesOn = (work, now = Date.now()) => (work.startedAt ? Math.max(1, Math.round((now - work.startedAt) / 60000)) : 0);

/**
 * The Plan session a reviewed submission is (when you choose to record it): solved on your own with no help
 * shown -> reconstruct; each mistake keeps its category. Hints are what you tell the Plan, not guessed here.
 */
export function planOutcome(review) {
  return {
    mode: 'practice',
    reconstruct: review.verdict === 'accepted',
    explain: true,
    hints: 0,
    mistakes: review.mistakes.map((m) => ({ cat: m.kind, note: m.title })),
  };
}

/** Backup restore: both sides' problems; per problem the work with the newer activity; reviews unioned. */
export function mergeDsa(current, incoming) {
  const a = normalizeDsa(current);
  const b = normalizeDsa(incoming);
  const touched = (w) => Math.max(w?.updatedAt ?? 0, w?.startedAt ?? 0, ...(w?.submissions ?? []).map((x) => x.at ?? 0));
  const work = { ...a.work };
  for (const [id, w] of Object.entries(b.work)) {
    const mine = a.work[id];
    const keep = !mine || touched(w) >= touched(mine) ? w : mine;
    const subs = [...(mine?.submissions ?? []), ...(w?.submissions ?? [])].filter((s, i, all) => all.findIndex((x) => x.at === s.at) === i).sort((x, y) => y.at - x.at).slice(0, 20);
    work[id] = { ...keep, submissions: subs };
  }
  return { problems: { ...b.problems, ...a.problems }, order: [...new Set([...a.order, ...b.order])], current: a.current ?? b.current, work, pending: a.pending };
}
