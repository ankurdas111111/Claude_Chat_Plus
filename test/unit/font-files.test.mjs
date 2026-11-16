import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { FONT_FILES, READING_FONT_FAMILY, CODE_FONT_FAMILY, neededFamilies, filesFor } from '../../src/prep/font-files.js';
import { READING_FONTS, CODE_FONTS } from '../../src/tools/look.js';

const fontsDir = new URL('../../static/fonts/', import.meta.url);

test('every listed font file is packaged, latin woff2, with a licence per family', () => {
  for (const [family, faces] of Object.entries(FONT_FILES)) {
    assert.ok(family.startsWith('CCP '), family);
    assert.ok(faces.some((f) => f.weight === '400' && f.style === 'normal') && faces.some((f) => f.weight === '700'), `${family} needs regular and bold`);
    for (const { file, weight, style } of faces) {
      assert.match(file, /-latin-(400|700)-(normal|italic)\.woff2$/);
      assert.ok(['400', '700'].includes(weight) && ['normal', 'italic'].includes(style));
      const buf = fs.readFileSync(new URL(file, fontsDir));
      assert.equal(buf.subarray(0, 4).toString('latin1'), 'wOF2', `${file} is not woff2`);
    }
  }
  for (const lic of ['literata', 'atkinson-hyperlegible-next', 'lexend', 'inter', 'jetbrains-mono']) assert.ok(fs.existsSync(new URL(`LICENSE-${lic}.txt`, fontsDir)), `licence for ${lic}`);
  assert.ok(fs.existsSync(new URL('NOTICE.txt', fontsDir)));
});

test('no unused font files and the folder stays under 1.2 MB', () => {
  const used = new Set(Object.values(FONT_FILES).flatMap((f) => f.map((x) => x.file)));
  const woff = fs.readdirSync(fontsDir).filter((f) => f.endsWith('.woff2'));
  assert.deepEqual(woff.sort(), [...used].sort());
  const total = fs.readdirSync(fontsDir).reduce((n, f) => n + fs.statSync(new URL(f, fontsDir)).size, 0);
  assert.ok(total <= 1.2 * 1024 * 1024, `fonts are ${total} bytes`);
});

test('the look tables and the file tables agree: each bundled stack leads with its CCP family', () => {
  for (const [id, family] of Object.entries(READING_FONT_FAMILY)) {
    assert.ok(READING_FONTS[id].stack.startsWith(`"${family}", `), id);
    assert.ok(filesFor(family).length, family);
  }
  for (const [id, family] of Object.entries(CODE_FONT_FAMILY)) {
    assert.ok(CODE_FONTS[id].stack.startsWith(`"${family}", `), id);
    assert.ok(filesFor(family).length, family);
  }
  // and no other table entry starts with a CCP family
  for (const [id, f] of Object.entries(READING_FONTS)) if (f.stack.startsWith('"CCP ')) assert.ok(READING_FONT_FAMILY[id], `${id} has a CCP family but no files`);
  for (const [id, f] of Object.entries(CODE_FONTS)) if (f.stack.startsWith('"CCP ')) assert.ok(CODE_FONT_FAMILY[id], `${id} has a CCP family but no files`);
});

test('neededFamilies: only the selected reading font and the selected code font', () => {
  assert.deepEqual(neededFamilies({ font: 'literata', codeFont: 'jetbrains' }), ['CCP Literata', 'CCP JetBrains Mono']);
  assert.deepEqual(neededFamilies({ font: 'hyperlegible', codeFont: 'system' }), ['CCP Atkinson']);
  assert.deepEqual(neededFamilies({ font: 'lexend' }), ['CCP Lexend']);
  assert.deepEqual(neededFamilies({ font: 'modern', codeFont: 'fira' }), ['CCP Inter']);
  assert.deepEqual(neededFamilies({ codeFont: 'jetbrains' }), ['CCP JetBrains Mono']);
  assert.deepEqual(neededFamilies({ font: 'georgia', codeFont: 'system' }), []);
  assert.deepEqual(neededFamilies({ font: 'sans' }), []);
});

test('neededFamilies and filesFor never throw on odd input', () => {
  for (const bad of [undefined, null, 5, 'x', [], { font: '__proto__' }, { font: 'toString', codeFont: 'constructor' }]) assert.deepEqual(neededFamilies(bad), []);
  assert.deepEqual(filesFor('Comic Sans'), []);
  assert.deepEqual(filesFor('toString'), []);
});
