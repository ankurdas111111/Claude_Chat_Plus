import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DRILL_BY_ID, DSA_DRILLS, LLD_DRILLS, DECKS } from '../../src/prep/drill-decks.js';
import { emptyDrills, normalizeDrills, gradeDrill, drillState, sessionQueue, mistakeDrills, deckStats, attemptsToday, buildCheck, missingIdiom, readCheck, gradeBlanks, optionOrder, compareCode, scoreSkeleton, skeletonFiles, recordSkeleton, skeletonReviewPrompt, mergeDrills, OK_MARK, FAIL_MARK, ANSWER_FILE, CHECK_FILE, MAX_LOG, targetSeconds, fadeAnswer, weakDrills, newAllowance, moreToday, decksFor, findDrill, MINE } from '../../src/prep/drills.js';
import { mergeLearning, validLearningValue, isLearningKey } from '../../src/prep/backup.js';

const DAY = 86400000;
const T0 = new Date('2026-12-01T10:00:00').getTime();
const days = (s, now) => Math.round((s.dueAt - now) / DAY);

test('schedule: clean answers come back in 2, 4, 8 … days; a miss comes back tomorrow', () => {
  let d = emptyDrills();
  const id = 'dsa-pq-pair';
  const seen = [];
  for (let i = 0, now = T0; i < 7; i++) {
    d = gradeDrill(d, id, true, { now });
    seen.push(days(drillState(d, id), now));
    now = drillState(d, id).dueAt;
  }
  assert.deepEqual(seen, [2, 4, 8, 16, 32, 60, 60]);
  const later = drillState(d, id).dueAt;
  d = gradeDrill(d, id, false, { now: later });
  assert.equal(days(drillState(d, id), later), 1);
  assert.equal(drillState(d, id).wrong, 1);
  assert.equal(d.log[0].ok, false);
});

test('schedule: a peek is a miss, and a correct answer later the same day does not promote', () => {
  let d = gradeDrill(emptyDrills(), 'dsa-bfs', true, { peek: true, now: T0 });
  assert.equal(drillState(d, 'dsa-bfs').wrong, 1);
  assert.equal(d.log[0].peek, true);
  d = gradeDrill(d, 'dsa-bfs', true, { now: T0 + 60000 });
  assert.equal(days(drillState(d, 'dsa-bfs'), T0 + 60000), 1, 'still due tomorrow');
  assert.equal(drillState(d, 'dsa-bfs').right, 1);
  // the next day a clean answer starts the ladder
  d = gradeDrill(d, 'dsa-bfs', true, { now: T0 + DAY + 60000 });
  assert.equal(drillState(d, 'dsa-bfs').interval, 2);
});

test('grading is pure, ignores unknown drills and caps the log', () => {
  const d = emptyDrills();
  assert.equal(gradeDrill(d, 'nope', true), d);
  gradeDrill(d, 'dsa-bfs', true);
  assert.deepEqual(d, emptyDrills());
  let big = d;
  for (let i = 0; i < MAX_LOG + 20; i++) big = gradeDrill(big, 'dsa-bfs', true, { now: T0 + i });
  assert.equal(big.log.length, MAX_LOG);
});

const SPRING = DECKS.find((x) => x.id === 'spring').drills;

test('session: new drills up to the daily pace, taken in turn from every deck, starting with the active one', () => {
  let d = emptyDrills();
  const first = sessionQueue(d, [], T0);
  assert.deepEqual(first.map((q) => q.why), ['new', 'new', 'new', 'new', 'new']);
  assert.deepEqual(first.map((q) => q.drill.id), [DSA_DRILLS[0].id, LLD_DRILLS[0].id, SPRING[0].id, DSA_DRILLS[1].id, LLD_DRILLS[1].id]);
  assert.deepEqual(sessionQueue({ ...d, deck: 'spring', pace: 3 }, [], T0).map((q) => q.drill.id), [SPRING[0].id, DSA_DRILLS[0].id, LLD_DRILLS[0].id]);
  for (const q of first) d = gradeDrill(d, q.drill.id, true, { now: T0 });
  assert.equal(sessionQueue(d, [], T0 + 3600000).length, 0, 'the day\'s pace is used up');
  assert.equal(newAllowance(d, T0 + 3600000), 0);
  assert.equal(attemptsToday(d, T0 + 3600000), 5);
  // "more today" adds three for that day only
  const more = moreToday(d, T0 + 3600000);
  assert.equal(sessionQueue(more, [], T0 + 3600000).length, 3);
  assert.equal(newAllowance(moreToday(more, T0 + 3600000), T0 + 3600000), 6);
  assert.equal(newAllowance(more, T0 + DAY + 3600000), 5, 'the bonus does not carry over');
  const day3 = sessionQueue(d, [], T0 + 2 * DAY + 1000);
  assert.deepEqual(day3.map((q) => q.why), ['due', 'due', 'due', 'due', 'due', 'new', 'new', 'new', 'new', 'new']);
});

test('session: at most five due drills, oldest first', () => {
  let d = emptyDrills();
  DSA_DRILLS.slice(0, 8).forEach((x, i) => (d = gradeDrill(d, x.id, false, { now: T0 + i * 1000 })));
  const q = sessionQueue(d, [], T0 + 3 * DAY);
  assert.deepEqual(q.filter((x) => x.why === 'due').map((x) => x.drill.id), DSA_DRILLS.slice(0, 5).map((x) => x.id));
});

test('fluency: clean and within the target time skips a step; a hint counts but does not promote', () => {
  const id = 'dsa-pq-pair';
  const target = targetSeconds(DRILL_BY_ID[id]);
  assert.ok(target >= 20 && target <= 300, String(target));
  assert.equal(targetSeconds(DRILL_BY_ID['spring-scope']), null, 'choices are not timed');
  assert.ok(targetSeconds(DRILL_BY_ID['dsa-bfs']) > targetSeconds(DRILL_BY_ID['dsa-arr-decl']), 'longer answers get more time');
  const fast = gradeDrill(emptyDrills(), id, true, { seconds: target, now: T0 });
  assert.equal(drillState(fast, id).interval, 4);
  assert.deepEqual([fast.log[0].fast, fast.log[0].sec, drillState(fast, id).bestSec], [true, target, target]);
  const slow = gradeDrill(emptyDrills(), id, true, { seconds: target + 1, now: T0 });
  assert.equal(drillState(slow, id).interval, 2);
  assert.equal(slow.log[0].fast, undefined);
  assert.equal(drillState(gradeDrill(emptyDrills(), id, true, { now: T0 }), id).interval, 2, 'no time recorded: not fast');
  // fast twice: 4 then 16; the best time is kept
  const twice = gradeDrill(fast, id, true, { seconds: 9, now: T0 + 5 * DAY });
  assert.deepEqual([drillState(twice, id).interval, drillState(twice, id).bestSec, drillState(twice, id).lastSec], [16, 9, 9]);
  // a hint: right, but no step up (and never "fast")
  const hinted = gradeDrill(emptyDrills(), id, true, { hint: true, seconds: 5, now: T0 });
  assert.deepEqual([drillState(hinted, id).interval, drillState(hinted, id).right, hinted.log[0].hint, hinted.log[0].fast], [1, 1, true, undefined]);
  assert.equal(drillState(gradeDrill(fast, id, true, { hint: true, now: T0 + 5 * DAY }), id).interval, 4, 'stays where it was');
  // fast after a miss the same day is still tomorrow
  const missed = gradeDrill(gradeDrill(emptyDrills(), id, false, { now: T0 }), id, true, { seconds: 5, now: T0 + 1000 });
  assert.equal(drillState(missed, id).interval, 1);
});

test('fadeAnswer keeps the shape: first letters, numbers and punctuation', () => {
  assert.equal(fadeAnswer('PriorityQueue<int[]> pq = new PriorityQueue<>((x, y) -> Integer.compare(x[1], y[1]));'), 'P············<i··[]> p· = n·· P············<>((x, y) -> I······.c······(x[1], y[1]));');
  assert.equal(fadeAnswer('String s = "hello world";'), 'S····· s = "···········";');
  assert.equal(fadeAnswer('a\n    b1 = 2;').split('\n').length, 2);
});

test('weak drills: missed at least as often as answered, most missed first', () => {
  let d = emptyDrills();
  d = gradeDrill(d, 'dsa-bfs', false, { now: T0 });
  d = gradeDrill(d, 'dsa-bfs', false, { now: T0 + DAY });
  d = gradeDrill(d, 'dsa-dfs', false, { now: T0 });
  d = gradeDrill(d, 'dsa-arr-decl', true, { now: T0 });
  assert.deepEqual(weakDrills(d).map((w) => w.drill.id), ['dsa-bfs', 'dsa-dfs']);
  assert.deepEqual(weakDrills(emptyDrills()), []);
});

test('drills from Claude are a fourth deck: graded, queued and counted like the rest', () => {
  const mine = { id: 'c-abc', deck: MINE, kind: 'code', title: 'Mine', ask: 'x', scope: 'stmt', pre: '', support: '', post: 'check(true, "x");', answer: 'int a = 1;', must: [], concepts: [], verified: false, addedAt: 5 };
  let d = { ...emptyDrills(), custom: { [mine.id]: mine } };
  assert.equal(findDrill(d, 'c-abc'), mine);
  assert.equal(findDrill(d, 'dsa-bfs'), DRILL_BY_ID['dsa-bfs']);
  assert.equal(findDrill(d, 'nope'), null);
  assert.deepEqual(decksFor(d).map((x) => x.id), ['dsa', 'lld', 'spring', MINE]);
  assert.equal(sessionQueue({ ...d, deck: MINE, pace: 3 }, [], T0)[0].drill.id, 'c-abc');
  assert.equal(sessionQueue({ ...d, pace: 5 }, [], T0)[3].drill.id, 'c-abc', 'fourth in the rotation');
  d = gradeDrill(d, 'c-abc', true, { now: T0 });
  assert.equal(drillState(d, 'c-abc').interval, 2);
  assert.deepEqual(deckStats(d, MINE, T0), { total: 1, started: 1, solid: 0, due: 0 });
  assert.equal(normalizeDrills({ deck: MINE, custom: [] }).deck, MINE);
  assert.deepEqual(normalizeDrills({ custom: [], pace: 7 }).custom, {});
  assert.equal(normalizeDrills({ pace: 7 }).pace, 5);
});

test('mistakes: the same error three times earns its drill, until you get that drill right', () => {
  const err = (at, detail = 'incompatible types: bad return type in lambda body', kind = 'compile') => ({ at, kind, detail, concept: 'lambdas' });
  const two = [err(T0), err(T0 + 1)];
  assert.deepEqual(mistakeDrills(two, emptyDrills(), T0 + 10), []);
  // one error stored once per concept is one error
  const dup = [err(T0), { ...err(T0), concept: 'compare' }, err(T0 + 1)];
  assert.deepEqual(mistakeDrills(dup, emptyDrills(), T0 + 10), []);
  const three = [...two, err(T0 + 2)];
  const m = mistakeDrills(three, emptyDrills(), T0 + 10);
  assert.deepEqual(m.map((x) => x.id).sort(), ['dsa-pq-pair', 'dsa-sort-2d']);
  assert.equal(m[0].times, 3);
  const q = sessionQueue(emptyDrills(), three, T0 + 10);
  assert.deepEqual(q.slice(0, 2).map((x) => x.why), ['mistake', 'mistake']);
  assert.equal(q.length, 7, 'two from errors, then five new');
  assert.ok(!q.slice(2).some((x) => ['dsa-pq-pair', 'dsa-sort-2d'].includes(x.drill.id)), 'not listed twice');
  // solved after the errors: no longer flagged; old errors (31 days) do not count
  const solved = gradeDrill(emptyDrills(), 'dsa-sort-2d', true, { now: T0 + 5 });
  assert.deepEqual(mistakeDrills(three, solved, T0 + 10).map((x) => x.id), ['dsa-pq-pair']);
  assert.deepEqual(mistakeDrills(three, emptyDrills(), T0 + 31 * DAY), []);
  // runtime exceptions count too
  const npe = [1, 2, 3].map((i) => err(T0 + i, 'Exception in thread "main" java.lang.NullPointerException: Cannot invoke "String.length()"', 'runtime'));
  assert.ok(mistakeDrills(npe, emptyDrills(), T0 + 10).some((x) => x.id === 'lld-optional'));
});

test('deck stats and normalising stored data', () => {
  let d = gradeDrill(emptyDrills(), 'dsa-arr-decl', true, { now: T0 });
  d = gradeDrill(d, 'dsa-arr-2d', false, { now: T0 });
  const s = deckStats(d, 'dsa', T0 + 2 * DAY);
  assert.equal(s.total, DSA_DRILLS.length);
  assert.deepEqual([s.started, s.solid, s.due], [2, 0, 2]);
  assert.deepEqual(normalizeDrills(null), emptyDrills());
  assert.deepEqual(normalizeDrills([1]), emptyDrills());
  assert.equal(normalizeDrills({ deck: 'nope', state: [], log: 'x' }).deck, 'dsa');
  assert.deepEqual(normalizeDrills({ deck: 'lld', state: [], log: 'x' }).state, {});
});

test('buildCheck: statements go inside main after the given lines; line numbers map back', () => {
  const d = DRILL_BY_ID['dsa-arr-sort-desc'];
  const b = buildCheck(d, 'Arrays.sort(a, Collections.reverseOrder());\n');
  assert.equal(b.files.length, 1);
  assert.equal(b.userFile, CHECK_FILE);
  const lines = b.files[0].content.split('\n');
  assert.equal(lines[b.lineOffset], 'Arrays.sort(a, Collections.reverseOrder());', 'your first line is at lineOffset + 1');
  assert.match(lines[b.lineOffset - 1], /Integer\[\] a = \{3, 9, 1, 7\};/);
  assert.ok(b.files[0].content.includes(OK_MARK) && b.files[0].content.includes('System.exit(0)'));
});

test('buildCheck: methods go in the class; types go in their own file without `public`', () => {
  const m = buildCheck(DRILL_BY_ID['dsa-binary-search'], 'static int search(int[] a, int target) {\n    return -1;\n}');
  assert.equal(m.files[0].content.split('\n')[m.lineOffset], 'static int search(int[] a, int target) {');
  const t = buildCheck(DRILL_BY_ID['lld-interface-impl'], 'public interface Shape {\n    double area();\n}\npublic class Circle implements Shape {}');
  assert.deepEqual(t.files.map((f) => f.name), [CHECK_FILE, ANSWER_FILE]);
  assert.equal(t.userFile, ANSWER_FILE);
  const src = t.files[1].content.split('\n');
  assert.equal(src[t.lineOffset], 'interface Shape {');
  assert.equal(src[t.lineOffset + 3], 'class Circle implements Shape {}');
  // support types travel with the check
  assert.match(buildCheck(DRILL_BY_ID['lld-factory'], 'class ShapeFactory {}').files[0].content, /interface Shape \{/);
});

test('readCheck: pass, failed check, compile error, timeout, no runner', () => {
  const d = DRILL_BY_ID['dsa-list-basic'];
  const built = buildCheck(d, 'a\nb');
  const ok = (stdout) => ({ compile: { success: true, diagnostics: [] }, run: { stdout, stderr: '', exitCode: 0, timedOut: false } });
  assert.deepEqual(readCheck(ok(`${built.okLine}\n`), built, 'a\nb'), { ok: true, kind: 'pass', lines: [] });
  // an answer that prints the marker (or a guessed one) does not pass, nor does a non-zero exit
  assert.equal(readCheck(ok(`${OK_MARK}\n${FAIL_MARK}x\n`), built, 'a\nb').ok, false);
  assert.equal(readCheck({ compile: { success: true }, run: { stdout: `${built.okLine}\n`, exitCode: 1, timedOut: false } }, built, 'a').ok, false);
  assert.notEqual(buildCheck(d, 'a').okLine, buildCheck(d, 'a').okLine);
  assert.deepEqual(readCheck(ok(`${FAIL_MARK}list should be [8, 15]\n`), built, 'a\nb').lines, ['Not yet: list should be [8, 15]']);
  assert.equal(readCheck(ok('something else'), built, 'a\nb').kind, 'fail');
  const diag = (line, message, file = CHECK_FILE) => ({ compile: { success: false, diagnostics: [{ file, line, kind: 'error', message }, { file, line, kind: 'warning', message: 'w' }] } });
  assert.deepEqual(readCheck(diag(built.lineOffset + 2, "';' expected\n  more"), built, 'a\nb').lines, ["line 2: ';' expected"]);
  assert.match(readCheck(diag(built.lineOffset + 9, 'cannot find symbol\n  symbol:   variable list'), built, 'a\nb').lines[0], /could not use your answer: cannot find symbol symbol: variable list/);
  assert.equal(readCheck({ compile: { success: true }, run: { timedOut: true } }, built, 'a').kind, 'timeout');
  assert.deepEqual(readCheck({ ok: false, state: 'unavailable', error: 'No host' }, built, 'a'), { ok: false, kind: 'unavailable', lines: ['No host'] });
  assert.equal(readCheck(null, built, 'a').kind, 'unavailable');
});

test('missingIdiom: the idiom must be in code, not in a comment', () => {
  const d = DRILL_BY_ID['dsa-map-merge'];
  assert.equal(missingIdiom(d, 'count.merge(w, 1, Integer::sum);'), null);
  assert.equal(missingIdiom(d, '// count.merge(w, 1, Integer::sum)\ncount.put(w, 1);'), 'merge');
  assert.equal(missingIdiom(DRILL_BY_ID['dsa-arr-decl'], 'int[] a;'), null);
});

test('blanks: exact case, leading @ and trailing () forgiven; alternatives accepted', () => {
  const d = DRILL_BY_ID['spring-controller-get'];
  assert.equal(gradeBlanks(d, ['@RestController', ' GetMapping ', 'PathVariable']).ok, true);
  const g = gradeBlanks(d, ['restcontroller', 'GetMapping', '']);
  assert.deepEqual(g.each, [false, true, false]);
  assert.deepEqual(g.expected, ['RestController', 'GetMapping', 'PathVariable']);
  assert.equal(gradeBlanks(DRILL_BY_ID['spring-repository'], ['CrudRepository', 'Status']).ok, true);
  assert.equal(gradeBlanks(DRILL_BY_ID['spring-main'], ['SpringBootApplication', 'run()']).ok, true);
});

test('choice options are shuffled the same way all day and stay a permutation', () => {
  const d = DRILL_BY_ID['spring-scope'];
  const a = optionOrder(d, T0);
  assert.deepEqual(a, optionOrder(d, T0 + 3600000));
  assert.deepEqual([...a].sort(), [0, 1, 2, 3]);
  const orders = new Set([0, 1, 2, 3, 4, 5, 6].map((i) => optionOrder(d, T0 + i * DAY).join('')));
  assert.ok(orders.size > 1, 'the order changes between days');
});

test('compareCode ignores spacing, blank lines and comments, and survives a missing line', () => {
  const original = 'public class A {\n    // the count\n    private int n;\n\n    void inc() { n++; }\n}';
  assert.equal(compareCode(original, 'public class A{\nprivate int n ;\nvoid inc(){n++;}\n}').score, 1);
  const c = compareCode(original, 'public class A {\n    void inc() { n++; }\n    int extra;\n}');
  assert.deepEqual([c.total, c.matched], [4, 3]);
  assert.deepEqual(c.missing.map((m) => m.text), ['private int n;']);
  assert.deepEqual(c.extra.map((m) => m.text), ['int extra;']);
  assert.equal(compareCode(original, '').matched, 0);
  assert.equal(compareCode('', 'x').score, 0);
  assert.equal(compareCode('a /* note */ b;', 'a b;').score, 1);
});

test('skeleton: scored on compiling, named entities, an interface with a method, an enum, five types', () => {
  const good = 'enum SpotType { BIKE, CAR }\ninterface PricingStrategy { long price(int hours); }\nclass Vehicle {}\nclass ParkingSpot {}\nclass Ticket {}\npublic class ParkingLot {}';
  const g = scoreSkeleton('parking-lot', good, true);
  assert.equal(g.score, 10);
  assert.equal(g.types.length, 6);
  const weak = scoreSkeleton('parking-lot', 'class ParkingLot {}\nclass Car {}', false);
  assert.ok(weak.score <= 2, String(weak.score));
  assert.match(weak.parts.find((p) => p.label === 'Core entities named').note, /Spot.*Vehicle.*Ticket/);
  // no runner: the compile part is left out and the rest rescaled
  const blind = scoreSkeleton('parking-lot', good, null);
  assert.equal(blind.score, 10);
  assert.equal(blind.parts[0].of, 0);
  assert.equal(scoreSkeleton('parking-lot', '', true).score, 3);
  // every type keeps its place in one file; `public` is dropped so the file name does not matter
  assert.match(skeletonFiles(good)[0].content, /\nclass ParkingLot \{\}/);
  const d = recordSkeleton(emptyDrills(), 'parking-lot', 7, 600, T0);
  assert.deepEqual(d.skeletons, [{ problem: 'parking-lot', at: T0, score: 7, seconds: 600 }]);
  assert.match(skeletonReviewPrompt('Parking Lot', good, weak), /scored it \d+\/10.*not found: /s);
});

test('backup: drills are a learning key and merge per drill by the latest practice', () => {
  assert.ok(isLearningKey('ccpDrills') && validLearningValue('ccpDrills', emptyDrills()) && !validLearningValue('ccpDrills', []));
  const a = gradeDrill(gradeDrill(emptyDrills(), 'dsa-bfs', true, { now: T0 }), 'dsa-dfs', false, { now: T0 });
  const b = gradeDrill(recordSkeleton(emptyDrills(), 'atm', 5, 900, T0), 'dsa-bfs', false, { now: T0 + DAY });
  const m = mergeLearning('ccpDrills', a, b);
  assert.equal(m.state['dsa-bfs'].wrong, 1, 'the later attempt wins');
  assert.ok(m.state['dsa-dfs']);
  assert.equal(m.log.length, 3);
  assert.equal(m.skeletons.length, 1);
  assert.deepEqual(mergeDrills(a, a).log, a.log, 'merging the same data twice adds nothing');
  // drills from Claude are unioned; one proven here stays proven, one that only a backup says is proven is proven again
  const full = (id, extra = {}) => ({ id, title: 'T', ask: 'Compute x.', scope: 'stmt', pre: '', support: '', post: 'check(x == 1, "x");', answer: 'int x = 1;', addedAt: 1, ...extra });
  const c = (verified, extra) => ({ ...emptyDrills(), custom: { 'c-1': full('c-1', { verified, ...extra }) } });
  assert.equal(mergeDrills(c(true), c(false)).custom['c-1'].verified, true);
  assert.equal(mergeDrills(c(false), c(true)).custom['c-1'].verified, false, 'a backup cannot vouch for a drill');
  assert.equal(mergeDrills(c(true), c(true, { answer: 'int x = 2 - 1;' })).custom['c-1'].verified, false, 'changed code is proven again');
  assert.deepEqual(Object.keys(mergeDrills(c(false), { ...emptyDrills(), custom: { 'c-2': full('c-2', { addedAt: 2 }) } }).custom).sort(), ['c-1', 'c-2']);
  // incomplete or unsafe drills in a backup are left out
  const bad = { 'c-3': { id: 'c-3', addedAt: 3 }, 'c-4': full('c-4', { answer: 'int x = 1; new ProcessBuilder("sh").start();' }), 'c-5': null };
  assert.deepEqual(Object.keys(mergeDrills(c(false), { ...emptyDrills(), custom: bad }).custom), ['c-1']);
  // this browser's settings are kept
  const here = { ...emptyDrills(), deck: 'spring', pace: 10 };
  const m2 = mergeDrills(here, { ...emptyDrills(), deck: 'dsa', pace: 3 });
  assert.deepEqual([m2.deck, m2.pace], ['spring', 10]);
});

test('a drill missed late in the evening is due in the next morning session, not 24 h later', () => {
  const nine = new Date(2026, 10, 30, 21, 0).getTime();
  const missed = gradeDrill(emptyDrills(), 'dsa-bfs', false, { now: nine });
  assert.equal(drillState(missed, 'dsa-bfs').dueAt, new Date(2026, 11, 1).getTime());
  const right = gradeDrill(emptyDrills(), 'dsa-bfs', true, { now: nine });
  assert.equal(drillState(right, 'dsa-bfs').dueAt, new Date(2026, 11, 2).getTime());
});

test('type drills: `public` is dropped from indented and annotated types too', () => {
  const t = buildCheck(DRILL_BY_ID['lld-interface-impl'], '  public interface Shape { double area(); }\n@Deprecated public final class Circle implements Shape { public double area() { return 1; } }');
  const answer = t.files.find((f) => f.name === 'Answer.java').content;
  assert.match(answer, /^ {2}interface Shape/m);
  assert.match(answer, /^@Deprecated final class Circle/m);
  assert.match(answer, /public double area\(\)/, 'members keep their modifiers');
});
