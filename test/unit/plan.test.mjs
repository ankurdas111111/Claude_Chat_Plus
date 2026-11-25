import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TRACKS, ALL_TOPICS, TOPIC_BY_ID, PROFILE, emptyPlan, normalizePlan, stateOf, gradeTopic, setNote, dueTopics, nextTopic, trackPct, planPrompt, planMarkdown, mergePlan, EVIDENCE_FOR_GRADE, MAX_SESSIONS } from '../../src/prep/plan.js';
import { CONCEPT_BY_ID } from '../../src/prep/concepts.js';
import { isLearningKey, mergeLearning } from '../../src/prep/backup.js';

const DAY = 86400000;
const T0 = Date.UTC(2026, 10, 26);

test('60 topics in 4 tracks; ids unique; every prerequisite and every concept id exists', () => {
  assert.deepEqual(TRACKS.map((t) => [t.id, t.topics.length]), [['java-lld', 19], ['java-dsa', 15], ['lld', 12], ['spring', 14]]);
  assert.equal(new Set(ALL_TOPICS.map((t) => t.id)).size, 60);
  for (const t of ALL_TOPICS) {
    for (const p of t.prereqs) assert.ok(TOPIC_BY_ID[p], `${t.id} needs unknown ${p}`);
    for (const c of t.concepts) assert.ok(CONCEPT_BY_ID[c], `${t.id} maps to unknown concept ${c}`);
  }
  // the Java tracks feed the concept map; most Java-for-LLD topics map somewhere
  assert.ok(TRACKS[0].topics.filter((t) => t.concepts.length).length >= 18);
});

test('grading schedules reviews like the companion did: forgot 1 day, good climbs 1-2-4-8, easy jumps', () => {
  let p = emptyPlan(T0);
  p = gradeTopic(p, 'classes', 'good', T0);
  assert.deepEqual([stateOf(p, 'classes').stage, stateOf(p, 'classes').interval, stateOf(p, 'classes').dueAt], [1, 1, T0 + DAY]);
  p = gradeTopic(p, 'classes', 'good', T0 + DAY);
  p = gradeTopic(p, 'classes', 'good', T0 + 3 * DAY);
  assert.deepEqual([stateOf(p, 'classes').stage, stateOf(p, 'classes').interval], [3, 4]);
  p = gradeTopic(p, 'classes', 'forgot', T0 + 7 * DAY);
  assert.deepEqual([stateOf(p, 'classes').stage, stateOf(p, 'classes').interval, stateOf(p, 'classes').forgot], [2, 1, 1]);
  const e = gradeTopic(emptyPlan(T0), 'generics', 'easy', T0);
  assert.deepEqual([stateOf(e, 'generics').stage, stateOf(e, 'generics').interval], [2, 5]);
  const h = gradeTopic(emptyPlan(T0), 'generics', 'hard', T0);
  assert.deepEqual([stateOf(h, 'generics').stage, stateOf(h, 'generics').interval, stateOf(h, 'generics').hard], [1, 1, 1]);
  assert.equal(p.sessions.length, 4);
  assert.deepEqual(p.sessions[0], { topic: 'classes', grade: 'forgot', at: T0 + 7 * DAY }, 'newest first');
});

test('grading never mutates the stored plan and ignores unknown topics or grades', () => {
  const p = emptyPlan(T0);
  const before = JSON.stringify(p);
  gradeTopic(p, 'classes', 'good', T0);
  assert.equal(JSON.stringify(p), before);
  assert.equal(gradeTopic(p, 'nope', 'good', T0), p);
  assert.equal(gradeTopic(p, 'classes', 'great', T0), p);
});

test('sessions keep the newest 500', () => {
  let p = emptyPlan(T0);
  for (let i = 0; i < MAX_SESSIONS + 20; i += 1) p = gradeTopic(p, 'classes', 'hard', T0 + i);
  assert.equal(p.sessions.length, MAX_SESSIONS);
  assert.equal(p.sessions[0].at, T0 + MAX_SESSIONS + 19);
});

test('due topics oldest first; next topic skips usable ones; track percent counts Usable+', () => {
  let p = emptyPlan(T0);
  p = gradeTopic(p, 'access', 'good', T0);
  p = gradeTopic(p, 'classes', 'good', T0 - DAY);
  assert.deepEqual(dueTopics(p, T0 + DAY).map((t) => t.id), ['classes', 'access']);
  assert.deepEqual(dueTopics(p, T0 + DAY / 2).map((t) => t.id), ['classes']);
  assert.equal(nextTopic(p).id, 'classes');
  p = { ...p, topicState: { ...p.topicState, classes: { ...stateOf(p, 'classes'), stage: 3 } } };
  assert.equal(nextTopic(p).id, 'constructors');
  assert.equal(trackPct(p, 'java-lld'), Math.round(100 / 19));
  assert.equal(nextTopic(p, 'spring').id, 'spring-bridge');
});

test('prompts: first step only, wait for me, never the answer; profile, weak prerequisites and the memory cue included', () => {
  let p = setNote(emptyPlan(T0), 'composition', '  forgot that final fields need the constructor  ');
  const learn = planPrompt(p, 'composition', 'learn');
  assert.ok(learn.includes(PROFILE));
  assert.match(learn, /SESSION MODE: Focused micro-lesson/);
  assert.match(learn, /Do not reveal an answer before I attempt it/);
  assert.match(learn, /Do only the first step required by this session mode and wait for me\.$/);
  assert.match(learn, /Prerequisites still developing: Interfaces & abstract classes, Constructors, this & initialization/);
  assert.match(learn, /Previous memory cue \/ correction: forgot that final fields need the constructor\n/);
  assert.match(planPrompt(p, 'composition', 'apply'), /Do not provide the solution or autocomplete/);
  assert.match(planPrompt(p, 'spring-mvc', 'bridge'), /Rails and Node\/Express/);
  assert.match(planPrompt(p, 'generics', 'bridge'), /equivalent C\+\+ idea/);
  assert.equal(planPrompt(p, 'nope', 'learn'), '');
  assert.equal(planPrompt(p, 'classes', 'nope'), '');
  p = gradeTopic(gradeTopic(p, 'interfaces', 'easy', T0), 'constructors', 'easy', T0);
  assert.match(planPrompt(p, 'composition', 'recall'), /Prerequisites: none currently flagged as weak\./);
});

test('grades become concept-map evidence: forgot counts against, good and easy for, hard neither', () => {
  assert.deepEqual(EVIDENCE_FOR_GRADE, { forgot: 'review-forgot', hard: null, good: 'review-right', easy: 'review-right' });
});

test('normalize: junk or an old companion record becomes a usable plan, unknown track falls back', () => {
  assert.deepEqual(normalizePlan(null, T0), emptyPlan(T0));
  assert.deepEqual(normalizePlan([1], T0), emptyPlan(T0));
  const legacy = { version: 1, createdAt: 5, dailyMinutes: 60, activeTrack: 'spring', topicState: { classes: { stage: 2 } }, sessions: [{ topic: 'classes', grade: 'good', at: 9 }], notes: [], lastOpened: 7 };
  const n = normalizePlan(legacy, T0);
  assert.equal(n.activeTrack, 'spring');
  assert.equal(n.dailyMinutes, 60);
  assert.equal(stateOf(n, 'classes').stage, 2);
  assert.equal(normalizePlan({ activeTrack: 'cobol', topicState: 'x', sessions: 'y' }, T0).activeTrack, 'java-lld');
});

test('markdown snapshot lists practised topics and what is due', () => {
  const p = gradeTopic(emptyPlan(T0), 'classes', 'forgot', T0);
  const md = planMarkdown(p, T0 + 2 * DAY);
  assert.match(md, /- \*\*Classes, objects & fields\*\*: Not started; 1 practice sessions; 0 successful recalls; 1 forgotten reviews\./);
  assert.match(md, /## Due for revision\n- Classes, objects & fields/);
});

test('backup: ccpPlan is a learning key; per topic the later practice wins; sessions unioned newest first', () => {
  assert.ok(isLearningKey('ccpPlan'));
  const a = gradeTopic(emptyPlan(T0), 'classes', 'good', T0);
  const b = gradeTopic(gradeTopic(emptyPlan(T0), 'classes', 'forgot', T0 + DAY), 'generics', 'good', T0 + 2 * DAY);
  const m = mergeLearning('ccpPlan', a, b);
  assert.equal(stateOf(m, 'classes').forgot, 1, 'the later grade of classes (from the backup) wins');
  assert.equal(stateOf(m, 'generics').stage, 1);
  assert.deepEqual(m.sessions.map((s) => s.at), [T0 + 2 * DAY, T0 + DAY, T0]);
  const again = mergeLearning('ccpPlan', m, m);
  assert.equal(again.sessions.length, 3, 'merging the same backup twice adds nothing');
  const older = mergeLearning('ccpPlan', b, a);
  assert.equal(stateOf(older, 'classes').forgot, 1, 'an older backup does not overwrite newer practice');
});
