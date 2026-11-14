import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PALETTES, CODE_FONTS, normalizeLook, lookCss, paletteDark, codeFontStack, hexToHsl, contrastRatio } from '../../src/tools/look.js';

test('normalizeLook keeps valid choices and repairs bad ones', () => {
  assert.deepEqual(normalizeLook({}), { palette: 'claude', accent: '', codeFont: 'system' });
  assert.deepEqual(normalizeLook({ palette: 'gruvbox', accent: '#FE8019', codeFont: 'jetbrains' }), { palette: 'gruvbox', accent: '#fe8019', codeFont: 'jetbrains' });
  assert.deepEqual(normalizeLook({ palette: 'neon', accent: 'red; } body { x', codeFont: 'comic' }), { palette: 'claude', accent: '', codeFont: 'system' });
});

test('paletteDark: null for Claude\'s own colours, otherwise the palette\'s mode', () => {
  assert.equal(paletteDark({ palette: 'claude' }), null);
  assert.equal(paletteDark({ palette: 'paper' }), false);
  assert.equal(paletteDark({ palette: 'amoled' }), true);
});

test('hexToHsl gives the bare triplet claude.ai\'s variables use', () => {
  assert.equal(hexToHsl('#000000'), '0 0% 0%');
  assert.equal(hexToHsl('#ffffff'), '0 0% 100%');
  assert.equal(hexToHsl('#ff0000'), '0 100% 50%');
});

test('every palette is readable: body text ≥ 7:1 (AAA), muted text ≥ 4.5:1, accent ≥ 3:1 on the page', () => {
  for (const [id, p] of Object.entries(PALETTES)) {
    if (!p.c) continue;
    assert.ok(contrastRatio(p.c.text0, p.c.bg0) >= 7, `${id} text0 ${contrastRatio(p.c.text0, p.c.bg0).toFixed(2)}`);
    assert.ok(contrastRatio(p.c.text0, p.c.bg1) >= 7, `${id} text0 on surface`);
    assert.ok(contrastRatio(p.c.text2, p.c.bg0) >= 4.5, `${id} text2 ${contrastRatio(p.c.text2, p.c.bg0).toFixed(2)}`);
    assert.ok(contrastRatio(p.c.accent, p.c.bg0) >= 3, `${id} accent ${contrastRatio(p.c.accent, p.c.bg0).toFixed(2)}`);
    assert.ok(contrastRatio(p.c.text0, p.c.code) >= 7, `${id} code text`);
  }
});

test('lookCss: nothing for Claude\'s own look with no accent and the system code font', () => {
  assert.equal(lookCss({ palette: 'claude', accent: '', codeFont: 'system' }).trim(), '');
});

test('lookCss: a palette sets claude.ai variables under its own attribute, plus the dark colour scheme', () => {
  const css = lookCss({ palette: 'graphite', accent: '', codeFont: 'system' });
  assert.match(css, /html\[data-cx-on\]\[data-cx-palette="graphite"\]/);
  assert.match(css, /--bg-100: \d+ \d+% \d+%/);
  assert.match(css, /--text-000:/);
  assert.match(css, /color-scheme: dark/);
  assert.match(css, /pre\.cx-pre/);
});

test('lookCss: a custom accent overrides the palette accent; code font applies to blocks and inline code', () => {
  const css = lookCss({ palette: 'paper', accent: '#2266cc', codeFont: 'fira' });
  assert.match(css, /#2266cc/);
  assert.ok(!css.includes(PALETTES.paper.c.accent), 'palette accent should be replaced');
  assert.match(css, /"Fira Code"/);
  assert.match(css, /font-variant-ligatures: contextual/);
  assert.match(codeFontStack({ codeFont: 'jetbrains' }), /^"JetBrains Mono", /);
  assert.ok(Object.keys(CODE_FONTS).includes('system'));
});

test('lookCss: an accent with Claude\'s own colours recolours links, quotes and selection only', () => {
  const css = lookCss({ palette: 'claude', accent: '#2266CC' });
  assert.match(css, /main a:not\(pre \*\) \{ color: #2266cc !important/);
  assert.match(css, /::selection/);
  assert.ok(!/--bg-100|data-cx-palette/.test(css));
});
