// Page palettes, accent colour and code font for claude.ai. Shared by the page (src/core/content.js,
// appended to the reading stylesheet) and the popup (its pickers). Pure; unit-tested in
// test/unit/look.test.mjs.
//
// A palette re-points claude.ai's own colour variables (--bg-*, --text-*, --border-*: bare HSL triplets,
// which is how its Tailwind classes such as bg-bg-000/50 read them), so every surface follows, and also
// colours the elements this extension marks itself (code blocks, prose in <main>) so the reading area is
// right even if claude.ai renames a variable. "Check this page" reports whether the variables took.

const MONO = 'ui-monospace, "Cascadia Mono", "Cascadia Code", Consolas, "SF Mono", Menlo, "Courier New", monospace';

/** c: bg0 page · bg1 surfaces (cards, message box) · bg2 raised/hover · side sidebar · text0..2 · border · accent · code */
export const PALETTES = {
  claude: { label: "Claude's own colours", dark: null, c: null },
  paper: {
    label: 'Paper (warm, for long reading)',
    dark: false,
    c: { bg0: '#f7f4ed', bg1: '#fffdf8', bg2: '#efe9dd', side: '#eee7da', text0: '#1d1a16', text1: '#3a342d', text2: '#5f574d', border: '#d9d0c0', accent: '#a6461f', code: '#f1ebdf' },
  },
  graphite: {
    label: 'Graphite (soft dark, low glare)',
    dark: true,
    c: { bg0: '#1b1c1f', bg1: '#232428', bg2: '#2c2e33', side: '#161719', text0: '#ececee', text1: '#cdced2', text2: '#a1a3a9', border: '#36383e', accent: '#e08a6a', code: '#151619' },
  },
  amoled: {
    label: 'Black (AMOLED, night)',
    dark: true,
    c: { bg0: '#000000', bg1: '#0b0b0c', bg2: '#151517', side: '#000000', text0: '#f2f2f2', text1: '#d0d0d0', text2: '#9a9a9a', border: '#26262a', accent: '#e08a6a', code: '#0b0b0c' },
  },
  gruvbox: {
    label: 'Gruvbox (warm retro dark)',
    dark: true,
    c: { bg0: '#282828', bg1: '#32302f', bg2: '#3c3836', side: '#1d2021', text0: '#fbf1c7', text1: '#ebdbb2', text2: '#bdae93', border: '#504945', accent: '#fe8019', code: '#1d2021' },
  },
  nord: {
    label: 'Nord (cool blue-grey dark)',
    dark: true,
    c: { bg0: '#2e3440', bg1: '#353c4a', bg2: '#3b4252', side: '#272c36', text0: '#eceff4', text1: '#d8dee9', text2: '#aab4c6', border: '#4c566a', accent: '#88c0d0', code: '#262b35' },
  },
};

export const CODE_FONTS = {
  system: { label: 'System monospace', stack: MONO },
  jetbrains: { label: 'JetBrains Mono (if installed)', stack: `"JetBrains Mono", ${MONO}` },
  fira: { label: 'Fira Code, ligatures (if installed)', stack: `"Fira Code", "Fira Mono", ${MONO}`, ligatures: true },
  cascadia: { label: 'Cascadia Code (if installed)', stack: `"Cascadia Code", "Cascadia Mono", ${MONO}`, ligatures: true },
  sfmono: { label: 'SF Mono / Menlo (macOS)', stack: `"SF Mono", SFMono-Regular, Menlo, ${MONO}` },
};

export const LOOK_DEFAULTS = { palette: 'claude', accent: '', codeFont: 'system' };

/** claude.ai's own accent, shown in the picker while no palette or custom accent is set. */
export const CLAUDE_ACCENT = '#c96442';

export function normalizeLook(p = {}) {
  const accent = String(p.accent ?? '').trim().toLowerCase();
  return {
    palette: Object.hasOwn(PALETTES, p.palette) ? p.palette : LOOK_DEFAULTS.palette,
    accent: /^#[0-9a-f]{6}$/.test(accent) ? accent : '',
    codeFont: Object.hasOwn(CODE_FONTS, p.codeFont) ? p.codeFont : LOOK_DEFAULTS.codeFont,
  };
}

/** true / false for a palette's mode; null when Claude's own colours decide. */
export function paletteDark(p) {
  return PALETTES[normalizeLook(p).palette].dark;
}

export function codeFontStack(p) {
  return CODE_FONTS[normalizeLook(p).codeFont].stack;
}

const bytes = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const rgb = (hex) => bytes(hex).map((b) => b / 255);

/** "rgb(r, g, b)", the form getComputedStyle reports colours in. */
export const rgbCss = (hex) => `rgb(${bytes(hex).join(', ')})`;

export function hexToHsl(hex) {
  const [r, g, b] = rgb(hex);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h *= 60;
  }
  return `${Math.round(h)} ${Math.round(s * 100)}% ${Math.round(l * 100)}%`;
}

/** WCAG 2 contrast ratio between two #rrggbb colours. */
export function contrastRatio(a, b) {
  const lum = (hex) => {
    const [r, g, bl] = rgb(hex).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}

const PROSE = 'main :is(p, li, blockquote, td, th, dd, dt, strong, b, em, i):not(pre *)';
const HEADS = 'main :is(h1, h2, h3, h4, h5, h6):not(pre *)';

function paletteCss(id, accent) {
  const { c, dark } = PALETTES[id];
  const t = `html[data-cx-on][data-cx-palette="${id}"]`;
  const v = hexToHsl;
  return `
/* ---------- palette: ${id} ---------- */
${t}, ${t} body, ${t} .dark, ${t} [data-theme] {
  --bg-000: ${v(c.bg1)}; --bg-100: ${v(c.bg0)}; --bg-200: ${v(c.bg2)}; --bg-300: ${v(c.side)}; --bg-400: ${v(c.bg2)}; --bg-500: ${v(c.border)};
  --text-000: ${v(c.text0)}; --text-100: ${v(c.text0)}; --text-200: ${v(c.text1)}; --text-300: ${v(c.text2)}; --text-400: ${v(c.text2)}; --text-500: ${v(c.text2)};
  --border-100: ${v(c.border)}; --border-200: ${v(c.border)}; --border-300: ${v(c.border)}; --border-400: ${v(c.border)};
  --accent-main-000: ${v(accent)}; --accent-main-100: ${v(accent)}; --accent-main-200: ${v(accent)}; --accent-brand: ${v(accent)};
}
${t} { color-scheme: ${dark ? 'dark' : 'light'}; }
${t} body { background-color: ${c.bg0} !important; color: ${c.text0}; }
${t} ${PROSE} { color: ${c.text0} !important; }
${t} ${HEADS} { color: ${c.text0} !important; }
${t} main a:not(pre *) { color: ${accent} !important; text-underline-offset: 2px; }
${t} main blockquote:not(pre *) { border-left: 3px solid ${accent} !important; color: ${c.text1} !important; }
${t} main :not(pre) > code { background: ${c.code} !important; color: ${c.text0} !important; border: 1px solid ${c.border}; border-radius: 5px; padding: 0.1em 0.35em; }
${t} main :is(td, th):not(pre *) { border-color: ${c.border} !important; }
${t} pre.cx-pre { background: ${c.code} !important; color: ${c.text0} !important; border: 1px solid ${c.border} !important; }
${t} pre.cx-pre > cx-gutter { color: ${c.text2} !important; border-right-color: ${c.border}; }
${t} ::selection { background: color-mix(in srgb, ${accent} 32%, transparent); }
${t} * { scrollbar-color: ${c.border} transparent; }
${t} :focus-visible { outline-color: ${accent}; }`;
}

/** CSS appended to the reading stylesheet. Empty when nothing differs from claude.ai's own look. */
export function lookCss(prefs) {
  const p = normalizeLook(prefs);
  const out = [];
  const font = CODE_FONTS[p.codeFont];
  if (p.codeFont !== 'system')
    out.push(`
html[data-cx-on] pre.cx-pre, html[data-cx-on] pre.cx-pre code, html[data-cx-on] main :not(pre) > code {
  font-family: ${codeFontStack(p)} !important;${font.ligatures ? '\n  font-variant-ligatures: contextual;' : ''}
}`);
  const pal = PALETTES[p.palette];
  if (pal.c) out.push(paletteCss(p.palette, p.accent || pal.c.accent));
  else if (p.accent)
    out.push(`
html[data-cx-on] main a:not(pre *) { color: ${p.accent} !important; }
html[data-cx-on] main blockquote:not(pre *) { border-left-color: ${p.accent} !important; }
html[data-cx-on] ::selection { background: color-mix(in srgb, ${p.accent} 30%, transparent); }`);
  return out.join('\n');
}
