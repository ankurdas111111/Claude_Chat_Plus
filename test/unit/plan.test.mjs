import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  TRACKS, PATH, ALL_TOPICS, TOPIC_BY_ID, PROFILE, CAPSTONE, emptyPlan, normalizePlan, stateOf, gradeTopic, setNote, dueTopics, nextTopic, trackPct,
  planPrompt, capstonePrompt, planMarkdown, EVIDENCE_FOR_GRADE, MAX_SESSIONS, recordSession, prereqMet, missingPrereqs, trackUnlocked, currentTrack,
  recommend, relatedMistakes, repeatedMistakes, capstoneStatus, markMilestone, modeFor, dropMistake, mergePlan,
} from '../../src/prep/plan.js';
import { CONCEPT_BY_ID } from '../../src/prep/concepts.js';
import { isLearningKey, mergeLearning } from '../../src/prep/backup.js';

const DAY = 86400000;
const T0 = Date.UTC(2026, 11, 1);

// Every topic id that version 1 (the 19/15/12/14 curriculum) stored progress under.
const V1_IDS = 'classes constructors access interfaces composition polymorphism static-final enum-record equality immutability collections maps-sets queues-heaps generics sorting errors-null money-time lambdas-streams concurrency-java arrays-strings arraylist hashmap-dsa sorting-dsa binary-search two-pointers sliding-window stack-deque queue-bfs heap-dsa recursion-backtracking linked-list trees graphs dp requirements domain-model relationships-lld api-contracts invariants srp-ocp dip-lsp-isp strategy-state observer-factory error-design concurrency-lld testing-lld spring-bridge ioc-container spring-beans spring-di spring-config spring-mvc spring-dto spring-errors spring-jpa spring-relations spring-tx spring-concurrency spring-testing spring-capstone'.split(' ');

/** Meet a topic (Reproduce) by recording a reconstruction with one hint. */
const meet = (p, ...ids) => ids.reduce((acc, id) => recordSession(acc, id, { reconstruct: true, hints: 1 }, T0).plan, p);

test('curriculum: Java Essentials (12) → DSA (15) → LLD (12) → Spring (14), deferred Java kept; ids unique; references valid', () => {
  assert.deepEqual(TRACKS.map((t) => [t.id, t.topics.length]), [['java-essentials', 12], ['java-dsa', 15], ['lld', 12], ['spring', 14], ['java-later', 10]]);
  assert.deepEqual(PATH.map((t) => t.id), ['java-essentials', 'java-dsa', 'lld', 'spring']);
  assert.equal(new Set(ALL_TOPICS.map((t) => t.id)).size, ALL_TOPICS.length);
  for (const id of V1_IDS) assert.ok(TOPIC_BY_ID[id], `version-1 topic ${id} was dropped`);
  for (const t of ALL_TOPICS) {
    for (const p of t.prereqs) assert.ok(TOPIC_BY_ID[p], `${t.id} needs unknown ${p}`);
    for (const c of t.concepts) assert.ok(CONCEPT_BY_ID[c], `${t.id} maps to unknown concept ${c}`);
  }
  for (const m of CAPSTONE) for (const id of m.needs) assert.ok(TOPIC_BY_ID[id], `${m.id} needs unknown ${id}`);
  // Streams, concurrency and deep generics are deferred, not in the first stage
  const first = TRACKS[0].topics.map((t) => t.id);
  for (const id of ['lambdas-streams', 'concurrency-java', 'static-final', 'sorting', 'queues-heaps']) assert.ok(!first.includes(id), id);
  assert.ok(TRACKS[0].topics.every((t) => t.prereqs.every((p) => first.includes(p))), 'Java Essentials depends only on itself');
});

test('upgrade from version 1: every topic, note, attempt and due date is kept; old stages are a legacy record, not mastery; idempotent', () => {
  const v1 = {
    version: 1, createdAt: 5, dailyMinutes: 60, activeTrack: 'java-lld', lastOpened: 7,
    topicState: { classes: { stage: 3, interval: 4, dueAt: T0 + DAY, lastAt: T0 - DAY, attempts: 5, good: 4, hard: 1, forgot: 0, note: 'reference ≠ object' }, generics: { stage: 1, attempts: 1 }, 'removed-in-future': { stage: 2 } },
    sessions: [{ topic: 'classes', grade: 'good', at: 9 }],
  };
  const n = normalizePlan(v1, T0);
  assert.equal(n.version, 2);
  assert.equal(n.migratedFrom, 1);
  assert.equal(n.activeTrack, 'java-essentials', 'the old first track maps to Java Essentials');
  assert.equal(n.dailyMinutes, 60);
  assert.equal(n.lastOpened, 7, 'unknown fields are kept');
  const c = stateOf(n, 'classes');
  assert.deepEqual([c.stage, c.interval, c.dueAt, c.attempts, c.good, c.note], [3, 4, T0 + DAY, 5, 4, 'reference ≠ object']);
  assert.equal(c.mastery, 0, 'a version-1 "Usable" is not demonstrated mastery');
  assert.deepEqual(c.evidence, { explain: false, trace: false, reconstruct: false, transfer: false });
  assert.ok(n.topicState['removed-in-future'], 'unknown topic ids survive');
  assert.deepEqual(n.sessions, v1.sessions);
  assert.deepEqual(normalizePlan(n, T0 + DAY), n, 'migrating twice changes nothing');
  assert.ok(prereqMet(n, 'classes'), 'a Usable self-grade still counts as a met prerequisite (confirmed, not re-taught)');
  assert.equal(modeFor(n, 'classes'), 'diagnose');
});

test('normalize: junk becomes a usable plan; malformed topic states and capstone entries are cleaned, not trusted', () => {
  assert.deepEqual(normalizePlan(null, T0), emptyPlan(T0));
  assert.deepEqual(normalizePlan([1], T0), emptyPlan(T0));
  const n = normalizePlan({ activeTrack: 'cobol', topicState: { classes: 'x', generics: { mastery: 99, evidence: 'yes', mistakes: [{ cat: 'nope' }, { cat: 'syntax', note: 5, at: 3 }] } }, sessions: 'y', dailyMinutes: 1e9, capstone: { done: { w1: 'soon', w9: 1, w2: 4 } } }, T0);
  assert.equal(n.activeTrack, 'java-essentials');
  assert.equal(n.dailyMinutes, 45);
  assert.ok(!n.topicState.classes);
  assert.equal(stateOf(n, 'generics').mastery, 4);
  assert.deepEqual(stateOf(n, 'generics').mistakes, [{ cat: 'syntax', note: '5', at: 3 }]);
  assert.deepEqual(n.capstone.done, { w2: 4 });
});

test('session evidence: levels are earned by showing, and the schedule follows the outcome', () => {
  const at = (o) => recordSession(emptyPlan(T0), 'constructors', o, T0);
  const explained = at({ explain: true });
  assert.deepEqual([explained.level, explained.interval, stateOf(explained.plan, 'constructors').mastery], [1, 2, 1]);
  const oneHint = at({ explain: true, reconstruct: true, hints: 1 });
  assert.deepEqual([oneHint.level, oneHint.interval], [2, 2]);
  const independent = at({ reconstruct: true, hints: 0 });
  assert.deepEqual([independent.level, independent.interval, independent.evidenceKind], [3, 4, 'review-right']);
  const transfer = at({ reconstruct: true, transfer: true, hints: 0 });
  assert.deepEqual([transfer.level, transfer.interval], [4, 8]);
  const again = recordSession(transfer.plan, 'constructors', { transfer: true, hints: 0 }, T0 + 8 * DAY);
  assert.equal(again.interval, 16, 'repeated independent transfer extends the interval');
  const several = recordSession(transfer.plan, 'constructors', { reconstruct: true, hints: 2 }, T0 + 8 * DAY);
  assert.deepEqual([several.interval, stateOf(several.plan, 'constructors').mastery], [1, 2], 'needing several hints: tomorrow, and Transfer is no longer current');
  const forgot = recordSession(transfer.plan, 'constructors', { forgot: true, explain: true }, T0 + 8 * DAY);
  assert.deepEqual([forgot.level, forgot.interval, forgot.evidenceKind, stateOf(forgot.plan, 'constructors').mastery, stateOf(forgot.plan, 'constructors').forgot], [0, 1, 'review-forgot', 3, 1]);
  assert.equal(stateOf(forgot.plan, 'constructors').dueAt, T0 + 9 * DAY);
  const s = stateOf(transfer.plan, 'constructors');
  assert.deepEqual(s.evidence, { explain: false, trace: false, reconstruct: true, transfer: true });
  assert.deepEqual(transfer.plan.sessions[0], { topic: 'constructors', at: T0, mode: '', level: 4, hints: 0, forgot: false, mistakes: [] });
});

test('recording never mutates the stored plan, ignores unknown topics, caps sessions at 500', () => {
  const p = emptyPlan(T0);
  const before = JSON.stringify(p);
  recordSession(p, 'classes', { explain: true, mistakes: [{ cat: 'syntax', note: 'x' }] }, T0);
  assert.equal(JSON.stringify(p), before);
  assert.equal(recordSession(p, 'nope', { explain: true }, T0).plan, p);
  let q = p;
  for (let i = 0; i < MAX_SESSIONS + 5; i += 1) q = recordSession(q, 'classes', { explain: true }, T0 + i).plan;
  assert.equal(q.sessions.length, MAX_SESSIONS);
  assert.equal(q.sessions[0].at, T0 + MAX_SESSIONS + 4);
});

test('mistake memory: recorded by category, related ones reach later lessons, unrelated ones do not, repeats are detected', () => {
  let p = recordSession(emptyPlan(T0), 'equality', { explain: true, mistakes: [{ cat: 'language', note: 'used == to compare two Wallets' }, { cat: 'bogus', note: 'x' }] }, T0).plan;
  p = recordSession(p, 'binary-search', { explain: true, mistakes: [{ cat: 'dsa', note: 'off-by-one in lower bound' }] }, T0).plan;
  assert.equal(stateOf(p, 'equality').mistakes.length, 1, 'unknown categories are dropped');
  // HashMap/HashSet (DSA) lists equality as a prerequisite: the equality mistake is tested there
  const rel = relatedMistakes(p, 'hashmap-dsa', T0 + DAY);
  assert.deepEqual(rel.map((m) => m.note), ['used == to compare two Wallets']);
  const prompt = planPrompt(p, 'hashmap-dsa', 'understand', T0 + DAY);
  assert.match(prompt, /\[Language understanding\] used == to compare two Wallets/);
  assert.doesNotMatch(prompt, /off-by-one/, 'unrelated mistakes are not sent');
  assert.deepEqual(relatedMistakes(p, 'equality', T0 + 61 * DAY), [], 'old mistakes age out of the prompt');
  assert.equal(repeatedMistakes(p, T0).length, 0);
  p = recordSession(p, 'equality', { explain: true, mistakes: [{ cat: 'language', note: 'HashSet kept two equal wallets' }] }, T0 + DAY).plan;
  assert.deepEqual(repeatedMistakes(p, T0 + DAY).map((r) => [r.topic.id, r.cat, r.count]), [['equality', 'language', 2]]);
  assert.equal(stateOf(dropMistake(p, 'equality', 0), 'equality').mistakes.length, 1);
});

test('prerequisites: missing ones come deepest first; tracks unlock at 75% of the previous one, or once you practise in them', () => {
  const p = emptyPlan(T0);
  assert.deepEqual(missingPrereqs(p, 'constructors').map((t) => t.id), ['java-basics', 'methods', 'classes']);
  const q = meet(p, 'java-basics', 'methods', 'classes');
  assert.deepEqual(missingPrereqs(q, 'constructors'), []);
  assert.ok(trackUnlocked(p, 'java-essentials'));
  assert.ok(!trackUnlocked(p, 'java-dsa'));
  const nine = meet(p, ...TRACKS[0].topics.slice(0, 9).map((t) => t.id));
  assert.ok(trackUnlocked(nine, 'java-dsa'), '9 of 12 met opens DSA');
  assert.ok(!trackUnlocked(meet(p, ...TRACKS[0].topics.slice(0, 8).map((t) => t.id)), 'java-dsa'));
  assert.ok(trackUnlocked(recordSession(p, 'spring-mvc', { explain: true }, T0).plan, 'spring'), 'practising in a track opens it');
  assert.equal(currentTrack({ ...p, activeTrack: 'spring' }).id, 'java-essentials', 'a locked chosen track falls back to the first open one');
});

test('recommendation: prerequisite gap → overdue review → repeated mistake → next lesson → transfer, within the daily budget', () => {
  const fresh = recommend(emptyPlan(T0), T0);
  assert.equal(fresh[0].kind, 'lesson');
  assert.equal(fresh[0].topic.id, 'java-basics');
  assert.equal(fresh[0].mode, 'understand');
  assert.ok(fresh.reduce((n, i) => n + i.minutes, 0) <= 45);
  // a v1 learner who self-graded classes Usable but never touched java-basics: the gap is checked, not re-taught
  let p = normalizePlan({ version: 1, activeTrack: 'java-lld', topicState: { classes: { stage: 3, attempts: 3, lastAt: T0 - 10 * DAY, dueAt: T0 - 2 * DAY } } }, T0);
  p = meet(p, 'java-basics');
  let r = recommend(p, T0);
  // java-basics was reproduced with a hint, not yet independently: it stays the lesson, now in Reconstruct mode
  assert.deepEqual(r.map((i) => [i.kind, i.topic.id, i.mode]).slice(0, 2), [['review', 'classes', 'reconstruct'], ['lesson', 'java-basics', 'reconstruct']]);
  assert.match(r[0].reason, /due 2 days ago/);
  // working in DSA (opened by practising there) without the Java syntax it needs: the deepest gap is checked first
  p = recordSession({ ...emptyPlan(T0), activeTrack: 'java-dsa' }, 'binary-search', { explain: true }, T0 - DAY).plan;
  p = meet(p, 'java-basics');
  r = recommend({ ...p, dailyMinutes: 90 }, T0);
  assert.equal(currentTrack(p).id, 'java-dsa');
  assert.deepEqual([r[0].kind, r[0].topic.id, r[0].mode], ['gap', 'java-arrays-strings', 'diagnose']);
  assert.match(r[0].reason, /Arrays & strings needs it/);
  // repeated mistakes get a targeted session ahead of new material
  let m = emptyPlan(T0);
  for (let i = 0; i < 2; i += 1) m = recordSession(m, 'java-basics', { explain: true, mistakes: [{ cat: 'syntax', note: 'if (n)' }] }, T0 + i).plan;
  r = recommend({ ...m, dailyMinutes: 90 }, T0 + 1);
  // the repeated mistake comes first (and the same topic is not queued twice; methods still needs java-basics)
  assert.deepEqual(r.map((i) => [i.kind, i.topic.id, i.mode]), [['mistake', 'java-basics', 'diagnose']]);
  assert.match(r[0].reason, /2 syntax mistakes recently/);
});

test('prompts: XML sections, one question at a time, no answer early, compact context, C++ bridge only where useful', () => {
  let p = setNote(emptyPlan(T0), 'collections', '  getOrDefault, not get  ');
  const u = planPrompt(p, 'collections', 'understand', T0);
  for (const tag of ['role', 'learner', 'lesson', 'cpp_to_java', 'syntax_format', 'stage', 'method', 'rules']) assert.match(u, new RegExp(`<${tag}>[\\s\\S]+</${tag}>`), tag);
  assert.ok(u.includes(PROFILE));
  assert.match(u, /Topic: Collections: List, Set, Map, Queue, Deque/);
  assert.match(u, /Missing prerequisites: .*Java basics/);
  assert.ok(u.includes('C++ unordered_map<int,int>  →  Java HashMap<Integer, Integer>'));
  assert.match(u, /Rule A: do not teach what I already know/);
  assert.match(u, /Rule B: do not reveal the answer early/);
  assert.match(u, /reviewed, not compiled/);
  assert.match(u, /My memory cue: getOrDefault, not get\n/);
  assert.match(u, /Begin with the first question only\.$/);
  assert.ok(u.length < 6000, `prompt too long: ${u.length}`);
  assert.ok(!u.includes('Spring MVC request lifecycle'), 'the curriculum is not dumped into the prompt');
  p = meet(p, 'java-basics', 'methods', 'java-arrays-strings', 'classes');
  assert.match(planPrompt(p, 'collections', 'reconstruct', T0), /Prerequisites: met\. Do not re-teach them\./);
  const spring = planPrompt(p, 'spring-di', 'translate', T0);
  assert.match(spring, /Rails and Node\/Express/);
  assert.doesNotMatch(spring, /<cpp_to_java>/);
  assert.match(spring, /<capstone>[\s\S]*Wallet/);
  assert.match(planPrompt(p, 'domain-model', 'design', T0), /which objects own which responsibilities/);
  // version-1 mode names still work
  assert.match(planPrompt(p, 'generics', 'learn', T0), /Mode: Understand/);
  assert.match(planPrompt(p, 'generics', 'bridge', T0), /Mode: Translate/);
  assert.equal(planPrompt(p, 'nope', 'understand'), '');
  assert.equal(planPrompt(p, 'classes', 'nope'), '');
});

test('capstone: milestones open as their topics reach Reproduce; marking built is learner-confirmed and reversible', () => {
  let p = emptyPlan(T0);
  assert.deepEqual(capstoneStatus(p).map((m) => m.status), Array(8).fill('locked'));
  p = meet(p, 'classes', 'constructors', 'access');
  assert.equal(capstoneStatus(p)[0].status, 'ready');
  assert.match(capstonePrompt(p), /Milestone: Wallet class/);
  p = markMilestone(p, 'w1', true, T0);
  assert.equal(capstoneStatus(p)[0].status, 'done');
  assert.equal(markMilestone(p, 'w1', false).capstone.done.w1, undefined);
  assert.equal(markMilestone(p, 'nope', true), p);
});

test('version-1 grades still work on the legacy record and never raise mastery', () => {
  let p = gradeTopic(emptyPlan(T0), 'classes', 'easy', T0);
  assert.deepEqual([stateOf(p, 'classes').stage, stateOf(p, 'classes').mastery, stateOf(p, 'classes').interval], [2, 0, 5]);
  p = gradeTopic(p, 'classes', 'forgot', T0 + DAY);
  assert.deepEqual([stateOf(p, 'classes').stage, stateOf(p, 'classes').forgot], [1, 1]);
  assert.deepEqual(EVIDENCE_FOR_GRADE, { forgot: 'review-forgot', hard: null, good: 'review-right', easy: 'review-right' });
  assert.equal(gradeTopic(p, 'nope', 'good'), p);
});

test('due topics oldest first; next topic and track percent count demonstrated Apply', () => {
  let p = recordSession(emptyPlan(T0), 'access', { explain: true }, T0).plan;
  p = recordSession(p, 'classes', { explain: true }, T0 - DAY).plan;
  assert.deepEqual(dueTopics(p, T0 + 2 * DAY).map((t) => t.id), ['classes', 'access']);
  assert.equal(nextTopic(p).id, 'java-basics');
  p = recordSession(p, 'java-basics', { reconstruct: true }, T0).plan;
  assert.equal(nextTopic(p).id, 'methods');
  assert.equal(trackPct(p, 'java-essentials'), Math.round(100 / 12));
  assert.equal(nextTopic(p, 'spring').id, 'spring-bridge');
});

test('markdown snapshot lists levels, evidence, mistakes, what is due and the capstone', () => {
  const p = recordSession(emptyPlan(T0), 'classes', { explain: true, mistakes: [{ cat: 'language', note: 'b = a copies' }] }, T0).plan;
  const md = planMarkdown(p, T0 + 3 * DAY);
  assert.match(md, /- \*\*Classes, objects & fields\*\*: Understand; 1 practice sessions; 0 forgotten reviews; shown: explain; recent mistakes: Language understanding: b = a copies\./);
  assert.match(md, /## Due for revision\n- Classes, objects & fields/);
  assert.match(md, /## Wallet capstone\n- Wallet class: locked/);
});

test('backup: version-1 and version-2 backups merge; later practice wins; sessions and built milestones are unioned; junk cannot corrupt', () => {
  assert.ok(isLearningKey('ccpPlan'));
  const a = recordSession(emptyPlan(T0), 'classes', { explain: true }, T0).plan;
  const v1 = { version: 1, activeTrack: 'java-lld', topicState: { classes: { stage: 2, forgot: 1, lastAt: T0 + DAY }, generics: { stage: 1, lastAt: T0 } }, sessions: [{ topic: 'classes', grade: 'forgot', at: T0 + DAY }] };
  const m = mergeLearning('ccpPlan', a, v1);
  assert.equal(m.version, 2);
  assert.equal(stateOf(m, 'classes').forgot, 1, 'the later practice (from the backup) wins');
  assert.equal(stateOf(m, 'generics').stage, 1);
  assert.deepEqual(m.sessions.map((s) => s.at), [T0 + DAY, T0]);
  assert.equal(mergeLearning('ccpPlan', m, m).sessions.length, 2, 'merging the same backup twice adds nothing');
  assert.equal(stateOf(mergeLearning('ccpPlan', v1, a), 'classes').forgot, 1, 'an older backup does not overwrite newer practice');
  const withCap = markMilestone(a, 'w1', true, T0);
  assert.equal(mergePlan(a, withCap).capstone.done.w1, T0);
  const junk = mergePlan(a, { topicState: { classes: 'garbage' }, sessions: 5, capstone: 'x' });
  assert.equal(stateOf(junk, 'classes').mastery, 1, 'a malformed import leaves current progress intact');
});
