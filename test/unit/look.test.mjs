import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PALETTES, CODE_FONTS, READING_FONTS, READING_CLAMPS, LOOK_PRESETS, normalizeLook, lookCss, paletteDark, codeFontStack, hexToHsl, contrastRatio } from '../../src/tools/look.js';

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
  assert.match(codeFontStack({ codeFont: 'jetbrains' }), /^"CCP JetBrains Mono", "JetBrains Mono", /);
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

test('palettes for work and study exist with the right mode', () => {
  assert.equal(Object.keys(PALETTES).length, 9); // Claude's own + 5 + sepia, daylight, night
  assert.equal(PALETTES.sepia.dark, false);
  assert.equal(PALETTES.daylight.dark, false);
  assert.equal(PALETTES.night.dark, true);
  // Night is warm: red channel of the text and background is above the blue one (less blue light).
  const n = PALETTES.night.c;
  for (const k of ['bg0', 'bg1', 'text0', 'text1', 'text2']) assert.ok(parseInt(n[k].slice(1, 3), 16) > parseInt(n[k].slice(5, 7), 16), `night ${k} is not warm`);
});

test('reading size limits: text 14-32 px, code 12-24 px', () => {
  assert.deepEqual(READING_CLAMPS.fontSize, [14, 32]);
  assert.deepEqual(READING_CLAMPS.codeFontSize, [12, 24]);
});

test('the page and the popup share the reading font list; bundled entries lead with their CCP family', () => {
  for (const id of ['claude', 'sans', 'modern', 'verdana', 'hyperlegible', 'sitka', 'charter', 'georgia', 'serif']) assert.ok(READING_FONTS[id], `saved id ${id} must still exist`);
  assert.match(READING_FONTS.literata.label, /^Literata \(book serif/);
  assert.match(READING_FONTS.hyperlegible.label, /^Atkinson Hyperlegible \(maximum legibility\)/);
  assert.match(READING_FONTS.lexend.label, /^Lexend \(easy reading/);
  assert.match(READING_FONTS.modern.label, /^Inter \(clean, for work\)/);
  for (const [id, f] of Object.entries(READING_FONTS)) assert.ok(!/if installed/.test(f.label), `${id} still says "if installed"`);
  assert.match(READING_FONTS.literata.stack, /^"CCP Literata", /);
  assert.match(READING_FONTS.hyperlegible.stack, /^"CCP Atkinson", /);
  assert.match(READING_FONTS.lexend.stack, /^"CCP Lexend", /);
  assert.match(READING_FONTS.modern.stack, /^"CCP Inter", /);
  assert.equal(CODE_FONTS.jetbrains.label, 'JetBrains Mono');
  assert.match(CODE_FONTS.jetbrains.stack, /^"CCP JetBrains Mono", /);
});

test('the shipped content script takes its font list and clamps from the shared module', async () => {
  const { readFileSync } = await import('node:fs');
  const core = readFileSync(new URL('../../src/core/content.js', import.meta.url), 'utf8');
  assert.match(core, /kd = READING_FONTS,/);
  assert.match(core, /fontSize: \[14, 32\],/);
  assert.match(core, /codeFontSize: \[12, 24\],/);
  assert.match(core, /e\.replaceSync\(f0\(t\)\),\s+ensureFonts\(t\)/);
  const html = readFileSync(new URL('../../static/popup.html', import.meta.url), 'utf8');
  assert.match(html, /id="fontSize" min="14" max="32"/);
  assert.match(html, /id="codeFontSize" min="12" max="24"/);
});

test('look presets: the four looks exist and only use real palettes, fonts, code fonts and in-range sizes', () => {
  assert.deepEqual(LOOK_PRESETS.map((p) => p.id), ['study-day', 'study-night', 'work', 'code-review']);
  const ids = new Set();
  for (const p of LOOK_PRESETS) {
    assert.ok(!ids.has(p.id) && p.label && p.hint, p.id);
    ids.add(p.id);
    assert.deepEqual(Object.keys(p.prefs).sort(), ['codeFont', 'codeFontSize', 'font', 'fontSize', 'fullWidth', 'lineSpacing', 'lineWidth', 'palette']);
    assert.ok(Object.hasOwn(PALETTES, p.prefs.palette), `${p.id} palette`);
    assert.ok(Object.hasOwn(READING_FONTS, p.prefs.font), `${p.id} font`);
    assert.ok(Object.hasOwn(CODE_FONTS, p.prefs.codeFont), `${p.id} codeFont`);
    assert.equal(typeof p.prefs.fullWidth, 'boolean');
    for (const k of ['fontSize', 'codeFontSize', 'lineWidth', 'lineSpacing']) {
      const [lo, hi] = READING_CLAMPS[k];
      assert.ok(p.prefs[k] >= lo && p.prefs[k] <= hi, `${p.id} ${k} ${p.prefs[k]} outside ${lo}-${hi}`);
    }
  }
  const by = Object.fromEntries(LOOK_PRESETS.map((p) => [p.id, p.prefs]));
  assert.deepEqual([by['study-day'].palette, by['study-day'].font, by['study-day'].fullWidth], ['sepia', 'literata', false]);
  assert.deepEqual([by['study-night'].palette, by['study-night'].font], ['night', 'hyperlegible']);
  assert.deepEqual([by.work.palette, by.work.font, by.work.fullWidth, by.work.fontSize], ['daylight', 'modern', true, 16]);
  assert.deepEqual([by['code-review'].palette, by['code-review'].codeFont, by['code-review'].fullWidth], ['graphite', 'jetbrains', true]);
});
