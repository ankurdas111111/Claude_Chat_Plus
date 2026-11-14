import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classify, classifyQuestion, classifyError, parseGrading, summarize, focusList, quizPrompt, CONCEPTS, LLD_JAVA, LLD_SHEET } from '../../src/prep/concepts.js';

const DAY = 86400000;
const now = Date.UTC(2026, 9, 24);

test('catalogue ids are unique; the LLD list only names real concepts', () => {
  assert.equal(new Set(CONCEPTS.map((c) => c.id)).size, CONCEPTS.length);
  for (const id of [...LLD_JAVA, ...LLD_SHEET]) assert.ok(CONCEPTS.some((c) => c.id === id), id);
  assert.ok(LLD_SHEET.length >= 25 && !LLD_SHEET.some((id) => LLD_JAVA.includes(id)), 'sheets do not overlap');
  assert.equal(classify('Inject the PricingStrategy through the constructor (constructor injection)')[0], 'di');
  assert.equal(classify('Make the design extensible for new vehicle types')[0], 'extensibility');
  assert.equal(classify('Is a Square substitutable for a Rectangle?')[0], 'lsp');
  assert.ok(!classify('A functional interface has one abstract method').includes('requirements'), 'functional interface is not a requirements topic');
  assert.ok(classify('Use a HashMap; check the return type and parameters').includes('map'), 'map is not crowded out');
});

test('classify finds the concept a question is about', () => {
  assert.equal(classifyQuestion({ text: 'Which of these can an interface have since Java 8?', options: [{ text: 'Constructors' }, { text: 'Default methods' }] })[0], 'interfaces');
  assert.equal(classifyQuestion({ text: 'Which one is correct?', options: [{ text: 'A HashMap allows one null key' }] })[0], 'map');
  assert.deepEqual(classifyQuestion({ text: 'How many abstract classes can a class extend?' }), ['abstract'], 'no bystander concepts');
  assert.ok(classify('What happens when you modify an ArrayList while iterating with a for-each loop?').includes('iteration'));
  assert.equal(classify('Explain checked vs unchecked exceptions')[0], 'exceptions');
  assert.deepEqual(classify(''), []);
});

test('classifyError maps compiler and runtime messages to concepts', () => {
  assert.ok(classifyError('non-static method foo() cannot be referenced from a static context').includes('static'));
  assert.ok(classifyError('Exception in thread "main" java.util.ConcurrentModificationException').includes('iteration'));
  assert.ok(classifyError('Exception in thread "main" java.lang.NullPointerException: Cannot invoke').includes('npe'));
  assert.ok(classifyError('unreported exception java.io.IOException; must be caught or declared to be thrown').includes('exceptions'));
  assert.ok(classifyError('Circle is not abstract and does not override abstract method area() in Shape').includes('interfaces'));
  assert.deepEqual(classifyError('some unrelated text'), []);
});

test('parseGrading reads common grading formats', () => {
  const t = `Great effort! Here's how you did:

**Q1: ✅ Correct** — default methods arrived in Java 8.
2. ❌ Incorrect. A class can extend only one abstract class.
**Question 3** — Correct!
4) Partially right: you missed that abstract classes can hold state.
5. Your answer: B
   Not quite — the answer is C.`;
  assert.deepEqual(parseGrading(t, 5), [
    { q: 1, verdict: 'right' },
    { q: 2, verdict: 'wrong' },
    { q: 3, verdict: 'right' },
    { q: 4, verdict: 'partial' },
    { q: 5, verdict: 'wrong' },
  ]);
  assert.deepEqual(parseGrading('| 1 | ✅ |\n| 2 | ❌ |', 2), [{ q: 1, verdict: 'right' }, { q: 2, verdict: 'wrong' }]);
  assert.deepEqual(parseGrading('Thanks! Let me look at these.', 3), []);
  // real claude.ai grading (24-Oct live report)
  const live = `### Claude responded: Q1 — correct.

**Q1 — correct.** \`private final PricingStrategy pricing;\` ✅

**Q2 — "irrelevant" is right in spirit, but name it precisely.** \`pricy\` is declared as PricingStrategy.

**Q3 — "not sure" is fine; here's the convention.** Name a field for what it is.`;
  assert.deepEqual(parseGrading(live, 3), [
    { q: 1, verdict: 'right' },
    { q: 2, verdict: 'partial' },
  ]);
});

test('summarize: strength, auto status, decay, manual ticks and revision flag', () => {
  const ev = (concept, kind, daysAgo) => ({ concept, kind, at: now - daysAgo * DAY });
  const events = [
    ev('interfaces', 'quiz-right', 1), ev('interfaces', 'quiz-right', 2), ev('interfaces', 'quiz-right', 3),
    ev('iteration', 'quiz-wrong', 1), ev('iteration', 'runtime', 1), ev('iteration', 'doubt', 2),
    ev('generics', 'quiz-right', 40), ev('generics', 'quiz-right', 41), ev('generics', 'quiz-right', 42), ev('generics', 'quiz-right', 43),
  ];
  const s = summarize(events, { static: 'learned' }, now);
  const by = Object.fromEntries(s.map((r) => [r.id, r]));
  assert.equal(by.interfaces.status, 'learned');
  assert.ok(by.interfaces.strength >= 75);
  assert.equal(by.iteration.status, 'learning');
  assert.ok(by.iteration.strength < 30, `iteration ${by.iteration.strength}`);
  assert.equal(by.generics.status, 'revise', 'old wins decay into revise');
  assert.equal(by.static.status, 'learned');
  assert.equal(by.static.manual, true);
  assert.equal(by.types.status, 'new');
  assert.equal(by.types.strength, null);
  const f = focusList(s);
  assert.equal(f[0].id, 'iteration');
  assert.match(f[0].reason, /1 wrong answer, 1 error in your code, 1 doubt/);
});

test('parseAssessment reads the mastery block; strong makes a topic Learned', async () => {
  const { parseAssessment } = await import('../../src/prep/concepts.js');
  const a = parseAssessment('{"interfaces": {"level": "strong", "why": "uses PricingStrategy well"}, "npe": "weak", "bogus": "strong", "map": {"level": "not seen"}}');
  assert.deepEqual(a.map((x) => [x.id, x.level]), [['interfaces', 'strong'], ['npe', 'weak'], ['map', 'not-seen']]);
  assert.deepEqual(parseAssessment('no json here'), []);
  const s = summarize([{ concept: 'interfaces', kind: 'assessment-strong', at: now }], {}, now);
  const r = s.find((x) => x.id === 'interfaces');
  assert.equal(r.status, 'learned');
  assert.equal(r.strength, 82);
});

test('quizPrompt asks for numbered ✅/❌ grading', () => {
  assert.match(quizPrompt(['iteration', 'generics']), /Iterators & fail-fast iteration; Generics/);
  assert.match(quizPrompt(['npe']), /✅ or ❌/);
});

// ---- system design (HLD) sheet ----

const hldText = `## Decoupling writes with a message queue

For the notification system we put Kafka between the API and the senders. The message queue absorbs spikes, consumer groups scale the workers independently, and a dead-letter topic keeps poison messages out of the way. At peak we expect about 50k QPS, so we also shard the user table by user id.`;
const javaQueueText = `## Queue and Deque in Java

A Queue is a collection that holds elements before processing. ArrayDeque is the usual implementation: offer() adds at the tail, poll() removes the head, and PriorityQueue orders elements by a Comparator. Prefer ArrayDeque over LinkedList for a queue.`;

test('HLD: the system design sheet is seeded and kept apart from Java and LLD', async () => {
  const { HLD_SHEET, SHEETS, GROUPS, CONCEPT_BY_ID } = await import('../../src/prep/concepts.js');
  assert.ok(HLD_SHEET.length >= 12 && HLD_SHEET.length <= 14, `${HLD_SHEET.length} HLD concepts`);
  assert.deepEqual(Object.keys(SHEETS), ['java', 'lld', 'hld']);
  for (const id of ['hld-networking', 'hld-api', 'hld-data-model', 'hld-indexing', 'hld-caching', 'hld-sharding', 'hld-consistent-hashing', 'hld-consistency', 'hld-numbers', 'hld-queues', 'hld-replication', 'hld-rate-limiting', 'hld-load-balancing']) assert.ok(HLD_SHEET.includes(id), id);
  for (const id of HLD_SHEET) assert.ok(!LLD_JAVA.includes(id) && !LLD_SHEET.includes(id), `${id} is on one sheet only`);
  assert.ok(GROUPS.some((g) => g.startsWith('System design')));
  // A concept's own label classifies as itself (reviews and mistakes are re-classified from their topic label).
  for (const id of HLD_SHEET) assert.equal(classify(CONCEPT_BY_ID[id].label, 3, { hld: true })[0], id, `label of ${id}`);
});

test('HLD: a message about Kafka queues and sharding maps to HLD concepts, not Java Queue or locks', () => {
  const auto = classify(hldText, 3);
  assert.ok(auto.length && auto.every((id) => id.startsWith('hld-')), `auto: ${auto}`);
  assert.ok(auto.includes('hld-queues') && auto.includes('hld-sharding'));
  assert.ok(!auto.includes('queue') && !auto.includes('sync'));
  // Inside an HLD round chat the same text is forced to HLD even when it is short or ambiguous.
  const short = classify('The queue holds a lock while the message queue drains', 3, { hld: true });
  assert.deepEqual(short, ['hld-queues']);
  assert.deepEqual(classify('The queue holds a lock', 3, { hld: true }), [], 'nothing in the Java catalogue is touched from an HLD chat');
});

test('HLD: a Java lesson about ArrayDeque still maps to Java Queue', () => {
  assert.equal(classify(javaQueueText, 3)[0], 'queue');
  assert.ok(!classify(javaQueueText, 3).some((id) => id.startsWith('hld-')));
  assert.equal(classify('How does ArrayDeque differ from LinkedList as a queue?', 2)[0], 'queue');
  assert.ok(classify('Use synchronized or a ReentrantLock to avoid a race condition on the counter', 2).includes('sync'));
  assert.ok(!classify('Use synchronized or a ReentrantLock to avoid a race condition on the counter', 2).some((id) => id.startsWith('hld-')));
  // A Java lesson never lands in HLD even when the chat flag is off and it mentions one HLD word.
  assert.ok(!classify('A HashMap used as a cache: remove the eldest entry in removeEldestEntry to build an LRU.', 3).some((id) => id.startsWith('hld-')));
  assert.equal(classify('Quicksort picks a pivot and partitions the array around it', 2).some((id) => id.startsWith('hld-')), false);
});

test('HLD: other core concepts classify from realistic prose', () => {
  assert.equal(classify('Consistent hashing places nodes on a hash ring with virtual nodes so adding a server moves few keys.', 1)[0], 'hld-consistent-hashing');
  assert.equal(classify('Cache-aside with Redis and a TTL; watch for a cache stampede and hot keys, and put a CDN in front of static assets.', 1)[0], 'hld-caching');
  assert.equal(classify('Under the CAP theorem a partitioned system must choose between availability and strong consistency; eventual consistency trades staleness for uptime.', 1)[0], 'hld-consistency');
  assert.equal(classify('A token bucket rate limiter in Redis; the sliding window counter smooths bursts and we throttle per API key.', 1)[0], 'hld-rate-limiting');
  assert.equal(classify('Do the back-of-the-envelope estimation first: QPS, peak traffic and storage per day.', 1)[0], 'hld-numbers');
  assert.equal(classify('Use leader-follower replication with read replicas, and a quorum for failover.', 1)[0], 'hld-replication');
  assert.equal(classify('A secondary index backed by a B-tree speeds reads; Elasticsearch uses an inverted index for full-text search.', 1)[0], 'hld-indexing');
  assert.equal(classify('Terminate TLS at the load balancer and use round robin across stateless services with health checks.', 1)[0], 'hld-load-balancing');
  assert.equal(classify('Pick Postgres or DynamoDB: SQL vs NoSQL depends on the access pattern and the data model.', 1)[0], 'hld-data-model');
  assert.equal(classify('WebSockets keep one TCP connection open; HTTP long polling does not, and DNS picks the region.', 1)[0], 'hld-networking');
  assert.equal(classify('Make the POST idempotent with an idempotency key, and use cursor-based pagination on the list endpoint.', 1)[0], 'hld-api');
});

test('HLD: quiz questions follow the same split', () => {
  const q = { text: 'Which partitioning scheme avoids a hot shard when sharding by user id?', options: [{ text: 'Range partitioning' }, { text: 'Hash partitioning' }] };
  assert.deepEqual(classifyQuestion(q, { hld: true })[0], 'hld-sharding');
  assert.equal(classifyQuestion(q)[0], 'hld-sharding', 'auto-detected too');
  assert.equal(classifyQuestion({ text: 'Which Queue method removes and returns the head, or null when empty?', options: [{ text: 'poll()' }] })[0], 'queue');
});

test('HLD: quizPrompt has a system design branch; LLD and Java are unchanged', async () => {
  const { HLD_SHEET, HLD_CONTEXT_RE, explainPrompt } = await import('../../src/prep/concepts.js');
  const many = quizPrompt(['hld-caching', 'hld-sharding']);
  assert.match(many, /these system design topics: Caching & CDNs; Sharding & partitioning/);
  assert.match(many, /trade-off/);
  assert.match(many, /✅ or ❌/);
  assert.match(quizPrompt(['hld-caching']), /\(system design interview\)/);
  assert.ok(HLD_SHEET.length > 0);
  assert.match(quizPrompt(['map']), /Java concepts|Quiz me on Map/);
  assert.match(quizPrompt(['srp', 'ocp']), /low-level design topics/);
  assert.match(quizPrompt(['map', 'list']), /these Java concepts/);
  // Both the quiz and the round prompt are recognised as system design context.
  assert.ok(HLD_CONTEXT_RE.test(many) && HLD_CONTEXT_RE.test(quizPrompt(['hld-caching'])));
  assert.ok(!HLD_CONTEXT_RE.test(quizPrompt(['map', 'list'])));
  assert.match(explainPrompt('hld-caching'), /system design interview/);
  assert.match(explainPrompt('map'), /in Java simply/);
});

test('HLD: the summary counts HLD rows without disturbing the Java sheet', () => {
  const events = [
    { at: now, concept: 'hld-caching', kind: 'quiz-right', detail: 'q' },
    { at: now, concept: 'map', kind: 'quiz-right', detail: 'q' },
  ];
  const rows = summarize(events, {}, now);
  assert.equal(rows.length, CONCEPTS.length);
  assert.ok(rows.find((r) => r.id === 'hld-caching').strength > 50);
  assert.equal(rows.filter((r) => LLD_JAVA.includes(r.id) && r.n).length, 1);
  assert.equal(rows.filter((r) => r.status === 'learned').length, 0);
});
