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

test('white button labels on the extension\'s own accent fills are readable (≥ 4.5:1)', () => {
  // The exact fills: workspace primary button + badge (--accent-2), its hover (--accent-strong),
  // inline-ask send button in the light and dark card (--ia-send).
  const fills = { 'workspace primary / badge': '#b35634', 'workspace primary hover': '#9f4a2a', 'inline-ask send, light': '#c2552f', 'inline-ask send, dark': '#b04a28' };
  for (const [what, fill] of Object.entries(fills)) assert.ok(contrastRatio('#ffffff', fill) >= 4.5, `${what} ${fill} ${contrastRatio('#ffffff', fill).toFixed(2)}`);
});

test('the shipped CSS uses exactly those fills', async () => {
  const { readFileSync } = await import('node:fs');
  const ia = readFileSync(new URL('../../src/tools/inline-ask.js', import.meta.url), 'utf8');
  assert.match(ia, /--ia-accent: #c2552f; --ia-send: var\(--ia-accent\);/, 'light send fill is the light accent, #c2552f');
  assert.match(ia, /--ia-send: #b04a28/);
  assert.match(ia, /\.ia-send \{[^}]*background: var\(--ia-send\); color: #fff/);
  const core = readFileSync(new URL('../../src/core/content.js', import.meta.url), 'utf8');
  assert.match(core, /--accent-2: #b35634;/);
  assert.match(core, /--accent-strong: #9f4a2a;/);
  assert.match(core, /\.btn\.primary \{ background: var\(--accent-2\);[^}]*color: #fff/);
  assert.match(core, /\.badge \{[^}]*background: var\(--accent-2\); color: #fff/);
  const tools = readFileSync(new URL('../../src/tools/style.js', import.meta.url), 'utf8');
  assert.match(tools, /--accent-2: #b35634; --accent-strong: #9f4a2a;/);
  assert.match(tools, /\.btn\.primary:hover:not\(:disabled\) \{ background: var\(--accent-strong\); border-color: var\(--accent-strong\); \}/);
});
