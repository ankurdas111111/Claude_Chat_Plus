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
