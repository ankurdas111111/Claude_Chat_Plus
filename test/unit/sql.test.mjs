import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../../src/prep/sql.js';

const TASK = JSON.stringify({
  title: 'Big merchants',
  topic: 'GROUP BY and HAVING',
  schema: [{ name: 'payments', columns: ['id INT', 'merchant_id INT', 'amount BIGINT'], rows: [[1, 1, 15000], [2, 2, 50000]] }],
  task: 'Merchants with more than 40000 captured.',
  hints: ['Which filter needs an aggregate?', 'HAVING SUM(p.amount) > 40000'],
  expected: { columns: ['merchant_id', 'total'], rows: [[2, 50000]] },
});

test('a sql-task block becomes a task with schema, hints and the expected grid', () => {
  const t = S.parseTask(TASK);
  assert.equal(t.title, 'Big merchants');
  assert.equal(t.schema[0].rows.length, 2);
  assert.deepEqual(t.expected.rows, [[2, 50000]]);
  assert.equal(t.hints.length, 2);
  assert.equal(t.id, S.parseTask(TASK).id);
  assert.equal(S.parseTask(JSON.stringify({ title: 'x', task: 'y', schema: [] })), null);
});

test('a sql-review block: verdict required; mistakes are kind sql', () => {
  const r = S.parseSqlReview(JSON.stringify({ verdict: 'error', rows: null, predictionRight: false, mistakes: [{ title: 'Alias in HAVING', what: 'used total_captured', fix: 'repeat the aggregate' }] }));
  assert.equal(r.verdict, 'error');
  assert.equal(r.mistakes[0].kind, 'sql');
  assert.equal(S.parseSqlReview('{"verdict":"great"}'), null);
});

test('the task request is recognised and hidden; the review prompt carries query and prediction', () => {
  assert.ok(S.isTaskRequest(S.taskPrompt({ topic: 'CTEs' })));
  assert.match(S.taskPrompt({ topic: 'CTEs' }), /on CTEs/);
  const p = S.sqlReviewPrompt({ task: S.parseTask(TASK), query: 'select 1', prediction: '1 row' });
  assert.match(p, /```sql\nselect 1\n```/);
  assert.match(p, /My prediction: 1 row/);
  assert.match(p, /sql-review/);
});

test('a run matches the expected result by rows and order; numbers compare as numbers', () => {
  const exp = { columns: ['m', 'net'], rows: [['Blinkit', 52000], ['Nykaa', 0], ['Swiggy', null]] };
  assert.ok(S.sameResult(exp, { columns: ['merchant', 'net'], rows: [['Blinkit', '52000.00'], ['Nykaa', '0'], ['Swiggy', null]] }));
  assert.ok(!S.sameResult(exp, { rows: [['Nykaa', 0], ['Blinkit', 52000], ['Swiggy', null]] }), 'order matters');
  assert.ok(!S.sameResult(exp, { rows: [['Blinkit', 52000], ['Nykaa', 0]] }));
  assert.ok(!S.sameResult(exp, { rows: [['Blinkit', 52000], ['Nykaa', 0], ['Swiggy', 0]] }), 'NULL is not 0');
});
