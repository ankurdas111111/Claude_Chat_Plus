import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detectPattern, summarizePatterns, nextPattern, summarizeInterviews, problemRequestPrompt } from '../../src/prep/patterns.js';

test('detectPattern picks the dominant pattern', () => {
  assert.equal(detectPattern('Find the longest substring without repeating characters using a sliding window'), 'sliding-window');
  assert.equal(detectPattern('Number of Islands: count connected components in a grid with BFS'), 'graphs');
  assert.equal(detectPattern('Coin change: dynamic programming with memoization'), 'dp');
  assert.equal(detectPattern('Kth largest element using a priority queue'), 'heap');
  assert.equal(detectPattern('Design a parking lot'), null);
});

const DAY = 86400000;
const now = Date.UTC(2026, 9, 23);

test('summarizePatterns counts solved and hint-free solves, decays stale patterns', () => {
  const projects = [
    { meta: { pattern: 'dp' }, stats: { hintsUsed: 0 }, caseRuns: [{ at: now - DAY, passed: 3, total: 3 }], updatedAt: now - DAY },
    { meta: { pattern: 'dp' }, stats: { hintsUsed: 2 }, caseRuns: [{ at: now - DAY, passed: 4, total: 4 }], updatedAt: now - DAY },
    { meta: { pattern: 'dp' }, stats: { hintsUsed: 0 }, caseRuns: [{ at: now - DAY, passed: 1, total: 4 }], updatedAt: now - DAY },
    { meta: { pattern: 'graphs' }, stats: {}, caseRuns: [{ at: now - 40 * DAY, passed: 2, total: 2 }], updatedAt: now - 40 * DAY },
    { meta: {}, stats: {} },
  ];
  const s = summarizePatterns(projects, now);
  const dp = s.find((r) => r.id === 'dp');
  assert.deepEqual([dp.problems, dp.solved, dp.independent, dp.daysSince], [3, 2, 1, 1]);
  assert.equal(dp.strength, 50);
  const g = s.find((r) => r.id === 'graphs');
  assert.equal(g.daysSince, 40);
  assert.ok(g.strength < 33, `stale pattern decays (got ${g.strength})`);
});

test('nextPattern prefers untried core patterns, then the weakest', () => {
  const s = summarizePatterns([], now);
  assert.equal(nextPattern(s).id, 'arrays-hashing');
  const core = ['arrays-hashing', 'two-pointers', 'sliding-window', 'binary-search', 'stack', 'trees', 'graphs', 'dp', 'heap', 'intervals', 'backtracking', 'linked-list'];
  const projects = core.map((id) => ({ meta: { pattern: id }, stats: {}, caseRuns: [{ at: now, passed: id === 'stack' ? 0 : 2, total: 2 }], updatedAt: now }));
  assert.equal(nextPattern(summarizePatterns(projects, now)).id, 'stack');
});

test('summarizeInterviews aggregates finished sessions', () => {
  const s = summarizeInterviews([
    { key: 'a', project: { meta: { title: 'Two Sum' }, interviews: [
      { startedAt: 1, endedAt: 10, limitMin: 45, minutesUsed: 30, cases: { passed: 3, total: 4 }, selfScore: 3 },
      { startedAt: 20, endedAt: null, limitMin: 45 },
    ] } },
    { key: 'b', project: { meta: { title: 'LRU' }, interviews: [{ startedAt: 2, endedAt: 12, limitMin: 30, minutesUsed: 50, cases: { passed: 1, total: 1 }, selfScore: 4 }] } },
  ]);
  assert.equal(s.count, 2);
  assert.equal(s.avgMinutes, 40);
  assert.equal(s.passRate, 80);
  assert.equal(s.inTimeRate, 50);
  assert.equal(s.avgSelfScore, 3.5);
  assert.equal(s.list[0].title, 'LRU');
});

test('problemRequestPrompt asks for stdin/stdout format without naming the pattern', () => {
  const p = problemRequestPrompt('sliding-window');
  assert.match(p, /Input:\n<stdin>\nOutput:\n<stdout>/);
  assert.match(p, /Don't name the pattern/);
});
