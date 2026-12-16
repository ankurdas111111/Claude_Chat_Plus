import { test } from 'node:test';
import assert from 'node:assert/strict';
import { keyText, pushHistory, secondsText } from '../../src/tools/ux.js';

test('key caps name the modifier for the platform and join with +', () => {
  assert.match(keyText('Mod', 'Enter'), /^(Ctrl|⌘)\+Enter$/);
  assert.equal(keyText('Alt', 'Shift', '1'), 'Alt+Shift+1');
});

test('run history keeps the newest five and never mutates its input', () => {
  let list = [];
  const first = list;
  for (let i = 1; i <= 7; i += 1) list = pushHistory(list, i);
  assert.deepEqual(list, [7, 6, 5, 4, 3]);
  assert.deepEqual(first, []);
  assert.equal(secondsText(3), '3 s');
});
