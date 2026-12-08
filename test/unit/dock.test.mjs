import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dockLayout } from '../../src/tools/dock.js';

const box = (left, top, width, height) => ({ left, top, width, height, right: left + width, bottom: top + height });
const launch = box(1774, 840, 210, 36);

test('no reply box, or one that is hidden: buttons stay in the corner, in one row', () => {
  for (const composer of [null, box(0, 0, 0, 0)]) {
    const d = dockLayout({ composer, launch, vw: 2000, vh: 900 });
    assert.deepEqual([d.lifted, d.dock, d.fabRight, d.fabBottom, d.rowLeft], [false, 16, 16 + 210 + 8, 16, 0]);
  }
  const alone = dockLayout({ composer: null, launch: null, vw: 2000, vh: 900 });
  assert.deepEqual([alone.fabRight, alone.fabBottom], [16, 16], 'workspace button hidden: the menu button takes the corner');
});

test('a narrow centred reply box does not reach the corner: nothing moves', () => {
  const d = dockLayout({ composer: box(640, 780, 720, 100), launch, vw: 2000, vh: 900 });
  assert.equal(d.lifted, false);
  assert.equal(d.suggestBottom, 62, 'a suggestion sits one line above the launcher row');
});

test('a full-width reply box: buttons sit on the line above it, side by side', () => {
  const composer = box(14, 770, 1962, 82); // the screenshot: reply box across the whole window
  const d = dockLayout({ composer, launch, vw: 2000, vh: 900 });
  assert.equal(d.lifted, true);
  assert.equal(d.dock, 900 - 770 + 8);
  assert.equal(d.fabBottom, d.dock, 'menu button on the same line as the workspace button');
  assert.equal(d.fabRight, 16 + 210 + 8, 'and to its left');
  assert.ok(d.dock > 900 - composer.top, 'both clear the top edge of the reply box');
  assert.equal(d.rowLeft, 2000 - 16 - (210 + 8 + 38));
  assert.equal(d.suggestBottom, d.dock + 46);
});

test('workspace button hidden (panel open): the menu button takes the right edge', () => {
  const d = dockLayout({ composer: box(14, 770, 1962, 82), launch: null, vw: 2000, vh: 900 });
  assert.equal(d.fabRight, 16);
  assert.equal(d.rowLeft, 2000 - 16 - 38);
});

test('the centred reply box of a new chat is left alone even when wide', () => {
  const d = dockLayout({ composer: box(14, 300, 1962, 120), launch, vw: 2000, vh: 900 });
  assert.equal(d.lifted, false);
});

test('a reply box that grows as you type pushes the buttons up with it', () => {
  const short = dockLayout({ composer: box(14, 770, 1962, 82), launch, vw: 2000, vh: 900 });
  const tall = dockLayout({ composer: box(14, 600, 1962, 252), launch, vw: 2000, vh: 900 });
  assert.equal(tall.dock - short.dock, 170);
});
