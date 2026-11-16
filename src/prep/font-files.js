// Which packaged font files (static/fonts/) each bundled family needs, and which families a prefs object
// asks for. Pure; the loading itself (FontFace, fetch) is in src/tools/fonts.js. Unit-tested in
// test/unit/font-files.test.mjs.
//
// Latin subset only, regular 400 and bold 700 (plus 400 italic for the two long-reading fonts).
// Family names carry a "CCP " prefix so they can never clash with a font the page or the system has.

const face = (file, weight, style = 'normal') => ({ file, weight, style });

export const FONT_FILES = {
  'CCP Literata': [
    face('literata-latin-400-normal.woff2', '400'),
    face('literata-latin-700-normal.woff2', '700'),
    face('literata-latin-400-italic.woff2', '400', 'italic'),
  ],
  'CCP Atkinson': [
    face('atkinson-hyperlegible-next-latin-400-normal.woff2', '400'),
    face('atkinson-hyperlegible-next-latin-700-normal.woff2', '700'),
    face('atkinson-hyperlegible-next-latin-400-italic.woff2', '400', 'italic'),
  ],
  'CCP Lexend': [face('lexend-latin-400-normal.woff2', '400'), face('lexend-latin-700-normal.woff2', '700')],
  'CCP Inter': [face('inter-latin-400-normal.woff2', '400'), face('inter-latin-700-normal.woff2', '700')],
  'CCP JetBrains Mono': [face('jetbrains-mono-latin-400-normal.woff2', '400'), face('jetbrains-mono-latin-700-normal.woff2', '700')],
};

/** chatPrefs.font id -> bundled family. Other reading fonts are system fonts and need nothing. */
export const READING_FONT_FAMILY = {
  literata: 'CCP Literata',
  hyperlegible: 'CCP Atkinson',
  lexend: 'CCP Lexend',
  modern: 'CCP Inter',
};

/** chatPrefs.codeFont id -> bundled family. */
export const CODE_FONT_FAMILY = { jetbrains: 'CCP JetBrains Mono' };

/** The bundled families the prefs need: only the selected reading font and the selected code font. */
export function neededFamilies(prefs) {
  const p = prefs && typeof prefs === 'object' ? prefs : {};
  const out = [];
  const reading = Object.hasOwn(READING_FONT_FAMILY, p.font) ? READING_FONT_FAMILY[p.font] : null;
  const code = Object.hasOwn(CODE_FONT_FAMILY, p.codeFont) ? CODE_FONT_FAMILY[p.codeFont] : null;
  if (reading) out.push(reading);
  if (code && !out.includes(code)) out.push(code);
  return out;
}

/** [{file, weight, style}] for a family; [] for an unknown one. */
export function filesFor(family) {
  return Object.hasOwn(FONT_FILES, family) ? FONT_FILES[family] : [];
}
