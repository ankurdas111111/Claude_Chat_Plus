import { test } from 'node:test';
import assert from 'node:assert/strict';
import { splitTypes, mergeFromChat } from '../../src/prep/collect.js';

const BLOCK = `package lot;

import java.util.*;

/** Pricing rule. */
public interface PricingStrategy {
    long calculate(int hours);
}

class FlatRatePricing implements PricingStrategy {
    public long calculate(int hours) { return 5000; } // "}" in a comment
    static class Helper { String s = "{"; }
}

public class Main {
    public static void main(String[] args) {
        System.out.println(new FlatRatePricing().calculate(1));
    }
}`;

test('splitTypes: one file per top-level type, nested types stay put, package + imports copied', () => {
  const t = splitTypes(BLOCK);
  assert.deepEqual(t.map((x) => [x.name, x.kind, x.main]), [
    ['PricingStrategy', 'interface', false],
    ['FlatRatePricing', 'class', false],
    ['Main', 'class', true],
  ]);
  assert.match(t[0].source, /^package lot;\n\nimport java\.util\.\*;\n\n\/\*\* Pricing rule\. \*\/\npublic interface PricingStrategy/);
  assert.match(t[1].source, /static class Helper \{ String s = "\{"; \}\n\}\n$/);
  assert.ok(!t[1].source.includes('public class Main'));
  assert.deepEqual(splitTypes('System.out.println(1);'), []);
  assert.deepEqual(splitTypes('class Cut {\n  void a() {'), [], 'incomplete block is skipped');
});

test('mergeFromChat: latest version wins, no duplicates, your edits are never overwritten', () => {
  const v1 = 'public class Floor { int n; }';
  const v2 = 'public class Floor { int n; int spots; }';
  const blocks = [
    { text: v1, language: 'java' },
    { text: 'public class ParkingLot { java.util.List<Floor> floors; }', language: 'java' },
    { text: 'ls -la', language: 'bash' },
    { text: v2, language: 'java' },
    { text: 'System.out.println(1);', language: 'java' },
  ];
  const r = mergeFromChat(blocks, []);
  assert.deepEqual(r.files.map((f) => f.name), ['Floor.java', 'ParkingLot.java']);
  assert.match(r.files[0].content, /spots/);
  assert.deepEqual([r.added, r.updated, r.conflicts.length, r.skipped], [['Floor.java', 'ParkingLot.java'], [], 0, 1]);

  // run again: nothing changes
  const again = mergeFromChat(blocks, r.files, r.synced);
  assert.deepEqual([again.added, again.updated, again.conflicts], [[], [], []]);

  // you edit Floor; Claude later posts v3 -> conflict, your file kept
  const edited = r.files.map((f) => (f.name === 'Floor.java' ? { ...f, content: f.content.replace('spots;', 'spots; // mine') } : f));
  const v3 = 'public class Floor { int n; int spots; boolean full; }';
  const c = mergeFromChat([...blocks, { text: v3, language: 'java' }], edited, r.synced);
  assert.equal(c.conflicts.length, 1);
  assert.match(c.files.find((f) => f.name === 'Floor.java').content, /\/\/ mine/);
  assert.match(c.conflicts[0].chat, /full/);

  // not edited since last sync -> Claude's new version replaces it
  const u = mergeFromChat([...blocks, { text: v3, language: 'java' }], r.files, r.synced);
  assert.deepEqual(u.updated, ['Floor.java']);

  // untouched starter is replaced by the fuller version; an edited one is not
  const starter = 'public class Floor { /* TODO */ }';
  assert.deepEqual(mergeFromChat([{ text: v2, language: 'java' }], [{ name: 'Floor.java', content: starter }], {}, { 'Floor.java': starter }).updated, ['Floor.java']);
  assert.equal(mergeFromChat([{ text: v2, language: 'java' }], [{ name: 'Floor.java', content: 'public class Floor { int mine; }' }], {}, { 'Floor.java': starter }).conflicts.length, 1);
});

test('applySnapshot: Claude\'s full code replaces same-named files, adds new ones, keeps the rest', async () => {
  const { applySnapshot, SNAPSHOT_PROMPT } = await import('../../src/prep/collect.js');
  const files = [
    { name: 'ParkingLot.java', content: 'public class ParkingLot { // YOUR TASK\n}' },
    { name: 'Floor.java', content: 'public class Floor { int n; }' },
    { name: 'Scratch.java', content: 'class Scratch {}' },
  ];
  const reply = [
    { text: '// File: ParkingLot.java\nimport java.util.*;\n\npublic class ParkingLot {\n    private final List<Floor> floors = new ArrayList<>();\n}\n\n// File: Floor.java\npublic class Floor { int n; }', language: 'java' },
    { text: '// File: Main.java\npublic class Main {\n    public static void main(String[] a) { System.out.println(new ParkingLot()); }\n}', language: 'java' },
  ];
  const r = applySnapshot(reply, files);
  assert.deepEqual([r.added, r.replaced, r.unchanged, r.kept], [['Main.java'], ['ParkingLot.java'], ['Floor.java'], ['Scratch.java']]);
  assert.match(r.files.find((f) => f.name === 'ParkingLot.java').content, /^import java\.util\.\*;\n\npublic class ParkingLot/);
  assert.match(SNAPSHOT_PROMPT, /\/\/ File: Name\.java/);
});
