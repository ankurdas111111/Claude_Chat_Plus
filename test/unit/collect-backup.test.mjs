import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planBackups, addReference, nextReferenceName, MAX_SIBLINGS } from '../../src/prep/collect-backup.js';

test('planBackups: Claude\'s own previous output is not backed up', () => {
  const files = [{ name: 'A.java', content: 'class A { /* v2 */ }\n' }];
  assert.deepEqual(planBackups({ files, synced: { 'A.java': 'class A { /* v2 */ }' }, incoming: ['A.java'] }), []);
});

test('planBackups: an edited or never-synced file is backed up', () => {
  const files = [
    { name: 'A.java', content: 'class A { /* mine */ }' },
    { name: 'B.java', content: 'class B {}' },
    { name: 'C.java', content: 'class C {}' },
  ];
  const got = planBackups({ files, synced: { 'A.java': 'class A {}' }, incoming: [{ name: 'A.java' }, 'B.java'] });
  assert.deepEqual(got.map((x) => x.name), ['A.java', 'B.java']); // C is not being replaced
  assert.equal(got[0].content, 'class A { /* mine */ }');
});

test('planBackups: line endings and trailing spaces do not count as an edit', () => {
  const files = [{ name: 'A.java', content: 'class A {  \r\n}\r\n' }];
  assert.deepEqual(planBackups({ files, synced: { 'A.java': 'class A {\n}' }, incoming: ['A.java'] }), []);
});

test('nextReferenceName numbers siblings', () => {
  assert.equal(nextReferenceName([], 'X.java', 'before Collect'), 'X (before Collect).java');
  assert.equal(nextReferenceName(['X (before Collect).java'], 'X.java', 'before Collect'), 'X (before Collect 2).java');
  assert.equal(nextReferenceName(['X (before Collect).java', 'X (before Collect 2).java'], 'X', 'before Collect'), 'X (before Collect 3).java');
  assert.equal(nextReferenceName(['Y (before Collect).java'], 'X.java', 'before Collect'), 'X (before Collect).java');
});

test('addReference: identical content is skipped, different content gets a numbered sibling', () => {
  let r = addReference([], 'X.java', 'before Collect', 'v1');
  assert.equal(r.kept, 'X (before Collect).java');
  const same = addReference(r.references, 'X.java', 'before Collect', 'v1\n');
  assert.equal(same.kept, null);
  assert.equal(same.references.length, 1);
  r = addReference(r.references, 'X.java', 'before Collect', 'v2');
  assert.equal(r.kept, 'X (before Collect 2).java');
  assert.equal(r.references[0].content, 'v1'); // the first backup is untouched
});

test('addReference: keeps at most 3 per file, dropping the oldest', () => {
  let refs = [{ name: 'Other.txt', content: 'keep', kind: 'reference' }];
  for (const v of ['v1', 'v2', 'v3', 'v4', 'v5']) refs = addReference(refs, 'X.java', 'before Collect', v).references;
  const mine = refs.filter((r) => r.name.startsWith('X ('));
  assert.equal(mine.length, MAX_SIBLINGS);
  assert.deepEqual(mine.map((r) => r.content), ['v3', 'v4', 'v5']);
  assert.ok(refs.some((r) => r.name === 'Other.txt'));
  // The next name keeps counting up instead of reusing a dropped one.
  assert.equal(nextReferenceName(refs.map((r) => r.name), 'X.java', 'before Collect'), 'X (before Collect 6).java');
});

test('two Collects: the user\'s unsent v1 survives Claude v2 and v3', () => {
  // Project state as the workspace keeps it.
  const project = { files: [{ name: 'X.java', content: 'v1 (user edit)' }], synced: {}, references: [] };
  const collect = (claude) => {
    const plan = planBackups({ files: project.files, synced: project.synced, incoming: ['X.java'] });
    for (const b of plan) project.references = addReference(project.references, b.name, 'before Collect', b.content).references;
    project.files = [{ name: 'X.java', content: claude }];
    project.synced = { 'X.java': claude };
  };
  collect('v2 (Claude)');
  collect('v3 (Claude)');
  assert.equal(project.files[0].content, 'v3 (Claude)');
  assert.equal(project.references.length, 1);
  assert.equal(project.references[0].name, 'X (before Collect).java');
  assert.equal(project.references[0].content, 'v1 (user edit)');
  // A new edit of Claude's v3, then Collect again: backed up as a numbered sibling, v1 still there.
  project.files = [{ name: 'X.java', content: 'v3 + my change' }];
  collect('v4 (Claude)');
  assert.deepEqual(project.references.map((r) => r.content), ['v1 (user edit)', 'v3 + my change']);
  assert.equal(project.references[1].name, 'X (before Collect 2).java');
});
