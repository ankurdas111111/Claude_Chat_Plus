import { test } from 'node:test';
import assert from 'node:assert/strict';
import { xpFor, levelFor, streakFor, earnedBadges, progressSummary, dayKey } from '../../src/prep/progress.js';

const now = new Date(2026, 9, 24, 15, 0).getTime();
const DAY = 86400000;
const act = (kind, xp, daysAgo = 0) => ({ kind, xp, at: now - daysAgo * DAY });

test('xpFor applies daily caps only to repeatable actions', () => {
  assert.equal(xpFor('answer-right', []), 10);
  const runs = Array.from({ length: 6 }, () => act('run-ok', 5));
  assert.equal(xpFor('run-ok', runs, now), 0, 'run-ok capped at 30/day');
  assert.equal(xpFor('run-ok', runs.slice(0, 5), now), 5);
  assert.equal(xpFor('run-ok', [act('run-ok', 30, 1)], now), 5, 'yesterday does not count');
});

test('levelFor: 100, 300, 600 … thresholds', () => {
  assert.deepEqual([levelFor(0).level, levelFor(99).level, levelFor(100).level, levelFor(299).level, levelFor(300).level], [1, 1, 2, 2, 3]);
  assert.equal(levelFor(0).name, 'Novice');
  assert.deepEqual([levelFor(150).into, levelFor(150).span], [50, 200]);
});

test('streak counts consecutive days, today not required yet', () => {
  assert.deepEqual(streakFor([act('answer-right', 10, 1), act('answer-right', 10, 2)], now), { days: 2, activeToday: false });
  assert.deepEqual(streakFor([act('answer-right', 10, 0), act('answer-right', 10, 1), act('doubt', 2, 3)], now), { days: 2, activeToday: true });
  assert.equal(streakFor([act('answer-right', 10, 2)], now).days, 0);
  assert.equal(streakFor([act('answer-right', 0, 0)], now).days, 0, 'zero-XP activity does not count');
});

test('badges come from real milestones', () => {
  const activity = [0, 1, 2].map((d) => act('answer-right', 10, d));
  const b = earnedBadges({ activity, quizzes: [{ right: 4, total: 4 }], learned: 5, comebacks: 0 }, now);
  assert.deepEqual(b.sort(), ['first-answer', 'learned-5', 'perfect-quiz', 'streak-3']);
  assert.ok(!earnedBadges({ activity, quizzes: [{ right: 3, total: 3 }] }, now).includes('perfect-quiz'), 'short quizzes do not count');
});

test('progressSummary: today vs goal, accuracy, level', () => {
  const s = progressSummary([act('answer-right', 10), act('answer-wrong', 3), act('answer-right', 10, 1)], now);
  assert.equal(s.xp, 23);
  assert.equal(s.today, 13);
  assert.equal(s.accuracyToday, 50);
  assert.equal(s.goalMet, false);
  assert.equal(dayKey(now), '2026-10-24');
});
