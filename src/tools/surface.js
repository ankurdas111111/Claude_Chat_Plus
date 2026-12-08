// When a palette is on, paints the opaque wrappers behind the conversation with the page colour, found by
// measurement: claude.ai renames its colour variables now and then, and the reading area must still follow.
import { PALETTES } from './look.js';

export const SURFACE_ATTR = 'data-cx-surface';

/** [r, g, b, a] (0-255, alpha 0-1) from rgb(), rgba(), color(srgb …) or #rrggbb; null when it cannot be read. */
export function rgbOf(css) {
  const s = String(css || '').trim();
  let m = /^rgba?\(([^)]+)\)$/.exec(s);
  if (m) {
    const p = m[1].split(/[\s,/]+/).filter(Boolean).map(parseFloat);
    return p.length >= 3 && p.every(Number.isFinite) ? [p[0], p[1], p[2], p[3] ?? 1] : null;
  }
  m = /^color\(srgb\s+([^)]+)\)$/.exec(s);
  if (m) {
    const p = m[1].split(/[\s/]+/).filter(Boolean).map(parseFloat);
    return p.length >= 3 && p.every(Number.isFinite) ? [p[0] * 255, p[1] * 255, p[2] * 255, p[3] ?? 1] : null;
  }
  const h = /^#([0-9a-f]{6})$/i.exec(s);
  return h ? [parseInt(h[1].slice(0, 2), 16), parseInt(h[1].slice(2, 4), 16), parseInt(h[1].slice(4, 6), 16), 1] : null;
}

/** Same colour within a small rounding tolerance. */
export const nearColor = (a, b, tol = 3) => !!a && !!b && [0, 1, 2].every((i) => Math.abs(a[i] - b[i]) <= tol);

/** Is this background one of the palette's colours, or see-through? Then it needs no repaint. */
export function inPalette(css, id) {
  const c = PALETTES[id]?.c;
  const bg = rgbOf(css);
  if (!c || !bg || bg[3] < 0.5) return true;
  return [c.bg0, c.bg1, c.bg2, c.side, c.code].some((hex) => nearColor(bg, rgbOf(hex)));
}

export function clearSurfaces() {
  document.querySelectorAll(`[${SURFACE_ATTR}]`).forEach((e) => e.removeAttribute(SURFACE_ATTR));
}

/** Marks the wrappers around the conversation whose own background is not a palette colour. */
export function markSurfaces() {
  clearSurfaces();
  const id = document.documentElement.getAttribute('data-cx-palette');
  if (!id || !PALETTES[id]?.c) return 0;
  const answers = [...document.querySelectorAll('[data-testid="assistant-message"], .font-claude-response')];
  const starts = [...document.querySelectorAll('main'), ...answers.slice(-1)];
  const seen = new Set();
  let n = 0;
  for (const start of starts)
    for (let e = start; e && e !== document.body && e !== document.documentElement; e = e.parentElement) {
      if (seen.has(e)) break;
      seen.add(e);
      if (!inPalette(getComputedStyle(e).backgroundColor, id)) {
        e.setAttribute(SURFACE_ATTR, '');
        n++;
      }
    }
  return n;
}
