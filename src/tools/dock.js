// Where the floating buttons sit. Their home is the bottom-right corner, but when the reply box reaches that
// corner (a wide chat column, a narrow window) they would cover its Send button and model picker, so they move
// up to the line just above the reply box, the same line as the quick-reply chips.
// dockLayout() is pure (test/unit/dock.test.mjs); applyDock() measures the page and writes CSS variables.

const COMPOSER = ['div.ProseMirror[contenteditable="true"]', 'div[contenteditable="true"][role="textbox"]', '[contenteditable="true"]', 'textarea'];
const IDE_HOST = 'claude-java-ide-host';
const OWN = `#${IDE_HOST}, #ccp-tools-host`;
const EDGE = 16; // gap to the window edge
const GAP = 8;
const FAB = 38;
const STEP = 46; // one button row: 38px button + 8px gap

/**
 * composer / launch: { top, right, bottom, width, height } or null; vw / vh: the window size.
 * → { lifted, dock, fabRight, fabBottom, suggestBottom, rowLeft }
 *   dock: bottom offset of the "Open Code Workspace" button; rowLeft: left edge of the lifted buttons (0 = not lifted).
 */
export function dockLayout({ composer, launch, vw, vh }) {
  const launchW = launch?.width ? Math.ceil(launch.width) : 0;
  // One launcher row, never a stack: the menu button sits left of the workspace button (one floating control,
  // not two; Material 3 FAB guidance), and a suggestion goes on the line above it.
  const home = { lifted: false, dock: EDGE, fabRight: EDGE + (launchW ? launchW + GAP : 0), fabBottom: EDGE, suggestBottom: EDGE + STEP, rowLeft: 0 };
  if (!composer || !composer.height || !composer.width) return home;
  const rowW = launchW ? launchW + GAP + FAB : FAB;
  const atBottom = vh - composer.bottom < 120 && composer.top > vh * 0.4; // a reply box docked to the bottom, not the centred one of a new chat
  const reachesCorner = composer.right > vw - EDGE - rowW - GAP;
  if (!atBottom || !reachesCorner) return home;
  const dock = Math.round(vh - composer.top + GAP);
  return { lifted: true, dock, fabRight: EDGE + (launchW ? launchW + GAP : 0), fabBottom: dock, suggestBottom: dock + STEP, rowLeft: Math.max(0, Math.round(vw - EDGE - rowW)) };
}

const visible = (el) => {
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
};

/** The reply box (the whole bordered box, not just its text field), or null. */
export function composerRect() {
  for (const sel of COMPOSER) {
    const found = [...document.querySelectorAll(sel)].filter((el) => !el.closest(OWN) && visible(el));
    const el = found[found.length - 1];
    if (el) return (el.closest('fieldset, form') ?? el).getBoundingClientRect();
  }
  return null;
}

let last = '';

/** Measure and place. toolsHost: the tools' own host element. Cheap enough for a 1 s tick; writes only on change. */
export function applyDock(toolsHost) {
  const ide = document.getElementById(IDE_HOST);
  const launchEl = /** @type {HTMLElement | null} */ (ide?.shadowRoot?.querySelector('.launch') ?? null);
  const launch = launchEl && !launchEl.hidden ? launchEl.getBoundingClientRect() : null;
  const d = dockLayout({ composer: composerRect(), launch, vw: window.innerWidth, vh: window.innerHeight });
  const sig = `${d.dock}|${d.fabRight}|${d.fabBottom}|${d.suggestBottom}|${d.rowLeft}`;
  // Write again whenever a host lost its values (the workspace host may appear, or be rebuilt, after the first pass).
  if (sig === last && toolsHost.style.getPropertyValue('--fab-bottom') && (!ide || ide.style.getPropertyValue('--ccp-dock'))) return d;
  last = sig;
  toolsHost.style.setProperty('--fab-right', `${d.fabRight}px`);
  toolsHost.style.setProperty('--fab-bottom', `${d.fabBottom}px`);
  if (ide) {
    ide.style.setProperty('--ccp-dock', `${d.dock}px`);
    ide.style.setProperty('--ccp-suggest', `${d.suggestBottom}px`);
    // The quick-reply chips read this to stop short of the buttons (core/content.js, patch 43).
    d.rowLeft ? ide.style.setProperty('--ccp-dock-left', `${d.rowLeft}px`) : ide.style.removeProperty('--ccp-dock-left');
  }
  globalThis.__ccpChipsLayout?.();
  return d;
}
