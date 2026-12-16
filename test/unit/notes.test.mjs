import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeNotes, newNote, listNotes, sortNotes, exportOrder, noteForChat, mergeNotes, externalChange, createSaver, displayTitle, unusedImages, noteStats, statsLabel, isNoteImgKey, isImageDataUrl, formatNoteDate } from '../../src/prep/notes.js';

const note = (id, o = {}) => newNote({ id, now: 1000, ...o });

test('normalize drops damaged notes and repairs fields', () => {
  const n = normalizeNotes({ a: { title: 5, md: 'x', images: ['i1', 'bad id', 7], createdAt: 5, updatedAt: 9 }, b: 'nope', 'bad id': { md: '' }, c: null });
  assert.deepEqual(Object.keys(n), ['a']);
  assert.deepEqual(n.a, { id: 'a', chatKey: '', title: '', md: 'x', images: ['i1'], createdAt: 5, updatedAt: 9 });
  assert.deepEqual(normalizeNotes([1]), {});
});

test('sort and filter: newest first, by chat, by title or text', () => {
  const notes = normalizeNotes({
    a: note('a', { title: 'Heap', chatKey: 'c1', now: 100 }),
    b: note('b', { title: 'Graphs', md: 'dijkstra shortest path', chatKey: 'c2', now: 300 }),
    c: note('c', { title: 'Trees', chatKey: 'c1', now: 200 }),
  });
  assert.deepEqual(sortNotes(notes).map((n) => n.id), ['b', 'c', 'a']);
  assert.deepEqual(listNotes(notes, { chatKey: 'c1' }).map((n) => n.id), ['c', 'a']);
  assert.deepEqual(listNotes(notes, { query: 'DIJK' }).map((n) => n.id), ['b']);
  assert.equal(noteForChat(notes, 'c1').id, 'c');
  assert.equal(noteForChat(notes, ''), null);
  assert.deepEqual(exportOrder(notes).map((n) => n.id), ['a', 'c', 'b']);
});

test('50 notes sort and filter fast', () => {
  const notes = normalizeNotes(Object.fromEntries(Array.from({ length: 50 }, (_, i) => [`n${i}`, note(`n${i}`, { title: `Topic ${i}`, md: 'x'.repeat(5000), now: i + 1 })])));
  const t = performance.now();
  for (let i = 0; i < 20; i += 1) listNotes(notes, { query: 'topic 4' });
  assert.ok(performance.now() - t < 200);
});

test('merge: per id the newest updatedAt wins, ties go to the incoming side', () => {
  const cur = { a: note('a', { title: 'old', now: 10 }), b: note('b', { title: 'mine', now: 50 }) };
  const inc = { a: note('a', { title: 'new', now: 20 }), b: note('b', { title: 'theirs', now: 40 }), c: note('c', { now: 5 }) };
  const m = mergeNotes(cur, inc);
  assert.deepEqual([m.a.title, m.b.title, Object.keys(m).sort().join('')], ['new', 'mine', 'abc']);
  assert.equal(mergeNotes({ a: note('a', { title: 'x', now: 7 }) }, { a: note('a', { title: 'y', now: 7 }) }).a.title, 'y');
});

test('conflict decision', () => {
  const cur = note('a');
  const remote = (updatedAt) => ({ ...cur, updatedAt });
  const base = { cur, savedAt: 100, dirty: false, editing: false };
  assert.equal(externalChange({ ...base, cur: null, remote: remote(200) }), 'none');
  assert.equal(externalChange({ ...base, remote: remote(100) }), 'none', 'our own write coming back');
  assert.equal(externalChange({ ...base, remote: undefined }), 'keep');
  assert.equal(externalChange({ ...base, remote: remote(200) }), 'reload');
  assert.equal(externalChange({ ...base, remote: remote(200), dirty: true }), 'banner');
  assert.equal(externalChange({ ...base, remote: remote(200), editing: true }), 'banner');
});

test('titles, dates, keys, unused images', () => {
  assert.equal(displayTitle({ title: '  ', md: '## Heap sort\nx' }), 'Heap sort');
  assert.equal(displayTitle({ title: '', md: '' }), 'Untitled note');
  assert.match(formatNoteDate(new Date(2026, 11, 3).getTime()), /^3 Dec 2026$/);
  assert.ok(isNoteImgKey('ccpNoteImg:i1x') && !isNoteImgKey('ccpNoteImg:') && !isNoteImgKey('ccpNoteImg:a b') && !isNoteImgKey('ccpNotes'));
  assert.ok(isImageDataUrl('data:image/png;base64,AAAA') && !isImageDataUrl('data:text/html;base64,AAAA') && !isImageDataUrl(5));
  const notes = normalizeNotes({ a: note('a', { md: '![x](ccp-img:i1) ![y](ccp-img:i2)' }), b: note('b', { md: '![x](ccp-img:i2)' }) });
  assert.deepEqual(unusedImages(notes, ['i1', 'i2'], 'a'), ['i1']);
});

// A saver with a manual clock and a store whose writes can be made to fail.
function rig({ fail = false } = {}) {
  const timers = [];
  const log = { writes: [], status: [] };
  const state = { fail };
  const saver = createSaver({
    write: async (v) => (state.fail ? false : (log.writes.push(v), true)),
    onStatus: (s) => log.status.push(s),
    setTimer: (fn, ms) => timers.push({ fn, ms }) && timers.length,
    clearTimer: (id) => id && (timers[id - 1] = { fn: () => {}, ms: 0 }),
  });
  return { saver, log, state, fire: () => timers.forEach((t) => t.fn()) };
}

test('saver: waits 600 ms, writes only the newest value once', async () => {
  const { saver, log, fire } = rig();
  saver.change('a');
  saver.change('ab');
  assert.deepEqual(log.writes, []);
  assert.equal(saver.isPending(), true);
  fire();
  await saver.flush();
  assert.deepEqual(log.writes, ['ab']);
  assert.deepEqual(log.status, ['saving', 'saving', 'saved']);
  assert.equal(saver.isPending(), false);
});

test('saver: flush writes at once (blur, tab hidden, page hide) and nothing is written twice', async () => {
  const { saver, log, fire } = rig();
  saver.change('x');
  assert.equal(await saver.flush(), true);
  fire();
  await saver.flush();
  assert.deepEqual(log.writes, ['x']);
  assert.equal(await saver.flush(), true, 'nothing pending is fine');
});

test('saver: a failed write keeps the text, says failed, and Retry writes it', async () => {
  const { saver, log, state } = rig({ fail: true });
  saver.change('keep me');
  assert.equal(await saver.flush(), false);
  assert.equal(log.status.at(-1), 'failed');
  assert.equal(saver.isPending(), true);
  state.fail = false;
  assert.equal(await saver.retry(), true);
  assert.deepEqual(log.writes, ['keep me']);
  assert.equal(log.status.at(-1), 'saved');
});

test('saver: discard after a failed write drops the value, so flush (and leaving the note) succeeds', async () => {
  const { saver, log } = rig({ fail: true });
  saver.change('lost on purpose');
  assert.equal(await saver.flush(), false);
  saver.discard();
  assert.equal(saver.isPending(), false);
  assert.equal(await saver.flush(), true);
  assert.deepEqual(log.writes, []);
});

test('saver: text typed during a write is written next, newest last', async () => {
  const writes = [];
  let release;
  const saver = createSaver({ write: (v) =>
      new Promise((ok) => {
        release = () => {
          writes.push(v);
          ok(true);
        };
      }), setTimer: () => 0, clearTimer: () => {} });
  saver.change('one');
  const first = saver.flush();
  saver.change('two');
  release();
  await new Promise((r) => {
    setImmediate(r);
  });
  release();
  await first;
  assert.deepEqual(writes, ['one', 'two']);
});

test('saver: a write that throws counts as failed', async () => {
  const saver = createSaver({ write: async () => { throw new Error('context invalidated'); }, setTimer: () => 0, clearTimer: () => {} });
  saver.change('x');
  assert.equal(await saver.flush(), false);
});

test('storage split: a save writes the index (no text) and only that note text; join puts them back', async () => {
  const { notesIndex, joinNotes, noteWrite, bodyKeys, mergeNoteBody, isNoteBodyKey } = await import('../../src/prep/notes.js');
  const a = note('a', { md: 'alpha text' });
  const b = note('b', { md: 'beta text' });
  const w = noteWrite({ a, b }, { ...b, md: 'beta edited', updatedAt: 2000 });
  assert.deepEqual(Object.keys(w).sort(), ['ccpNote:b', 'ccpNotes']);
  assert.ok(!('md' in w.ccpNotes.a) && !('md' in w.ccpNotes.b), 'the index holds no text');
  assert.deepEqual(w['ccpNote:b'], { md: 'beta edited', updatedAt: 2000 });
  assert.deepEqual(bodyKeys(w.ccpNotes).sort(), ['ccpNote:a', 'ccpNote:b']);
  const joined = joinNotes(w.ccpNotes, { 'ccpNote:a': { md: 'alpha text' }, 'ccpNote:b': w['ccpNote:b'] });
  assert.equal(joined.a.md, 'alpha text');
  assert.equal(joined.b.md, 'beta edited');
  assert.equal(joinNotes({ c: { title: 'old', md: 'kept from an old index' } }, {}).c.md, 'kept from an old index');
  assert.equal(joinNotes(notesIndex({ a }), { 'ccpNote:a': 'not a body' }).a.md, '');
  assert.ok(isNoteBodyKey('ccpNote:a1') && !isNoteBodyKey('ccpNotes') && !isNoteBodyKey('ccpNote:a b'));
  assert.equal(mergeNoteBody({ md: 'new', updatedAt: 9 }, { md: 'old', updatedAt: 3 }).md, 'new');
  assert.equal(mergeNoteBody({ md: 'x', updatedAt: 3 }, { md: 'y', updatedAt: 3 }).md, 'y');
});

test('note stats count words, skip picture references and round the reading time', () => {
  assert.deepEqual(noteStats(''), { words: 0, minutes: 0 });
  assert.equal(noteStats('one two  three\nfour').words, 4);
  assert.equal(noteStats('# Title\n\n- point one\n\n![Pasted image](ccp-img:abc_1)\n⟦Adding image 2…⟧ end').words, 4);
  assert.deepEqual(noteStats('word '.repeat(412)), { words: 412, minutes: 2 });
  assert.equal(noteStats('hi').minutes, 1);
  assert.equal(statsLabel(noteStats('word '.repeat(412))), '412 words · 2 min read');
  assert.equal(statsLabel(noteStats('one')), '1 word · 1 min read');
  assert.equal(statsLabel(noteStats('![x](ccp-img:a)')), '');
});
