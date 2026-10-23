import { test } from 'node:test';
import assert from 'node:assert/strict';
import { summarizeInterviews } from '../../src/prep/interviews.js';

test('summarizeInterviews aggregates finished sessions, newest first', () => {
  const s = summarizeInterviews([
    { key: 'a', project: { meta: { title: 'Parking Lot' }, interviews: [
      { startedAt: 1, endedAt: 10, limitMin: 45, minutesUsed: 30, selfScore: 3 },
      { startedAt: 20, endedAt: null, limitMin: 45 },
    ] } },
    { key: 'b', project: { meta: { title: 'URL shortener' }, interviews: [{ startedAt: 2, endedAt: 12, limitMin: 30, minutesUsed: 50, selfScore: 4 }] } },
  ]);
  assert.equal(s.count, 2);
  assert.equal(s.avgMinutes, 40);
  assert.equal(s.inTimeRate, 50);
  assert.equal(s.avgSelfScore, 3.5);
  assert.equal(s.list[0].title, 'URL shortener');
});

test('no sessions: nulls, not zeros', () => {
  const s = summarizeInterviews([{ key: 'a', project: { meta: {} } }]);
  assert.deepEqual([s.count, s.avgMinutes, s.inTimeRate, s.avgSelfScore], [0, null, null, null]);
});
