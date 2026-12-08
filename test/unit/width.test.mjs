import test from 'node:test';
import assert from 'node:assert/strict';
import { freeWidth, targetWidth, planWidth, planFill, verdict, widthNotice, widthRow, GUTTER_PAD, STALE_MS } from '../../src/tools/width.js';
import { lookWidthCss } from '../../src/tools/look.js';

const e = (w, extra = {}) => ({ w, padX: 0, skip: false, stop: false, ...extra });

test('nested wrappers narrower than the free width are all released', () => {
  const chain = [e(700), e(720), e(760), e(1280)];
  assert.deepEqual(planWidth(chain, 1280).map((x) => x.i), [0, 1, 2]);
});

test('already-wide columns plan nothing', () => {
  assert.deepEqual(planWidth([e(1279), e(1280)], 1280), []);
});

test('flex row with a side panel: free width excludes the panel, the column is not squeezed further', () => {
  const free = freeWidth([{ parent: 1280, side: 0 }, { parent: 1280, side: 420 }], 1280);
  assert.equal(free, 860);
  assert.deepEqual(planWidth([e(700), e(860), e(1280)], free).map((x) => x.i), [0]);
});

test('sidebar and panel together: the narrowest sided row wins', () => {
  assert.equal(freeWidth([{ parent: 1920, side: 280 }, { parent: 1640, side: 420 }]), 1220);
});

test('grid track: an item narrower than the free width is released like any other wrapper', () => {
  assert.deepEqual(planWidth([e(760, { grid: true }), e(1280)], 1280).map((x) => x.kind), ['item']);
});

test('free width is clamped to the viewport', () => {
  assert.equal(freeWidth([{ parent: 2000, side: 0 }], 1280), 1280);
});

test('fixed, absolute and host ancestors stop the walk; nav and composer wrappers are skipped', () => {
  const chain = [e(600), e(700, { skip: true }), e(800), e(900, { stop: true }), e(1000)];
  assert.deepEqual(planWidth(chain, 1280).map((x) => x.i), [0, 2]);
});

test('fill pass: still-short wrappers and gutters get their own kind', () => {
  const chain = [e(900), e(1280, { padX: GUTTER_PAD + 24 }), e(1280)];
  assert.deepEqual(planFill(chain, 1280), [{ i: 0, kind: 'fill' }, { i: 1, kind: 'pad' }]);
});

test('target: full width is the free width, a fixed width never exceeds it', () => {
  assert.equal(targetWidth(1280, { fullWidth: true, lineWidth: 900 }), 1280);
  assert.equal(targetWidth(1280, { fullWidth: false, lineWidth: 900 }), 900);
  assert.equal(targetWidth(700, { fullWidth: false, lineWidth: 900 }), 700);
});

test('verdict: near the target passes; a fixed width must not overshoot', () => {
  assert.equal(verdict(1250, 1280).ok, true);
  assert.equal(verdict(760, 1280).ok, false);
  assert.equal(verdict(1280, 900, true).ok, false);
  assert.equal(verdict(1100, 1100, true).ok, true);
});

test('popup notice only when Full width is on and the page reported failure', () => {
  assert.match(widthNotice({ ok: false }, true), /^Could not widen this page\./);
  assert.equal(widthNotice({ ok: false }, false), '');
  assert.equal(widthNotice({ ok: true }, true), '');
  assert.equal(widthNotice(null, true), '');
});

test('popup notice ignores a Line width state and a measurement that is too old', () => {
  const now = 1_000_000;
  assert.equal(widthNotice({ ok: false, mode: 'line', at: now }, true, now), '');
  assert.match(widthNotice({ ok: false, mode: 'full', at: now - STALE_MS }, true, now), /^Could not widen/);
  assert.equal(widthNotice({ ok: false, mode: 'full', at: now - STALE_MS - 1 }, true, now), '');
});

test('Check this page row: ok, failed with blockers, not measured', () => {
  assert.deepEqual(widthRow({ ok: true, mode: 'full', column: 1240, free: 1280, target: 1280 }), { ok: true, detail: 'column 1240px of 1280px free (full width)' });
  const bad = widthRow({ ok: false, mode: 'full', column: 760, free: 1280, target: 1280, blockers: ['div.x w=760'] });
  assert.equal(bad.ok, false);
  assert.match(bad.detail, /Could not widen this page\. Blockers: div\.x/);
  assert.equal(widthRow(null).ok, null);
});

test('lookWidthCss: full width releases, a fixed width caps, markers are separate attributes', () => {
  assert.match(lookWidthCss({ fullWidth: true, lineWidth: 900 }), /\[data-cx-wide\] \{ max-width: none !important/);
  const fixed = lookWidthCss({ fullWidth: false, lineWidth: 1100 });
  assert.match(fixed, /\[data-cx-line\] \{ max-width: 1100px !important/);
  assert.doesNotMatch(fixed, /data-cx-wide/);
});
