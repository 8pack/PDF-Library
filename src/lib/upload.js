import { PERSONAL } from './mode.js';
import { api } from './state.svelte.js';

/** Sends a picture to the library and returns its id. Photos are made smaller first, so backups stay small. */
export async function uploadPicture(file, max) {
  let blob = file;
  if (file.type !== 'image/svg+xml') {
    let img;
    try { img = await createImageBitmap(file); } catch { throw new Error('That picture can’t be read. Try a PNG or JPEG.'); }
    const s = Math.min(1, max / Math.max(img.width, img.height)), c = new OffscreenCanvas(Math.max(1, Math.round(img.width * s)), Math.max(1, Math.round(img.height * s)));
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); img.close();
    blob = await c.convertToBlob({ type: 'image/webp', quality: 0.88 });
  }
  if (!PERSONAL) return (await api('POST', '/assets', { type: blob.type, data: await blob.arrayBuffer() })).id;
  const r = await fetch('/api/assets', { method: 'POST', headers: { 'Content-Type': blob.type }, body: blob }), j = await r.json();
  if (!r.ok) throw new Error(j.error);
  return j.id;
}
