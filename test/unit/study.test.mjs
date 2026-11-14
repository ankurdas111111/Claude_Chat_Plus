import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LENSES, studyNotesMarkdown, ankiCsv, csvField } from '../../src/prep/study.js';

test('every lens has a short label and a question aimed at Java / LLD learning', () => {
  assert.ok(LENSES.length >= 5);
  for (const l of LENSES) {
    assert.ok(l.label.length <= 16, l.label);
    assert.ok(l.question.length > 20, l.id);
  }
  const q = (id) => LENSES.find((l) => l.id === id).question;
  assert.match(q('java'), /Java/);
  assert.match(q('lld'), /design|LLD/i);
  assert.equal(new Set(LENSES.map((l) => l.id)).size, LENSES.length);
});

const passages = [
  { kind: 'passage', title: 'Parking lot LLD', snippet: 'Prefer composition over inheritance when behaviour varies at runtime.', note: 'Strategy for pricing', at: Date.UTC(2026, 9, 27) },
  { kind: 'passage', title: 'Generics', snippet: 'List<? extends Number> is read-only for adds.', note: '', at: Date.UTC(2026, 9, 26) },
];
const mistakes = [
  { title: 'Made the pricing field public', principle: 'Encapsulate strategies behind private final fields.', question: 'Why should PricingStrategy be private final?', what: 'public PricingStrategy pricing;', topic: 'Encapsulation' },
  { title: 'Only a title', principle: '', question: '', what: '', topic: '' },
];

test('study notes: passages grouped by chat, then mistakes, with notes kept', () => {
  const md = studyNotesMarkdown({ passages, mistakes, at: new Date(Date.UTC(2026, 9, 28)) });
  assert.match(md, /^# Study notes/);
  assert.match(md, /## Parking lot LLD\n\n> Prefer composition over inheritance/);
  assert.match(md, /\*\*Note:\*\* Strategy for pricing/);
  assert.match(md, /## Mistakes to remember/);
  assert.match(md, /### Made the pricing field public\n/);
  assert.match(md, /Encapsulate strategies/);
  assert.ok(md.indexOf('Parking lot') < md.indexOf('Mistakes to remember'));
});

test('study notes with nothing saved says so', () => {
  assert.match(studyNotesMarkdown({ passages: [], mistakes: [] }), /Nothing saved yet/);
});

test('csvField quotes commas, quotes and newlines (RFC 4180)', () => {
  assert.equal(csvField('plain'), 'plain');
  assert.equal(csvField('a,b'), '"a,b"');
  assert.equal(csvField('say "hi"'), '"say ""hi"""');
  assert.equal(csvField('two\nlines'), '"two\nlines"');
});

test('anki csv: one card per mistake with a question and per passage; tags have no spaces', () => {
  const rows = ankiCsv({ passages, mistakes }).trim().split(/\r\n/);
  assert.equal(rows[0], '#separator:comma');
  assert.equal(rows[1], '#html:false');
  assert.equal(rows[2], '#tags column:3');
  const cards = rows.slice(3);
  assert.equal(cards.length, 3, cards.join('\n'));
  assert.ok(cards[0].startsWith('Why should PricingStrategy be private final?,'));
  assert.match(cards[0], /,claude-chat-plus mistake Encapsulation$/);
  assert.match(cards[1], /^Strategy for pricing,/);
  assert.match(cards[2], /^Explain: List<\? extends Number>/);
  assert.match(cards[1], /Parking_lot_LLD$/);
});
