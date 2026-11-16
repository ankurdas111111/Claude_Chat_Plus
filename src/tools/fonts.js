// Registers the packaged fonts the prefs ask for (static/fonts/*.woff2, listed in src/prep/font-files.js).
// No network: the files are the extension's own. They are fetched as bytes and handed to FontFace as an
// ArrayBuffer, which (unlike a url() source) is not subject to the page's CSP font-src. Each family loads
// once per page; a failure logs one warning and leaves the fallback stack in the CSS.
import { neededFamilies, filesFor } from '../prep/font-files.js';

const loading = new Map(); // family -> Promise<boolean>

async function loadFamily(family) {
  const faces = await Promise.all(
    filesFor(family).map(async ({ file, weight, style }) => {
      const res = await fetch(chrome.runtime.getURL(`fonts/${file}`));
      if (!res.ok) throw new Error(`${file}: HTTP ${res.status}`);
      const face = new FontFace(family, await res.arrayBuffer(), { weight, style });
      await face.load();
      return face;
    }),
  );
  for (const face of faces) document.fonts.add(face);
  return true;
}

/** Resolves true when every font the prefs need is registered (or none is needed). Never rejects. */
export async function ensureFonts(prefs) {
  try {
    const results = await Promise.all(
      neededFamilies(prefs).map((family) => {
        if (!loading.has(family)) {
          loading.set(
            family,
            loadFamily(family).catch((e) => {
              console.warn(`[Claude Chat Plus] Could not load the ${family} font; using the fallback.`, e?.message ?? e);
              return false;
            }),
          );
        }
        return loading.get(family);
      }),
    );
    return results.every(Boolean);
  } catch (e) {
    console.warn('[Claude Chat Plus] Fonts: unexpected error', e?.message ?? e);
    return false;
  }
}
