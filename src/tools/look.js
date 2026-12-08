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
  sepia: {
    label: 'Sepia (e-reader, long daytime study)',
    dark: false,
    c: { bg0: '#f4ecd8', bg1: '#faf4e4', bg2: '#eadfc4', side: '#e6dbbf', text0: '#2e2418', text1: '#4a3d2c', text2: '#6b5a42', border: '#d4c5a3', accent: '#9a4a14', code: '#ede2c8' },
  },
  daylight: {
    label: 'Daylight (neutral, crisp, for work)',
    dark: false,
    c: { bg0: '#f4f6f8', bg1: '#ffffff', bg2: '#e7ebf0', side: '#eceff3', text0: '#12161b', text1: '#2b323a', text2: '#4f5a68', border: '#d0d7df', accent: '#1d5fc4', code: '#eaeef3' },
  },
  night: {
    label: 'Night (warm dark, less blue light)',
    dark: true,
    c: { bg0: '#1c1814', bg1: '#25201b', bg2: '#2f2822', side: '#14110e', text0: '#eee4d4', text1: '#d3c8b7', text2: '#a99d8b', border: '#40372d', accent: '#e2a24f', code: '#13100d' },
  },
};

/**
 * Reading fonts (the popup picker and the page stylesheet share this table; ids are what chatPrefs.font saves).
 * "CCP ..." families are packaged in the extension (static/fonts/, registered by src/tools/fonts.js) and
 * are unique names so they never clash with a font the page or the system already has.
 */
export const READING_FONTS = {
  claude: { label: "Claude's own", stack: '' },
  sans: {
    label: 'System sans (Segoe UI / SF Pro)',
    stack: 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
  },
  modern: {
    label: 'Inter (clean, for work)',
    stack: '"CCP Inter", Inter, Aptos, "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif',
  },
  verdana: { label: 'Verdana (very legible)', stack: 'Verdana, "DejaVu Sans", Tahoma, Geneva, sans-serif' },
  hyperlegible: {
    label: 'Atkinson Hyperlegible (maximum legibility)',
    stack: '"CCP Atkinson", "Atkinson Hyperlegible Next", "Atkinson Hyperlegible", Verdana, Tahoma, sans-serif',
  },
  lexend: {
    label: 'Lexend (easy reading, less visual stress)',
    stack: '"CCP Lexend", Lexend, Verdana, Tahoma, sans-serif',
  },
  literata: {
    label: 'Literata (book serif, long reading)',
    stack: '"CCP Literata", Literata, Charter, "Bitstream Charter", "Sitka Text", Georgia, Cambria, serif',
  },
  sitka: { label: 'Sitka Text (Windows reading serif)', stack: '"Sitka Text", "Sitka Small", Charter, Georgia, Cambria, serif' },
  charter: { label: 'Charter (book serif)', stack: 'Charter, "Bitstream Charter", "Sitka Text", Cambria, Georgia, serif' },
  georgia: { label: 'Georgia (classic screen serif)', stack: 'Georgia, "Sitka Text", Cambria, "Times New Roman", serif' },
  serif: {
    label: 'Palatino / Iowan (elegant serif)',
    stack: '"Iowan Old Style", "Palatino Linotype", Palatino, "Book Antiqua", Georgia, serif',
  },
};

/** Size limits for the reading prefs, used by the popup and the unit tests (the page keeps its own copy in content.js). */
export const READING_CLAMPS = { fontSize: [14, 32], codeFontSize: [12, 24], lineWidth: [560, 1600], lineSpacing: [1.3, 2.2] };

/** Line width as named steps (popup control and the Alt+Shift+[ / ] shortcuts). Full uses the whole free width. */
export const WIDTH_STEPS = [
  { id: 'narrow', label: 'Narrow', lineWidth: 760 },
  { id: 'medium', label: 'Medium', lineWidth: 900 },
  { id: 'wide', label: 'Wide', lineWidth: 1100 },
  { id: 'full', label: 'Full', fullWidth: true },
];

/** The step the prefs sit on; 'custom' for a width between steps. Unset prefs mean Full (the default). */
export function widthStep(p = {}) {
  if (p.fullWidth ?? true) return 'full';
  return WIDTH_STEPS.find((s) => s.lineWidth === Number(p.lineWidth ?? 900))?.id ?? 'custom';
}

/** The prefs a step stands for; an unknown id (custom) only turns Full width off. */
export function widthPrefs(id) {
  const s = WIDTH_STEPS.find((x) => x.id === id);
  if (!s) return { fullWidth: false };
  return s.fullWidth ? { fullWidth: true } : { fullWidth: false, lineWidth: s.lineWidth };
}

/**
 * One step wider (dir 1) or narrower (dir -1), stopping at Full and Narrow; from a custom width, the nearest step
 * in that direction.
 */
export function widthStepBy(p = {}, dir = 1) {
  const now = widthStep(p);
  const last = WIDTH_STEPS.length - 1;
  if (now === 'custom') {
    const w = Number(p.lineWidth);
    const pick = dir > 0 ? WIDTH_STEPS.find((s) => !(s.lineWidth <= w)) : [...WIDTH_STEPS].reverse().find((s) => s.lineWidth < w);
    return (pick ?? WIDTH_STEPS[dir > 0 ? last : 0]).id;
  }
  const i = WIDTH_STEPS.findIndex((s) => s.id === now);
  return WIDTH_STEPS[Math.min(last, Math.max(0, i + (dir > 0 ? 1 : -1)))].id;
}

/** Text size moved by `delta` px, kept inside the allowed range. */
export function stepFontSize(p = {}, delta = 1) {
  const [min, max] = READING_CLAMPS.fontSize;
  return Math.min(max, Math.max(min, Math.round(Number(p.fontSize ?? 17) || 17) + delta));
}

export const CODE_FONTS = {
  system: { label: 'System monospace', stack: MONO },
  jetbrains: { label: 'JetBrains Mono', stack: `"CCP JetBrains Mono", "JetBrains Mono", ${MONO}` },
  fira: { label: 'Fira Code, ligatures (if installed)', stack: `"Fira Code", "Fira Mono", ${MONO}`, ligatures: true },
  cascadia: { label: 'Cascadia Code (if installed)', stack: `"Cascadia Code", "Cascadia Mono", ${MONO}`, ligatures: true },
  sfmono: { label: 'SF Mono / Menlo (macOS)', stack: `"SF Mono", SFMono-Regular, Menlo, ${MONO}` },
};

/**
 * One-click looks: merged into the saved prefs (everything else is left as it was).
 * Ids must exist in PALETTES / READING_FONTS / CODE_FONTS and sizes inside READING_CLAMPS (unit-tested).
 */
export const LOOK_PRESETS = [
  {
    id: 'study-day',
    label: 'Study (day)',
    hint: 'Sepia paper, Literata book serif, roomy line spacing',
    prefs: { palette: 'sepia', font: 'literata', fontSize: 19, lineSpacing: 1.8, lineWidth: 760, fullWidth: false, codeFont: 'system', codeFontSize: 15 },
  },
  {
    id: 'study-night',
    label: 'Study (night)',
    hint: 'Warm dark, Atkinson Hyperlegible, less blue light',
    prefs: { palette: 'night', font: 'hyperlegible', fontSize: 19, lineSpacing: 1.8, lineWidth: 760, fullWidth: false, codeFont: 'system', codeFontSize: 15 },
  },
  {
    id: 'work',
    label: 'Work',
    hint: 'Neutral daylight, Inter, full width',
    prefs: { palette: 'daylight', font: 'modern', fontSize: 16, lineSpacing: 1.6, lineWidth: 900, fullWidth: true, codeFont: 'system', codeFontSize: 14 },
  },
  {
    id: 'code-review',
    label: 'Code review',
    hint: 'Graphite, Inter, full width, JetBrains Mono code',
    prefs: { palette: 'graphite', font: 'modern', fontSize: 16, lineSpacing: 1.6, lineWidth: 900, fullWidth: true, codeFont: 'jetbrains', codeFontSize: 15 },
  },
];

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
${t} [data-cx-surface] { background-color: ${c.bg0} !important; color: ${c.text0}; }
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

/**
 * Rules for the wrappers src/tools/width.js marks: data-cx-wide (Full width) or data-cx-line (Line width).
 * Tokens: row = flex item in a row, fill = drop side margins, pad = drop gutter padding.
 */
export function lookWidthCss({ fullWidth, lineWidth }, root = 'html[data-cx-on]') {
  const attr = fullWidth ? 'data-cx-wide' : 'data-cx-line';
  const cap = fullWidth ? 'none' : `${Math.round(Number(lineWidth) || 900)}px`;
  const side = fullWidth ? '0' : 'auto';
  const a = `${root} [${attr}]`;
  return `
/* ---------- measured width (src/tools/width.js) ---------- */
${a} { max-width: ${cap} !important; width: auto !important; min-width: 0 !important; grid-column: 1 / -1 !important; }
${a}[${attr}~="row"] { flex: 1 1 auto !important; }
${a}[${attr}~="fill"], ${a}[${attr}~="pad"] { margin-left: ${side} !important; margin-right: ${side} !important; }
${a}[${attr}~="pad"] { padding-left: 0 !important; padding-right: 0 !important; }`;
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
