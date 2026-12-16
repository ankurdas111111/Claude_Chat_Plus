// SQL practice (the workspace's SQL track): the task Claude sends in a ```sql-task block (schema with rows, the
// task, stepped hints, the expected result), the prompts, and the review Claude sends back in a ```sql-review
// block. PostgreSQL, the way the owner practises. Pure (test/unit/sql.test.mjs). State reuses prep/dsa.js.
import { json, shortHash } from './dsa.js';

export const SQL_KEY = 'ccpSql';
export const TASK_FENCE = 'sql-task';
export const SQL_REVIEW_FENCE = 'sql-review';
export const SQL_TOPICS = ['Joins', 'GROUP BY and HAVING', 'Window functions', 'CTEs', 'Subqueries', 'NULL handling', 'Dates and time', 'Set operations', 'Indexes and query plans'];

/** First words of the task request: hide-collect.js hides that exchange like a Collect one. */
export const TASK_ASK = '⇣ SQL practice: send the next task';
export const isTaskRequest = (text) => String(text ?? '').slice(0, 300).includes(TASK_ASK);

const SHAPE = `{"title": "short name", "topic": "one of: ${SQL_TOPICS.join(', ')}", "schema": [{"name": "payments", "columns": ["id INT", "merchant_id INT", "amount BIGINT"], "rows": [[1, 1, 15000]]}], "task": "what the query must return, in one or two sentences", "hints": ["a nudge", "a stronger hint"], "expected": {"columns": ["merchant_name", "total"], "rows": [["Zepto", 124500]]}}`;

/** Ask for the next task. topic: '' keeps going with what this chat is practising. */
export function taskPrompt({ topic = '' } = {}) {
  return `${TASK_ASK} for the SQL we are practising in this chat (PostgreSQL)${topic && SQL_TOPICS.includes(topic) ? `, on ${topic}` : ''}. I write the query by hand and predict the result before you judge it.

Reply with ONLY one fenced code block tagged ${TASK_FENCE} that holds JSON only (no comments, no trailing commas, no other text), in this shape:
${SHAPE}

Rules: reuse this chat's schema and data if there is one (all its tables, every row), else a small realistic one (payments: merchants, payments, refunds) with 4-8 rows per table. One task, harder than the last one I solved here. "expected" is the exact result PostgreSQL returns for a correct query, rows in a deterministic order. Do not show the query.`;
}

/** Hand the query to Claude, who acts as the database and the interviewer. */
export function sqlReviewPrompt({ task, query, prediction = '' }) {
  return `My PostgreSQL query for "${task.title}" (${task.topic || 'SQL'}): ${task.task}

\`\`\`sql
${query.trim()}
\`\`\`
My prediction: ${prediction.trim() || '(none)'}

Act as the PostgreSQL database for this task's data, then as an interviewer:
1. The exact result it returns (or the exact PostgreSQL error), and whether it is correct.
2. Compare it with my prediction.
3. Review it: edge cases (NULLs, duplicates, ties, empty groups), naming, ORDER BY, and what an index or the plan would change.
4. Hints in steps (a nudge, then a stronger one). Show a full solution only if I type "solution".

End with ONE fenced code block tagged ${SQL_REVIEW_FENCE} that holds JSON only:
{"verdict": "correct|wrong|error|partial", "rows": 0, "predictionRight": true, "mistakes": [{"kind": "sql", "title": "short name", "what": "what I did wrong", "fix": "the rule to remember"}], "better": "one line, or empty"}
Use an empty mistakes list when there were none.`;
}

const cell = (v) => (v === null || ['string', 'number', 'boolean'].includes(typeof v) ? v : JSON.stringify(v));
const grid = (g) => {
  if (!g || !Array.isArray(g.columns) || !Array.isArray(g.rows)) return null;
  const columns = g.columns.filter((c) => typeof c === 'string').slice(0, 30).map((c) => c.slice(0, 80));
  const rows = g.rows.filter(Array.isArray).slice(0, 200).map((r) => r.slice(0, columns.length).map(cell));
  return columns.length ? { columns, rows } : null;
};

/** A ```sql-task block -> the task, or null when it has no title, task or table. */
export function parseTask(text) {
  const j = json(text);
  if (!j || typeof j !== 'object') return null;
  const title = typeof j.title === 'string' ? j.title.trim().slice(0, 120) : '';
  const task = typeof j.task === 'string' ? j.task.trim().slice(0, 2000) : '';
  const schema = (Array.isArray(j.schema) ? j.schema : [])
    .map((t) => (t && typeof t.name === 'string' ? { name: t.name.slice(0, 60), ...grid({ columns: t.columns, rows: t.rows ?? [] }) } : null))
    .filter((t) => t && t.columns)
    .slice(0, 12);
  if (!title || !task || !schema.length) return null;
  return {
    id: `q${shortHash(`${title}\n${task}`)}`,
    title,
    topic: SQL_TOPICS.includes(j.topic) ? j.topic : '',
    task,
    schema,
    hints: (Array.isArray(j.hints) ? j.hints : []).filter((x) => typeof x === 'string').slice(0, 3).map((x) => x.slice(0, 400)),
    expected: grid(j.expected),
  };
}

/** A ```sql-review block -> the review, or null. */
export function parseSqlReview(text) {
  const j = json(text);
  if (!j || !['correct', 'wrong', 'error', 'partial'].includes(j.verdict)) return null;
  const mistakes = (Array.isArray(j.mistakes) ? j.mistakes : [])
    .filter((m) => m && typeof m.title === 'string' && m.title.trim())
    .slice(0, 8)
    .map((m) => ({ kind: 'sql', title: m.title.trim().slice(0, 120), what: String(m.what ?? '').slice(0, 600), fix: String(m.fix ?? '').slice(0, 600) }));
  return { verdict: j.verdict, rows: Number.isFinite(j.rows) ? j.rows : null, predictionRight: typeof j.predictionRight === 'boolean' ? j.predictionRight : null, mistakes, better: String(j.better ?? '').slice(0, 400) };
}

export const SQL_VERDICT = { correct: 'Correct', wrong: 'Wrong result', error: 'PostgreSQL error', partial: 'Partly right' };

/** Same rows in the same order (numbers compared as numbers, so 52000 equals "52000.00"). */
export function sameResult(expected, got) {
  if (!expected || !got || expected.rows.length !== got.rows.length) return false;
  const eq = (a, b) => {
    if (a === null || b === null) return a === b;
    const x = String(a);
    const y = String(b);
    return x === y || (x.trim() !== '' && y.trim() !== '' && !Number.isNaN(Number(x)) && Number(x) === Number(y));
  };
  return expected.rows.every((r, i) => r.length === got.rows[i].length && r.every((v, j) => eq(v, got.rows[i][j])));
}
