// Small helpers shared by the chat tools, the Run card and the workspace: key names and elapsed time.

/** The modifier key's name on this platform (shown in key caps; handlers accept Ctrl and Cmd both). */
export const MOD = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform ?? '') ? '⌘' : 'Ctrl';

/** A key combination as a key cap's text: keyText('Mod', 'Enter') -> "Ctrl+Enter" (or "⌘+Enter"). */
export const keyText = (...keys) => keys.map((k) => (k === 'Mod' ? MOD : k)).join('+');

/** Whole seconds as shown beside a status: "3 s". */
export const secondsText = (s) => `${s} s`;

/**
 * Calls show(seconds) once a second while slow work runs (first call after 1 s, so quick work shows nothing).
 * Returns stop(); call it on success, error and cancel.
 */
export function trackElapsed(show, since = Date.now()) {
  const id = setInterval(() => show(Math.max(1, Math.floor((Date.now() - since) / 1000))), 1000);
  return () => clearInterval(id);
}

/** Newest first, at most `max` entries (a run history that is never saved). */
export const pushHistory = (list, entry, max = 5) => [entry, ...list].slice(0, max);
