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

test('applySnapshot: your helper used only through another kept class stays, and so does a test of the program', async () => {
  const { applySnapshot } = await import('../../src/prep/collect.js');
  const files = [
    { name: 'Fees.java', content: 'public class Fees { static long of(int h) { return Rates.HOURLY * h; } }' },
    { name: 'Rates.java', content: 'public class Rates { static final long HOURLY = 50; }' },
    { name: 'LotTest.java', content: 'public class LotTest { public static void main(String[] a) { new Lot(); } }' },
    { name: 'BankAccount.java', content: 'public class BankAccount { long balance; }' },
  ];
  const reply = [{ text: 'public class Lot { long pay(int h) { return Fees.of(h); } }\n\npublic class Main { public static void main(String[] a) { new Lot(); } }', language: 'java' }];
  const r = applySnapshot(reply, files);
  assert.deepEqual([r.kept, r.retired.map((f) => f.name)], [['Fees.java', 'Rates.java', 'LotTest.java'], ['BankAccount.java']]);
});

test('snapshotPrompt: asks for what the chat is building now, all of it so far, named; sends your own classes; old requests still recognised', async () => {
  const { snapshotPrompt, isSnapshotRequest, SNAPSHOT_PROMPT } = await import('../../src/prep/collect.js');
  const p = snapshotPrompt({ own: [{ name: 'Fees.java', content: 'class Fees {}' }] });
  assert.match(p, /^Give me the complete, up-to-date code for the exercise we are working on now, merged with/);
  assert.ok(!/\("/.test(p.split('\n')[0]), 'not tied to the workspace title: it goes stale as the chat moves on');
  assert.match(p, /the latest class or design we have been building together/);
  assert.match(p, /everything we built for it so far, every step and not only the latest change/);
  assert.match(p, /`\/\/ Exercise: <short name of this exercise>`/);
  assert.match(p, /including the ones I wrote and any it uses from earlier in this conversation; leave out classes of other exercises/);
  assert.match(p, /Fees\.java:\n```java\nclass Fees \{\}\n```/);
  const big = snapshotPrompt({ own: [{ name: 'Huge.java', content: 'x'.repeat(13000) }] });
  assert.match(big, /not shown, too long\): Huge\.java/);
  assert.ok(!big.includes('x'.repeat(100)));
  const all = snapshotPrompt({ scope: 'all' });
  assert.match(all, /every exercise in this conversation so far, each exercise kept separate/);
  assert.match(all, /`\/\/ Exercise: <short name>` and `\/\/ File: Name\.java`/);
  for (const t of [p, all, SNAPSHOT_PROMPT, 'Give me the complete, up-to-date code for everything we have built so far in this conversation, merged…'])
    assert.ok(isSnapshotRequest(`  ${t}`), t.slice(0, 80));
  assert.ok(!isSnapshotRequest('Give me a hint for the parking lot'));
});

test('groupByExercise + pickExercise: an all-exercises reply splits by its Exercise lines; the open exercise is found', async () => {
  const { groupByExercise, pickExercise } = await import('../../src/prep/collect.js');
  const reply = [
    { text: '// Exercise: Bank account\n// File: Account.java\npublic class Account { long b; }', language: 'java' },
    { text: '// File: Main.java\npublic class Main { public static void main(String[] a) { new Account(); } }', language: 'java' },
    { text: '// Exercise: Parking lot\n// File: Lot.java\npublic class Lot { }\n\n// Exercise: Parking lot\n// File: Main.java\npublic class Main { public static void main(String[] a) { new Lot(); } }', language: 'java' },
    { text: '{"oop": {"level": "ok"}}', language: 'mastery' },
  ];
  const g = groupByExercise(reply);
  assert.deepEqual(g.map((x) => [x.title, x.blocks.length]), [['Bank account', 2], ['Parking lot', 2]]);
  assert.ok(!g[1].blocks[0].text.includes('Exercise:'));
  assert.equal(pickExercise(g, { title: 'Exercise 2: Parking lot' }), 1);
  assert.equal(pickExercise(g, { title: 'Design a parking lot system' }), 1, 'one title inside the other');
  assert.equal(pickExercise(g, { files: [{ name: 'Account.java' }, { name: 'Main.java' }] }), 0);
  assert.equal(pickExercise(g, { files: [{ name: 'Main.java' }] }), -1, 'only Main in common: no match, the open exercise is left alone');
  assert.equal(pickExercise(g, {}), -1);
  assert.deepEqual(groupByExercise([{ text: 'public class A {}', language: 'java' }]), []);
});

test('matchSaved: a saved exercise is updated only on the same title or shared classes, never on a title inside another', async () => {
  const { groupByExercise, matchSaved } = await import('../../src/prep/collect.js');
  const [cache] = groupByExercise([{ text: '// Exercise: Cache\n// File: Cache.java\npublic class Cache { }', language: 'java' }]);
  assert.equal(matchSaved(cache, [{ title: 'LRU Cache', files: [] }]), -1);
  assert.equal(matchSaved(cache, [{ title: 'LRU Cache', files: [] }, { title: 'Exercise 4: cache', files: [] }]), 1);
  assert.equal(matchSaved(cache, [{ title: 'Something else', files: [{ name: 'Cache.java' }] }]), 0);
  // a starter kept as one Main.java holding the classes still counts them
  assert.equal(matchSaved(cache, [{ title: 'Other', files: [{ name: 'Main.java', content: 'class Cache { }\npublic class Main { public static void main(String[] a) {} }' }] }]), 0);
});

test('placeCurrent: "this exercise" loads into the open one when it is the same (grown) exercise, else it gets its own', async () => {
  const { placeCurrent, exerciseTitle } = await import('../../src/prep/collect.js');
  const java = (text) => ({ text, language: 'java' });
  const lot = [
    java('// Exercise: Parking lot\n// File: ParkingLot.java\npublic class ParkingLot { Floor f; Ticket t; }'),
    java('// File: Floor.java\npublic class Floor { }'),
    java('// File: Ticket.java\npublic class Ticket { }'),
    java('// File: Main.java\npublic class Main { public static void main(String[] a) { new ParkingLot(); } }'),
  ];
  const open = { title: 'Exercise 2: Design a parking lot', files: [{ name: 'Main.java', content: 'class ParkingLot { }\nclass Floor { }\npublic class Main { }' }] };
  assert.equal(exerciseTitle(lot), 'Parking lot');
  assert.deepEqual(placeCurrent(lot, open), { title: 'Parking lot', here: true }, 'same title');
  // the lesson heading differs, but the reply still holds the open classes (and grew Ticket): same exercise
  assert.equal(placeCurrent(lot, { ...open, title: 'Lesson 3: Composition' }).here, true);
  // the chat moved on to another exercise: the open one is left alone
  const cache = [java('// Exercise: LRU cache\n// File: LruCache.java\npublic class LruCache { Node n; }'), java('// File: Node.java\nclass Node { }')];
  assert.deepEqual(placeCurrent(cache, open), { title: 'LRU cache', here: false });
  // one incidental shared class (Node) out of three is not the same exercise
  const list = { title: 'Linked list', files: [{ name: 'Node.java', content: 'class Node { }' }, { name: 'MyList.java', content: 'class MyList { }' }, { name: 'Iter.java', content: 'class Iter { }' }] };
  assert.equal(placeCurrent(cache, list).here, false);
  // nothing of its own open yet (only Main), or no name from Claude: load here
  assert.equal(placeCurrent(cache, { title: 'Exercise 1', files: [{ name: 'Main.java', content: 'public class Main { }' }] }).here, true);
  assert.deepEqual(placeCurrent([java('public class LruCache { }')], open), { title: '', here: true });
});

import { markdownCodeBlocks, messageBlocks, collectExchange, collectProblem, javaTypeCount, masteryText, snapshotPrompt, snapshotScope, mentionsSnapshotRequest } from '../../src/prep/collect.js';

const FENCE = '```';
const ANSWER = [
  '// Exercise: Shapes',
  'Here you go.',
  `${FENCE}java`,
  '// File: Shape.java',
  'public interface Shape { double area(); }',
  FENCE,
  '',
  `  ${FENCE}java title=Circle.java`,
  '  // File: Circle.java',
  '  public class Circle implements Shape {',
  '      public double area() { return 3; }',
  '  }',
  `  ${FENCE}`,
  `${FENCE}mastery`,
  '{"interfaces": {"level": "ok", "why": "x"}}',
  FENCE,
].join('\n');

test('markdownCodeBlocks: fences with languages, indented fences, and a fence left open by a cut-off reply', () => {
  const b = markdownCodeBlocks(ANSWER);
  assert.deepEqual(b.map((x) => x.language), ['java', 'java', 'mastery']);
  assert.match(b[1].text, /^\/\/ File: Circle\.java\npublic class Circle/);
  assert.equal(javaTypeCount(b), 2);
  assert.match(masteryText(b), /"level"/);
  const cut = markdownCodeBlocks(`${FENCE}java\npublic class A { }\npublic class B {\n  int x;`);
  assert.equal(cut.length, 1);
  assert.equal(javaTypeCount(cut), 1); // A is complete, B was cut off
});

test('messageBlocks: thinking is skipped; files Claude made with tools count; the code in the text wins', () => {
  const msg = {
    sender: 'assistant',
    content: [
      { type: 'thinking', thinking: `${FENCE}java\npublic class Draft { }\n${FENCE}` },
      { type: 'tool_use', name: 'create_file', input: { path: '/mnt/user-data/outputs/Stack.java', file_text: 'public class Stack { int n; }' } },
      { type: 'tool_use', name: 'str_replace', input: { path: '/mnt/user-data/outputs/Stack.java', old_str: 'int n;', new_str: 'int n; void push() { n++; }' } },
      { type: 'tool_use', name: 'bash_tool', input: { command: "cd /tmp && cat > Main.java << 'EOF'\npublic class Main {\n  public static void main(String[] a) { new Stack().push(); }\n}\nEOF\njavac *.java" } },
      { type: 'tool_use', name: 'artifacts', input: { command: 'create', id: 'q', type: 'application/vnd.ant.code', language: 'java', title: 'Queue', content: 'class Queue { }' } },
      { type: 'tool_result', content: [{ type: 'text', text: 'ok' }] },
      { type: 'text', text: 'Done: Stack.java, Main.java.' },
    ],
  };
  const b = messageBlocks(msg);
  const names = b.flatMap((x) => (x.language === 'java' ? [x.text.match(/class (\w+)/)?.[1]] : []));
  assert.deepEqual(names, ['Stack', 'Main', 'Queue']);
  assert.match(b[0].text, /void push\(\)/); // the edit was applied
  assert.ok(!b.some((x) => /Draft/.test(x.text)), 'code from thinking was taken');
  // an inline artifact in older replies, and a reply that is plain text only
  assert.equal(javaTypeCount(messageBlocks({ text: '<antArtifact identifier="a" type="application/vnd.ant.code" language="java" title="Main.java">public class Main { }</antArtifact>' })), 1);
  assert.equal(messageBlocks({ content: [{ type: 'text', text: 'Which exercise do you mean?' }] }).length, 0);
});

test('collectExchange: the newest Collect request on the current branch, also when it was pasted as a card', () => {
  const ask = snapshotPrompt();
  const conv = {
    current_leaf_message_uuid: 'a2',
    chat_messages: [
      { uuid: 'h1', parent_message_uuid: '00000000-0000-4000-8000-000000000000', sender: 'human', content: [{ type: 'text', text: ask }], created_at: '2026-12-13T10:00:00Z' },
      { uuid: 'a1', parent_message_uuid: 'h1', sender: 'assistant', content: [{ type: 'text', text: `${FENCE}java\nclass Old { }\n${FENCE}` }] },
      // the request again, as a pasted-text attachment with no text of its own
      { uuid: 'h2', parent_message_uuid: 'a1', sender: 'human', content: [{ type: 'text', text: '' }], attachments: [{ file_name: 'paste.txt', extracted_content: ask }], created_at: '2026-12-13T11:00:00Z' },
      { uuid: 'a2x', parent_message_uuid: 'h2', sender: 'assistant', content: [{ type: 'text', text: `${FENCE}java\nclass Retried { }\n${FENCE}` }] }, // another branch
      { uuid: 'a2', parent_message_uuid: 'h2', sender: 'assistant', content: [{ type: 'text', text: ANSWER }], stop_reason: 'end_turn' },
    ],
  };
  const x = collectExchange(conv);
  assert.equal(x.scope, 'current');
  assert.equal(x.at, Date.parse('2026-12-13T11:00:00Z'));
  assert.equal(x.reply.length, 1);
  assert.equal(javaTypeCount(x.blocks), 2);
  assert.equal(x.truncated, false);
  // the answer is not saved yet
  conv.current_leaf_message_uuid = 'h2';
  assert.deepEqual(collectExchange(conv).reply, []);
  // a chat with no Collect request
  assert.equal(collectExchange({ chat_messages: [{ uuid: 'z', sender: 'human', text: 'hello' }] }), null);
  assert.equal(snapshotScope(snapshotPrompt({ scope: 'all' })), 'all');
  assert.equal(snapshotScope('hello'), null);
  assert.ok(mentionsSnapshotRequest(`Pasted text\n${ask.slice(0, 120)}`));
});

test('collectProblem: says plainly why a finished reply gave nothing to load', () => {
  assert.equal(collectProblem(markdownCodeBlocks(ANSWER)), '');
  assert.match(collectProblem([], { text: 'I created Main.java and Shape.java for you.' }), /named the Java files but did not write their code/);
  assert.match(collectProblem([]), /no code/);
  assert.match(collectProblem([{ text: '{"a": {"level": "ok"}}', language: 'mastery' }, { text: 'ls -la', language: 'bash' }]), /1 code block \(bash\) but no complete Java class/);
  assert.match(collectProblem([{ text: 'public class A {', language: 'java' }], { truncated: true }), /cut off/);
});
