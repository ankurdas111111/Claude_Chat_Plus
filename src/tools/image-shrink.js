// Pasted pictures are shrunk before they are stored: at most 1600 px on the long edge, PNG when that is smaller
// than JPEG (screenshots), JPEG 0.85 otherwise (photos). Output is always a png or jpeg data URL.

export const MAX_EDGE = 1600;

/** The size after fitting the long edge into `max` (never enlarged). */
export function fitSize(w, h, max = MAX_EDGE) {
  const scale = Math.min(1, max / Math.max(w, h));
  return { w: Math.max(1, Math.round(w * scale)), h: Math.max(1, Math.round(h * scale)) };
}

const toBlob = (canvas, type, q) =>
  new Promise((ok) => {
    canvas.toBlob(ok, type, q);
  });

const toDataUrl = (blob) =>
  new Promise((ok, fail) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result));
    r.onerror = () => fail(r.error);
    r.readAsDataURL(blob);
  });

/**
 * @param {Blob} file an image from the clipboard
 * @returns {Promise<{ dataUrl: string, width: number, height: number }>} rejects with an Error whose message is shown to the user
 */
export async function shrinkImage(file) {
  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error("That image could not be read. Try a PNG or JPEG.");
  }
  try {
    const { w, h } = fitSize(bitmap.width, bitmap.height);
    const draw = (fill) => {
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const g = canvas.getContext('2d');
      if (!g) throw new Error('Could not process the image.');
      if (fill) {
        g.fillStyle = '#fff'; // JPEG has no transparency
        g.fillRect(0, 0, w, h);
      }
      g.imageSmoothingQuality = 'high';
      g.drawImage(bitmap, 0, 0, w, h);
      return canvas;
    };
    const png = await toBlob(draw(false), 'image/png');
    const jpeg = await toBlob(draw(true), 'image/jpeg', 0.85);
    const best = png && (!jpeg || png.size <= jpeg.size) ? png : jpeg;
    if (!best) throw new Error('Could not process the image.');
    return { dataUrl: await toDataUrl(best), width: w, height: h };
  } finally {
    bitmap.close?.();
  }
}
