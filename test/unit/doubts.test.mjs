import { test } from 'node:test';
import assert from 'node:assert/strict';
import { doubtMessage } from '../../src/prep/doubt-message.js';
import { openState, showState } from '../../src/prep/doubt-window.js';

test('the doubts chat opens full size in its own window: full screen beside a full-screen lesson, else maximised', () => {
  assert.equal(openState('fullscreen'), 'fullscreen');
  assert.equal(openState('maximized'), 'maximized');
  assert.equal(openState('normal'), 'maximized');
  assert.equal(openState('minimized'), 'maximized');
  assert.equal(openState(undefined), 'maximized'); // the lesson window is gone
});

test('switching brings a chat forward full size: never minimised or part-width, and a full-size window is left alone', () => {
  assert.equal(showState('maximized', 'maximized'), null);
  assert.equal(showState('fullscreen', 'normal'), null);
  assert.equal(showState('normal', 'maximized'), 'maximized'); // still narrow from the old split-screen layout
  assert.equal(showState('minimized', 'maximized'), 'maximized');
  assert.equal(showState('normal', 'fullscreen'), 'fullscreen');
  assert.equal(showState('minimized', undefined), 'maximized');
});

test('first doubt introduces the doubts chat; later ones are just the quote and question', () => {
  const first = doubtMessage({ quote: 'A sliding window keeps a range\nover an array', question: 'why not recompute?', lessonTitle: 'Arrays', first: true });
  assert.match(first, /^This is my doubts chat\. I'm studying "Arrays"/);
  assert.match(first, /From my lesson:\n> A sliding window keeps a range\n> over an array\n\nMy doubt: why not recompute\?$/);
  const next = doubtMessage({ quote: '', question: '', lessonTitle: 'Arrays', first: false });
  assert.equal(next, 'My doubt: Explain this simply, with a small example.');
});
