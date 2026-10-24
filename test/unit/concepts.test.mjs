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
