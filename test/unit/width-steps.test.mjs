import test from 'node:test';
import assert from 'node:assert/strict';
import { WIDTH_STEPS, widthStep, widthPrefs, widthStepBy, stepFontSize, LOOK_PRESETS, READING_CLAMPS } from '../../src/tools/look.js';

test('widthStep: full wins, a step width names its step, anything else is custom', () => {
  assert.equal(widthStep({}), 'full');
  assert.equal(widthStep({ fullWidth: true, lineWidth: 760 }), 'full');
  assert.equal(widthStep({ fullWidth: false, lineWidth: 760 }), 'narrow');
  assert.equal(widthStep({ fullWidth: false }), 'medium');
  assert.equal(widthStep({ fullWidth: false, lineWidth: 1100 }), 'wide');
  assert.equal(widthStep({ fullWidth: false, lineWidth: 1000 }), 'custom');
});

test('widthPrefs: round-trips every step; custom keeps the saved width', () => {
  for (const s of WIDTH_STEPS) assert.equal(widthStep(widthPrefs(s.id)), s.id);
  assert.deepEqual(widthPrefs('custom'), { fullWidth: false });
  assert.deepEqual(widthPrefs('full'), { fullWidth: true });
});

test('widthStepBy: one step wider or narrower, stopping at Full and Narrow', () => {
  assert.equal(widthStepBy({ fullWidth: false, lineWidth: 760 }, 1), 'medium');
  assert.equal(widthStepBy({ fullWidth: false, lineWidth: 1100 }, 1), 'full');
  assert.equal(widthStepBy({ fullWidth: true }, 1), 'full');
  assert.equal(widthStepBy({ fullWidth: true }, -1), 'wide');
  assert.equal(widthStepBy({ fullWidth: false, lineWidth: 760 }, -1), 'narrow');
});

test('widthStepBy: from a custom width, the nearest step in that direction', () => {
  assert.equal(widthStepBy({ fullWidth: false, lineWidth: 1000 }, 1), 'wide');
  assert.equal(widthStepBy({ fullWidth: false, lineWidth: 1000 }, -1), 'medium');
  assert.equal(widthStepBy({ fullWidth: false, lineWidth: 1500 }, 1), 'full');
  assert.equal(widthStepBy({ fullWidth: false, lineWidth: 1500 }, -1), 'wide');
  assert.equal(widthStepBy({ fullWidth: false, lineWidth: 600 }, -1), 'narrow');
  assert.equal(widthStepBy({ fullWidth: false, lineWidth: 600 }, 1), 'narrow');
});

test('stepFontSize: one pixel at a time, inside the allowed range', () => {
  assert.equal(stepFontSize({ fontSize: 17 }, 1), 18);
  assert.equal(stepFontSize({}, -1), 16);
  assert.equal(stepFontSize({ fontSize: READING_CLAMPS.fontSize[1] }, 1), READING_CLAMPS.fontSize[1]);
  assert.equal(stepFontSize({ fontSize: READING_CLAMPS.fontSize[0] }, -1), READING_CLAMPS.fontSize[0]);
});

test('every Quick look lands on a named width step, never on Custom', () => {
  for (const q of LOOK_PRESETS) assert.notEqual(widthStep(q.prefs), 'custom', q.id);
});
