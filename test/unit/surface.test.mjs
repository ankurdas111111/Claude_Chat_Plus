import test from 'node:test';
import assert from 'node:assert/strict';
import { rgbOf, nearColor, inPalette } from '../../src/tools/surface.js';
import { PALETTES } from '../../src/tools/look.js';

test('rgbOf reads rgb(), rgba(), color(srgb) and hex', () => {
  assert.deepEqual(rgbOf('rgb(28, 24, 20)'), [28, 24, 20, 1]);
  assert.deepEqual(rgbOf('rgba(0, 0, 0, 0)'), [0, 0, 0, 0]);
  const srgb = rgbOf('color(srgb 0.0980392 0.0980392 0.0980392)');
  assert.ok(nearColor(srgb, [25, 25, 25, 1], 0.5));
  assert.deepEqual(rgbOf('#1c1814'), [28, 24, 20, 1]);
  assert.equal(rgbOf('oklch(0.2 0 0)'), null);
});

test('inPalette: palette colours and see-through pass; claude.ai grey under Night does not', () => {
  const night = PALETTES.night.c;
  assert.equal(inPalette(night.bg0, 'night'), true);
  assert.equal(inPalette('rgba(0, 0, 0, 0)', 'night'), true);
  assert.equal(inPalette('transparent', 'night'), true);
  // The live report of 04-Dec-2026: Firefox gave the reading area as this grey with Night on.
  assert.equal(inPalette('color(srgb 0.0980392 0.0980392 0.0980392)', 'night'), false);
  assert.equal(inPalette('rgb(250, 249, 245)', 'claude'), true);
});
