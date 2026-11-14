// Correcting a quiz grade must keep the question's original date: decay, XP day and streak stay put (D1).
import { test } from 'node:test';
import assert from 'node:assert/strict';

// learn.js talks to chrome.storage.local and reads the URL for the conversation id: stub both before importing.
const db = {};
globalThis.chrome = {
  storage: {
    local: {
      async get(key) {
        return key in db ? { [key]: structuredClone(db[key]) } : {};
      },
      async set(obj) {
        for (const [k, v] of Object.entries(obj)) db[k] = structuredClone(v);
      },
    },
  },
};
globalThis.location = { pathname: '/chat/conv-1' };
const { flipVerdict } = await import('../../src/tools/learn.js');

const DAY = 86400000;
const origin = Date.now() - 12 * DAY;
const reset = (verdict, { withMistake = verdict !== 'right' } = {}) => {
  for (const k of Object.keys(db)) delete db[k];
  const qid = 'k1:1';
  const item = { n: 1, text: 'Which Map allows one null key?', options: [{ key: 'A', text: 'HashMap' }], answer: 'A) HashMap', verdict, concepts: ['map'], explanation: 'HashMap allows one null key.', qid };
  db.ccpResults = { k1: { key: 'k1', at: origin + 1000, items: [item], xp: 0, right: 0, total: 1, deltas: [] } };
  db.ccpEvidence = [{ at: origin, concept: 'map', kind: verdict === 'right' ? 'quiz-right' : 'quiz-wrong', detail: item.text, conv: 'conv-1', qid }, { at: origin, concept: 'list', kind: 'quiz-right', detail: 'other', conv: 'conv-1', qid: 'k1:2' }];
  db.ccpActivity = [{ at: origin, kind: verdict === 'right' ? 'answer-right' : 'answer-wrong', xp: verdict === 'right' ? 10 : 3, label: item.text, qid }];
  db.ccpQuizzes = [{ at: origin, key: 'k1', right: 0, total: 1 }];
  db.mistakes = withMistake
    ? [{ id: 'm-orig', type: 'concept', title: item.text, what: 'I answered: A) HashMap', qid, createdAt: origin, updatedAt: origin, card: { box: 3, due: origin + 7 * DAY, reviews: 3, lapses: 1, lastReviewed: origin + DAY } }]
    : [];
  return qid;
};

test('the corrected grade is dated by the oldest row of the question, else by the stored result', async () => {
  const at = (qid) => [db.ccpEvidence.find((e) => e.qid === qid).at, db.ccpActivity.find((a) => a.qid === qid).at];
  // Oldest across evidence and XP rows of this question; other questions' rows do not count.
  let qid = reset('wrong');
  db.ccpEvidence = [{ ...db.ccpEvidence[0], at: origin + 50 }, { ...db.ccpEvidence[0], at: origin + 20 }, { ...db.ccpEvidence[1], at: origin + 5 }];
  db.ccpActivity = [{ ...db.ccpActivity[0], at: origin + 30 }];
  await flipVerdict('k1', 1, 'right');
  assert.deepEqual(at(qid), [origin + 20, origin + 20]);
  // Only an XP row left.
  qid = reset('wrong');
  db.ccpEvidence = db.ccpEvidence.filter((e) => e.qid !== qid);
  db.ccpActivity = [{ ...db.ccpActivity[0], at: origin + 30 }];
  await flipVerdict('k1', 1, 'right');
  assert.deepEqual(at(qid), [origin + 30, origin + 30]);
  // No rows at all: the result's own time.
  qid = reset('wrong');
  db.ccpEvidence = db.ccpEvidence.filter((e) => e.qid !== qid);
  db.ccpActivity = [];
  await flipVerdict('k1', 1, 'right');
  assert.deepEqual(at(qid), [origin + 1000, origin + 1000]);
});

test('wrong -> right keeps the original date on evidence and XP, and removes the mistake', async () => {
  const qid = reset('wrong');
  await flipVerdict('k1', 1, 'right');
  const ev = db.ccpEvidence.find((e) => e.qid === qid);
  assert.equal(ev.kind, 'quiz-right');
  assert.equal(ev.at, origin, 'evidence keeps its original time (30-day decay is not reset)');
  const act = db.ccpActivity.find((a) => a.qid === qid);
  assert.equal(act.kind, 'answer-right');
  assert.equal(act.at, origin, 'XP stays on its original day (streak is not moved to today)');
  assert.equal(act.xp, 10);
  assert.equal(db.mistakes.filter((m) => m.qid === qid).length, 0, 'a right answer needs no notebook entry');
  assert.equal(db.ccpEvidence.find((e) => e.qid === 'k1:2').at, origin, 'other questions are untouched');
  assert.equal(db.ccpResults.k1.right, 1);
});

test('wrong -> partial updates the existing mistake in place and keeps its review schedule', async () => {
  const qid = reset('wrong');
  await flipVerdict('k1', 1, 'partial');
  const ms = db.mistakes.filter((m) => m.qid === qid);
  assert.equal(ms.length, 1);
  assert.equal(ms[0].id, 'm-orig', 'same entry, not deleted and recreated');
  assert.match(ms[0].what, /partly right/);
  assert.deepEqual(ms[0].card, { box: 3, due: origin + 7 * DAY, reviews: 3, lapses: 1, lastReviewed: origin + DAY });
  assert.equal(ms[0].createdAt, origin);
  assert.equal(db.ccpEvidence.find((e) => e.qid === qid).at, origin);
  assert.equal(db.ccpEvidence.filter((e) => e.kind === 'mistake').length, 0, 'no double-counted mistake evidence');
  assert.equal(db.ccpActivity.find((a) => a.qid === qid).at, origin);
});

test('right -> wrong creates the mistake today but dates the evidence and XP from the original answer', async () => {
  const qid = reset('right');
  await flipVerdict('k1', 1, 'wrong');
  const m = db.mistakes.find((x) => x.qid === qid);
  assert.ok(m && m.createdAt > origin + 10 * DAY, 'a new review obligation starts now');
  assert.equal(db.ccpEvidence.find((e) => e.qid === qid).at, origin);
  assert.equal(db.ccpActivity.find((a) => a.qid === qid).at, origin);
  assert.equal(db.ccpActivity.find((a) => a.qid === qid).xp, 3);
});

test('partial -> wrong when the notebook entry was deleted creates it again', async () => {
  const qid = reset('partial', { withMistake: false });
  await flipVerdict('k1', 1, 'wrong');
  assert.equal(db.mistakes.filter((m) => m.qid === qid).length, 1);
});

test('flipping to the same verdict changes nothing', async () => {
  reset('wrong');
  const before = JSON.stringify(db);
  await flipVerdict('k1', 1, 'wrong');
  assert.equal(JSON.stringify(db), before);
});
