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

test('mergeFromChat: latest version wins, no duplicates; a newer chat version replaces your edit, which is backed up', () => {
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
  assert.deepEqual([r.added, r.updated, r.backups, r.skipped], [['Floor.java', 'ParkingLot.java'], [], [], 1]);

  // run again: nothing changes
  const again = mergeFromChat(blocks, r.files, r.synced);
  assert.deepEqual([again.added, again.updated, again.backups], [[], [], []]);

  // you edit Floor and the chat has nothing newer -> your edit stands
  const edited = r.files.map((f) => (f.name === 'Floor.java' ? { ...f, content: f.content.replace('spots;', 'spots; // mine') } : f));
  const same = mergeFromChat(blocks, edited, r.synced);
  assert.deepEqual([same.updated, same.backups], [[], []]);
  assert.match(same.files.find((f) => f.name === 'Floor.java').content, /\/\/ mine/);

  // Claude later posts a corrected v3 -> the latest wins; your version is returned as a backup
  const v3 = 'public class Floor { int n; int spots; boolean full; }';
  const c = mergeFromChat([...blocks, { text: v3, language: 'java' }], edited, r.synced);
  assert.deepEqual(c.updated, ['Floor.java']);
  assert.match(c.files.find((f) => f.name === 'Floor.java').content, /full/);
  assert.equal(c.backups.length, 1);
  assert.match(c.backups[0].content, /\/\/ mine/);
  assert.equal(c.synced['Floor.java'], c.files.find((f) => f.name === 'Floor.java').content);

  // not edited since last sync -> Claude's new version replaces it
  const u = mergeFromChat([...blocks, { text: v3, language: 'java' }], r.files, r.synced);
  assert.deepEqual(u.updated, ['Floor.java']);

  // untouched starter is replaced without a backup; an edited one is replaced and backed up
  const starter = 'public class Floor { /* TODO */ }';
  const s1 = mergeFromChat([{ text: v2, language: 'java' }], [{ name: 'Floor.java', content: starter }], {}, { 'Floor.java': starter });
  assert.deepEqual([s1.updated, s1.backups.length], [['Floor.java'], 0]);
  const s2 = mergeFromChat([{ text: v2, language: 'java' }], [{ name: 'Floor.java', content: 'public class Floor { int mine; }' }], {}, { 'Floor.java': starter });
  assert.deepEqual([s2.updated, s2.backups.map((b) => b.name)], [['Floor.java'], ['Floor.java']]);
});

test('mergeFromChat: a class that now has its own file is removed from the starter file that also declared it', () => {
  const starter = 'import java.util.*;\n\nclass Floor { int n; }\n\n// the lot\nclass ParkingLot { List<Floor> floors; }\n\npublic class Main {\n    public static void main(String[] a) { System.out.println(1); }\n}\n';
  const r = mergeFromChat([{ text: 'public class Floor { int n; int spots; }', language: 'java' }], [{ name: 'Main.java', content: starter }], {}, { 'Main.java': starter });
  assert.deepEqual(r.added, ['Floor.java']);
  const main = r.files.find((f) => f.name === 'Main.java').content;
  assert.ok(!/class Floor/.test(main), main);
  assert.match(main, /class ParkingLot/);
  assert.match(main, /public class Main/);
  assert.match(main, /^import java\.util\.\*;/);
  assert.deepEqual(r.trimmed, [{ name: 'Main.java', removed: ['Floor'] }]);
  assert.deepEqual(r.backups.map((b) => b.name), ['Main.java']);
  assert.match(r.backups[0].content, /class Floor \{ int n; \}/);
});

test('dedupeTypes: a file left with no types of its own is dropped (backed up), other files untouched', async () => {
  const { dedupeTypes } = await import('../../src/prep/collect.js');
  const files = [
    { name: 'Old.java', content: 'class Floor {}\nclass Spot {}\n' },
    { name: 'Floor.java', content: 'public class Floor { int n; }' },
    { name: 'Spot.java', content: 'public class Spot {}' },
    { name: 'notes.txt', content: 'class Floor {}' },
  ];
  const r = dedupeTypes(files);
  assert.deepEqual(r.files.map((f) => f.name), ['Floor.java', 'Spot.java', 'notes.txt']);
  assert.deepEqual(r.trimmed, [{ name: 'Old.java', removed: ['Floor', 'Spot'], dropped: true }]);
  assert.deepEqual(r.backups.map((b) => b.name), ['Old.java']);
  assert.equal(dedupeTypes(r.files).trimmed.length, 0, 'idempotent');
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
  // Scratch is not used by Claude's complete project: retired (the caller keeps it under References)
  assert.deepEqual([r.added, r.replaced, r.unchanged, r.kept, r.retired.map((f) => f.name)], [['Main.java'], ['ParkingLot.java'], ['Floor.java'], [], ['Scratch.java']]);
  assert.ok(!r.files.some((f) => f.name === 'Scratch.java'));
  assert.match(r.files.find((f) => f.name === 'ParkingLot.java').content, /^import java\.util\.\*;\n\npublic class ParkingLot/);
  assert.match(SNAPSHOT_PROMPT, /\/\/ File: Name\.java/);
});

test('applySnapshot: a file the new code still uses is kept; nothing is retired from a partial reply without a main', async () => {
  const { applySnapshot } = await import('../../src/prep/collect.js');
  const files = [
    { name: 'Spot.java', content: 'public class Spot { int id; }' },
    { name: 'Scratch.java', content: 'class Scratch {}' },
  ];
  const full = [{ text: 'public class Lot { Spot s; }\n\npublic class Main { public static void main(String[] a) { new Lot(); } }', language: 'java' }];
  const r = applySnapshot(full, files);
  assert.deepEqual([r.kept, r.retired.map((f) => f.name)], [['Spot.java'], ['Scratch.java']]);
  const partial = applySnapshot([{ text: 'public class Lot { }', language: 'java' }], files);
  assert.deepEqual([partial.kept, partial.retired], [['Spot.java', 'Scratch.java'], []]);
});

test('applySnapshot: replacing types also clears their duplicates from a starter Main.java', async () => {
  const { applySnapshot } = await import('../../src/prep/collect.js');
  const files = [{ name: 'Main.java', content: 'class Floor { }\n\npublic class Main { public static void main(String[] a) { new Floor(); } }\n' }];
  const r = applySnapshot([{ text: '// File: Floor.java\npublic class Floor { int n; }\n// File: Main.java\npublic class Main { public static void main(String[] a) { new Floor(); } }', language: 'java' }], files);
  assert.ok(!/class Floor/.test(r.files.find((f) => f.name === 'Main.java').content));
  assert.ok(r.files.some((f) => f.name === 'Floor.java'));
});
