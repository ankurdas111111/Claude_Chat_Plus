import { test } from 'node:test';
import assert from 'node:assert/strict';
import { designChecks, designReviewPrompt } from '../../src/prep/design-checks.js';

const files = [
  { name: 'PricingStrategy.java', content: 'public interface PricingStrategy {\n    long calculate(long hours);\n}' },
  { name: 'HourlyPricing.java', content: 'public class HourlyPricing implements PricingStrategy {\n    public long calculate(long hours) { return 20 * hours; }\n}' },
  { name: 'ParkingLot.java', content: `import java.util.*;

public class ParkingLot {
    public int capacity;
    private final HourlyPricing pricing;
    private String status = "OPEN";
    private final List<Ticket> tickets = new ArrayList<>();

    public ParkingLot() {
        this.pricing = new HourlyPricing();
    }

    public List<Ticket> getTickets() { return tickets; }
}` },
  { name: 'Ticket.java', content: 'public class Ticket {\n    private final String id; // "public int x;" in a comment is ignored\n    public Ticket(String id) { this.id = id; }\n}' },
  { name: 'Main.java', content: 'public class Main {\n    private final HourlyPricing p = new HourlyPricing();\n    public static void main(String[] a) { HourlyPricing q = new HourlyPricing(); }\n}' },
];

test('designChecks flags what an interviewer would, with file and line', () => {
  const c = designChecks(files);
  const by = Object.fromEntries(c.map((x) => [x.id, x]));
  assert.deepEqual(by['public-field'] && [by['public-field'].file, by['public-field'].line], ['ParkingLot.java', 4]);
  assert.equal(by['concrete-dependency'].line, 5);
  assert.match(by['concrete-dependency'].fix, /PricingStrategy/);
  assert.equal(by['new-inside'].line, 10);
  assert.equal(by['string-state'].line, 6);
  assert.equal(by['leaky-collection'].line, 13);
  assert.ok(!c.some((x) => x.file === 'Main.java'), 'Main is where implementations are chosen');
  assert.ok(!c.some((x) => x.file === 'Ticket.java'), 'comments and clean classes are not flagged');
});

test('a clean design passes; no-abstraction only with 4+ classes and no interfaces', () => {
  assert.deepEqual(designChecks(files.slice(0, 2)), []);
  const plain = ['A', 'B', 'C', 'D'].map((n) => ({ name: `${n}.java`, content: `public class ${n} { private int x; }` }));
  assert.deepEqual(designChecks(plain).map((x) => x.id), ['no-abstraction']);
});

test('designReviewPrompt carries the diagram, the flags and the code', () => {
  const p = designReviewPrompt('class ParkingLot', files.slice(0, 1), [{ title: 'Public field', file: 'X.java', line: 3 }]);
  assert.match(p, /```text\nclass ParkingLot\n```/);
  assert.match(p, /- Public field \(X\.java:3\)/);
  assert.match(p, /\*\*PricingStrategy\.java\*\*/);
});

test('detectPatterns recognises patterns by structure', async () => {
  const { detectPatterns } = await import('../../src/prep/design-checks.js');
  const { PATTERNS } = await import('../../src/prep/kit.js');
  const { splitTypes } = await import('../../src/prep/collect.js');
  // every design-pattern skeleton in the Interview kit is recognised as itself
  const expect = { strategy: 'pat-strategy', factory: 'pat-factory', builder: 'pat-builder', singleton: 'pat-singleton', observer: 'pat-observer', state: 'pat-state', decorator: 'pat-decorator', adapter: 'pat-adapter', command: 'pat-command', chain: 'pat-chain', composite: 'pat-composite', template: 'pat-template' };
  for (const p of PATTERNS) {
    const files = splitTypes(p.java).map((t) => ({ name: `${t.name}.java`, content: t.source }));
    const found = detectPatterns(files).map((x) => x.id);
    assert.ok(found.includes(expect[p.id]), `${p.id}: found ${found.join(', ') || 'nothing'}`);
  }
  assert.deepEqual(detectPatterns([{ name: 'A.java', content: 'public class A { private int x; }' }]), []);
});

test('detectPatterns: look-alikes are not credited as patterns', async () => {
  const { detectPatterns } = await import('../../src/prep/design-checks.js');
  const cases = {
    'pat-chain': [{ name: 'Node.java', content: 'public class Node {\n    int val;\n    Node next;\n}' }],
    'pat-template': [{ name: 'Shape.java', content: 'public abstract class Shape {\n    abstract double area();\n    abstract double perimeter();\n}' }],
    'pat-singleton': [{ name: 'Money.java', content: 'public final class Money {\n    private final long paise;\n    private Money(long p) { paise = p; }\n    static Money of(long p) { return new Money(p); }\n}' }],
    'pat-decorator': [
      { name: 'Shape.java', content: 'public interface Shape { boolean overlaps(Shape other); }' },
      { name: 'Circle.java', content: 'public class Circle implements Shape {\n    public boolean overlaps(Shape other) { return false; }\n}' },
    ],
    'pat-state': [
      { name: 'Query.java', content: 'public interface Query { Query where(String c); }' },
      { name: 'SqlQuery.java', content: 'public class SqlQuery implements Query { public Query where(String c) { return this; } }' },
      { name: 'MemQuery.java', content: 'public class MemQuery implements Query { public Query where(String c) { return this; } }' },
    ],
  };
  for (const [id, files] of Object.entries(cases)) assert.ok(!detectPatterns(files).some((p) => p.id === id), `${id} false positive`);
});

test('smells count once per topic; unchanged code keeps its date', async () => {
  const { designChecks, CHECK_CONCEPT } = await import('../../src/prep/design-checks.js');
  const files = [{ name: 'Lot.java', content: 'public class Lot {\n    public int a;\n    public int b;\n    public int c;\n}' }];
  const enc = designChecks(files).filter((c) => CHECK_CONCEPT[c.id] === 'encapsulation');
  assert.equal(enc.length, 3, 'three findings…');
  // …recordCodeEvidence groups them into one code-smell per concept (verified in the browser suite)
});
