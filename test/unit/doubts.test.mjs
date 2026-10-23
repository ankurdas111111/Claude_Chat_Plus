import { test } from 'node:test';
import assert from 'node:assert/strict';
import { doubtMessage } from '../../src/prep/doubt-message.js';

test('first doubt introduces the doubts chat; later ones are just the quote and question', () => {
  const first = doubtMessage({ quote: 'A sliding window keeps a range\nover an array', question: 'why not recompute?', lessonTitle: 'Arrays', first: true });
  assert.match(first, /^This is my doubts chat\. I'm studying "Arrays"/);
  assert.match(first, /From my lesson:\n> A sliding window keeps a range\n> over an array\n\nMy doubt: why not recompute\?$/);
  const next = doubtMessage({ quote: '', question: '', lessonTitle: 'Arrays', first: false });
  assert.equal(next, 'My doubt: Explain this simply, with a small example.');
});
