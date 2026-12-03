import { test } from 'node:test';
import assert from 'node:assert/strict';
import { drillRequest, parseDrills, addDrills, dropDrill, markVerified, looksLikeDrills, DRILLS_LANG } from '../../src/prep/claude-drills.js';
import { emptyDrills, gradeDrill, buildCheck, MINE } from '../../src/prep/drills.js';

const REPLY = `=== DRILL
title: Sum an int array with a stream
scope: stmt
ask: Compute \`int total\`, the sum of \`int[] a\`,
  using a stream.
--- given
int[] a = {4, 5, 6};
--- check
check(total == 15, "total should be 15 but was " + total);
--- answer
int total = Arrays.stream(a).sum();
=== DRILL
title: Max of two
scope: method
ask: Write \`static int max(int a, int b)\`.
--- check
check(max(2, 3) == 3, "max(2, 3) is 3");
--- answer
static int max(int a, int b) {
    return a > b ? a : b;
}

=== DRILL
title: A point record
scope: type
ask: Write record \`Pt(int x, int y)\`.
--- types
interface Shape {}
--- check
check(new Pt(1, 2).x() == 1, "x() should be 1");
--- answer
record Pt(int x, int y) {}
`;

test('the request names the format, the focus and what to avoid', () => {
  const p = drillRequest({ count: 5, weak: ['Heap of int[] with a comparator'], errors: ['bad return type in lambda body'], avoid: ['Sum an int array'] });
  assert.match(p, /Write 5 short Java syntax drills/);
  assert.match(p, /I keep missing these.*Heap of int\[\] with a comparator/);
  assert.match(p, /"bad return type in lambda body"/);
  assert.match(p, /Do not repeat these: Sum an int array\./);
  assert.match(p, new RegExp('```' + DRILLS_LANG + '\\n=== DRILL\\ntitle: '));
  assert.match(drillRequest({ fromChat: true }), /covered in THIS conversation/);
  assert.match(drillRequest({ topic: 'Comparator chains' }), /Topic: Comparator chains\./);
  assert.match(drillRequest(), /Cover Java syntax an interviewer expects/);
  assert.ok(!/Do not repeat/.test(drillRequest()));
  // the example in the request is itself a valid drill
  const example = drillRequest().split('```' + DRILLS_LANG + '\n')[1].split('=== DRILL\ntitle: …')[0];
  assert.equal(parseDrills(example).drills.length, 1);
});

test('parse: three scopes, a wrapped question, given / types / check / answer sections', () => {
  const { drills, rejected } = parseDrills(REPLY, 1000);
  assert.deepEqual(rejected, []);
  assert.deepEqual(drills.map((d) => [d.title, d.scope]), [['Sum an int array with a stream', 'stmt'], ['Max of two', 'method'], ['A point record', 'type']]);
  const [a, b, c] = drills;
  assert.equal(a.ask, 'Compute `int total`, the sum of `int[] a`, using a stream.');
  assert.deepEqual([a.pre, a.post, a.answer], ['int[] a = {4, 5, 6};', 'check(total == 15, "total should be 15 but was " + total);', 'int total = Arrays.stream(a).sum();']);
  assert.equal(b.answer, 'static int max(int a, int b) {\n    return a > b ? a : b;\n}', 'indentation kept, trailing blank lines dropped');
  assert.equal(c.support, 'interface Shape {}');
  for (const d of drills) {
    assert.match(d.id, /^c-[a-z0-9]+$/);
    assert.deepEqual([d.deck, d.kind, d.verified, d.must, d.concepts], [MINE, 'code', false, [], []]);
  }
  assert.deepEqual(drills.map((d) => d.addedAt), [1000, 1001, 1002], 'kept in the order Claude wrote them');
  assert.equal(parseDrills(REPLY).drills[0].id, a.id, 'the same drill always gets the same id');
  // usable by the checker as is
  assert.match(buildCheck(a, a.answer).files[0].content, /int\[\] a = \{4, 5, 6\};\nint total = Arrays\.stream\(a\)\.sum\(\);/);
  assert.ok(looksLikeDrills(`\n${REPLY}`) && !looksLikeDrills('public class A {}'));
  assert.deepEqual(parseDrills('no drills here'), { drills: [], rejected: [] });
  assert.deepEqual(parseDrills(null), { drills: [], rejected: [] });
});

test('parse: malformed, duplicate and unsafe drills are rejected with the reason', () => {
  const drill = (over) => {
    const d = { title: 'T', scope: 'stmt', ask: 'Q', given: '', check: 'check(x == 1, "x");', answer: 'int x = 1;', ...over };
    return `=== DRILL\n${d.title ? `title: ${d.title}\n` : ''}scope: ${d.scope}\n${d.ask ? `ask: ${d.ask}\n` : ''}${d.given ? `--- given\n${d.given}\n` : ''}--- check\n${d.check}\n--- answer\n${d.answer}\n`;
  };
  const why = (over) => parseDrills(drill(over)).rejected[0]?.why;
  assert.equal(why({}), undefined);
  assert.equal(why({ title: '' }), 'no title');
  assert.equal(why({ ask: '' }), 'no question');
  assert.match(why({ scope: 'statement' }), /scope must be stmt, method or type \(was "statement"\)/);
  assert.equal(why({ answer: '' }), 'no answer');
  assert.equal(why({ check: 'System.out.println(x);' }), 'no check(...) to prove an answer');
  assert.equal(why({ scope: 'method', given: 'int y = 2;' }), '"given" statements only work with scope stmt');
  assert.equal(why({ answer: `int x = 1; // ${'y'.repeat(4100)}` }), 'too long');
  // reaching outside the program
  assert.match(why({ answer: 'int x = 1; new ProcessBuilder("rm", "-rf", "/").start();' }), /start other programs/);
  assert.match(why({ check: 'check(x == 1, "x"); java.nio.file.Files.delete(java.nio.file.Path.of("a"));' }), /write, move or delete files/);
  assert.match(why({ answer: 'int x = new java.net.URL("http://x").openStream().read();' }), /use the network/);
  for (const bad of ['System.exit(0);', 'String h = System.getenv("HOME");', 'Thread.sleep(60000);', 'Scanner in = new Scanner(System.in);', 'var f = new File("x");', 'var m = Object.class.getDeclaredMethods()[0]; m.setAccessible(true);'])
    assert.match(why({ answer: `int x = 1; ${bad}` }) ?? '', /reads files, input or system settings|reflection/, bad);
  // ways to hide the same calls from a naive scan (review 1-Dec-2026)
  for (const bad of [
    'String s = "//"; new ProcessBuilder("sh", "-c", "x").start();',
    'String s = "/*"; new ProcessBuilder("sh").start(); String t = "*/";',
    'new \\u0050rocessBuilder("sh").start();',
    'Object p = Class.forName("java.lang.ProcessBuilder");',
    'var w = new java . io . FileWriter("x");',
    'var w = new java./**/io.FileOutputStream("x");',
    'var r = Runtime.getRuntime(); r.exec("sh");',
    'var h = java.lang.invoke.MethodHandles.lookup();',
  ])
    assert.ok(why({ answer: `int x = 1; ${bad}` }), `not rejected: ${bad}`);
  // ordinary learning code is not mistaken for any of it
  for (const ok of ['int n = Runtime.getRuntime().availableProcessors();', 'record File(String name, long size) {} File f = new File("a", 1);'.replace('new File("a", 1)', 'null'), 'executor.execute(() -> {});', 'StringBuilder sb = new StringBuilder("ab"); sb.delete(0, 1);'])
    assert.equal(why({ answer: `int x = 1; ${ok}` }), undefined, ok);
  // the words alone, in a message, are fine
  assert.equal(why({ check: 'check(x == 1, "use a Scanner or File? no: x should be 1");' }), undefined);
  assert.equal(parseDrills(drill({}) + drill({ title: 'Again' })).rejected[0].why, 'the same drill twice');
  const many = parseDrills(Array.from({ length: 14 }, (_, i) => drill({ title: `T${i}`, answer: `int x = 1; int y${i} = ${i};` })).join(''));
  assert.equal(many.drills.length, 12);
  assert.match(many.rejected[0].why, /only the first 12/);
});

test('adding, proving and dropping drills', () => {
  const { drills } = parseDrills(REPLY, 1000);
  const r = addDrills(emptyDrills(), drills, 150);
  assert.deepEqual([r.added, r.known, r.full], [3, 0, false]);
  assert.equal(Object.keys(r.data.custom).length, 3);
  const again = addDrills(r.data, drills, 150);
  assert.deepEqual([again.added, again.known], [0, 3]);
  assert.equal(again.data.custom[drills[0].id], r.data.custom[drills[0].id], 'a drill you have is left as it is');
  const tight = addDrills(emptyDrills(), drills, 2);
  assert.deepEqual([tight.added, tight.full], [2, true]);
  let d = markVerified(r.data, drills[0].id);
  assert.equal(d.custom[drills[0].id].verified, true);
  assert.equal(r.data.custom[drills[0].id].verified, false, 'input untouched');
  assert.equal(markVerified(d, 'c-nope'), d);
  d = gradeDrill(d, drills[1].id, true);
  d = dropDrill(d, drills[1].id);
  assert.ok(!d.custom[drills[1].id] && !d.state[drills[1].id]);
  assert.equal(Object.keys(d.custom).length, 2);
});
