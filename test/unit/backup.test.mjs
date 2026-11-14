import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isLearningKey, mergeLearning, mergeLearningData, learningCount, BACKUP_VERSION } from '../../src/prep/backup.js';

test('learning keys are in, transient keys holding tab ids are out', () => {
  for (const k of ['ccpEvidence', 'ccpMarks', 'ccpActivity', 'ccpBadges', 'ccpQuizzes', 'ccpResults', 'ccpBookmarks', 'ccpPrompts', 'ccpKit', 'ccpRound', 'ccpRounds']) assert.ok(isLearningKey(k), k);
  for (const k of ['ccpHelperReply:123', 'ccpPendingQuiz', 'ccpSeenMsgs', 'ccpToolsTab', 'ccpJump', 'ccpHelperLinks', 'ccpDoubtLinks', 'prefs', 'draft:a:b']) assert.ok(!isLearningKey(k), k);
  assert.equal(BACKUP_VERSION, 2);
});

test('evidence: concatenate, dedupe by JSON identity, keep the newest 3000', () => {
  const e = (at, concept = 'c') => ({ at, concept, kind: 'k', detail: '', conv: 'x' });
  const cur = [e(1), e(2)];
  const out = mergeLearning('ccpEvidence', cur, [{ conv: 'x', kind: 'k', detail: '', concept: 'c', at: 2 }, e(3)]);
  assert.deepEqual(out.map((x) => x.at), [1, 2, 3], 'same object with another key order is one item');
  const many = Array.from({ length: 3100 }, (_, i) => e(i + 10, `c${i}`));
  const capped = mergeLearning('ccpEvidence', [e(1)], many);
  assert.equal(capped.length, 3000);
  assert.equal(capped[0].at, 110);
  assert.equal(capped.at(-1).at, 3109);
});

test('activity is capped at 5000, oldest first', () => {
  const a = (at) => ({ at, kind: 'run-ok', xp: 5, label: String(at) });
  const out = mergeLearning('ccpActivity', Array.from({ length: 4000 }, (_, i) => a(i)), Array.from({ length: 2000 }, (_, i) => a(5000 + i)));
  assert.equal(out.length, 5000);
  assert.equal(out.at(-1).at, 6999);
});

test('quiz history is capped at 500 like the writer in learn.js; caps and list shapes come from one table', async () => {
  const q = (at) => ({ at, key: `k${at}`, right: 1, total: 2 });
  const out = mergeLearning('ccpQuizzes', Array.from({ length: 400 }, (_, i) => q(i)), Array.from({ length: 300 }, (_, i) => q(1000 + i)));
  assert.equal(out.length, 500);
  assert.equal(out.at(-1).at, 1299);
  const { BACKUP_KEYS, LEARNING_KEY_PATTERN } = await import('../../src/prep/backup.js');
  assert.equal(BACKUP_KEYS.ccpQuizzes.cap, 500);
  for (const k of Object.keys(BACKUP_KEYS)) assert.ok(LEARNING_KEY_PATTERN.test(k) && isLearningKey(k), k);
  assert.ok(!LEARNING_KEY_PATTERN.test('ccpRoundsX') && !LEARNING_KEY_PATTERN.test('xccpKit'), 'anchored');
});

test('bookmarks and prompts dedupe by id, the backup wins', () => {
  const b = mergeLearning('ccpBookmarks', [{ id: 'a', at: 5, note: 'old' }, { id: 'b', at: 9 }], [{ id: 'a', at: 5, note: 'new' }, { id: 'c', at: 7 }]);
  assert.deepEqual(b.map((x) => x.id), ['b', 'c', 'a']); // newest first
  assert.equal(b.find((x) => x.id === 'a').note, 'new');
  const p = mergeLearning('ccpPrompts', [{ id: 'hint', title: 'mine' }], [{ id: 'hint', title: 'theirs' }, { id: 'z', title: 'z' }]);
  assert.deepEqual(p.map((x) => x.title), ['theirs', 'z']);
});

test('badges union, marks overlay, results newest wins', () => {
  assert.deepEqual(mergeLearning('ccpBadges', ['a', 'b'], ['b', 'c']), ['a', 'b', 'c']);
  assert.deepEqual(mergeLearning('ccpMarks', { x: 'new', y: 'learned' }, { x: 'learning' }), { x: 'learning', y: 'learned' });
  const r = mergeLearning('ccpResults', { k: { at: 10, v: 'now' } }, { k: { at: 5, v: 'older' }, j: { at: 7 } });
  assert.equal(r.k.v, 'now');
  assert.ok(r.j);
});

test('kit merges per section, newer entry wins; round keeps the later start', () => {
  const kit = mergeLearning('ccpKit', { lld: { a: { status: 'done', at: 9 } }, hld: {} }, { lld: { a: { status: 'attempted', at: 3 }, b: { status: 'done', at: 4 } }, hld: { c: { status: 'done', at: 1 } } });
  assert.equal(kit.lld.a.status, 'done');
  assert.equal(kit.lld.b.status, 'done');
  assert.equal(kit.hld.c.status, 'done');
  assert.equal(mergeLearning('ccpRound', { id: 1, startedAt: 9 }, { id: 2, startedAt: 3 }).id, 1);
});

test('rounds: { kind: { problem: [scorecard] } } merges per problem, dedupes by msg, keeps the newest 20', () => {
  const card = (at, msg) => ({ at, msg, scores: {} });
  const r = mergeLearning('ccpRounds', { hld: { p1: [card(1, 'a')] } }, { hld: { p1: [card(1, 'a'), card(2, 'b')], p2: [card(3, 'c')] }, lld: { q: [card(4, 'd')] } });
  assert.deepEqual(r.hld.p1.map((x) => x.msg), ['a', 'b']);
  assert.equal(r.hld.p2.length, 1);
  assert.equal(r.lld.q.length, 1);
  const many = mergeLearning('ccpRounds', { hld: { p: [card(0, 'z')] } }, { hld: { p: Array.from({ length: 30 }, (_, i) => card(i + 1, `m${i}`)) } });
  assert.equal(many.hld.p.length, 20);
  assert.equal(many.hld.p.at(-1).msg, 'm29');
});

test('absent current value takes the backup; wrong shapes fall back to the backup; mergeLearningData and counts', () => {
  assert.deepEqual(mergeLearning('ccpBadges', undefined, ['a']), ['a']);
  assert.deepEqual(mergeLearning('ccpEvidence', 'junk', [{ at: 1 }]), [{ at: 1 }]);
  const out = mergeLearningData({ ccpBadges: ['x'] }, { ccpBadges: ['y'], prefs: { a: 1 } });
  assert.deepEqual(out, { ccpBadges: ['x', 'y'], prefs: { a: 1 } });
  assert.equal(learningCount({ ccpBadges: [], prefs: {}, ccpMarks: {} }), 2);
});

import { validLearningValue } from '../../src/prep/backup.js';
test('validLearningValue checks the shape per key', () => {
  assert.ok(validLearningValue('ccpEvidence', []));
  assert.ok(!validLearningValue('ccpEvidence', {}));
  assert.ok(validLearningValue('ccpMarks', {}));
  assert.ok(!validLearningValue('ccpMarks', []));
  assert.ok(!validLearningValue('ccpKit', 'x'));
  assert.ok(validLearningValue('ccpRounds', {}));
  assert.ok(!validLearningValue('ccpRounds', []));
});
