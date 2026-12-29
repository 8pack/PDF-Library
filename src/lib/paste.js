// A picture from the clipboard as the thumbnail of a PDF, with Ctrl+V or a button.
import { api, app, viewing } from './state.svelte.js';
import { uploadPicture } from './upload.js';

export async function setPicture(id, file) {
  const m = app.byId.get(id);
  if (!m) return;
  const { kind, page, asset } = m.thumb;
  await app.try(async () => {
    const mine = await uploadPicture(file, 900);
    app.patch(await api('PATCH', '/manuals/' + id, { thumb: { kind: 'image', asset: mine } }));
    app.say(`New thumbnail for “${m.name}”`, () => app.update(id, { thumb: { kind, page, ...(asset ? { asset } : {}) } }));
  });
}
/** The PDF that a pasted picture is for: the open one, or the only one chosen in the list. */
function target() {
  if (app.route.page === 'view') return app.route.id;
  if (app.route.page !== 'library' || app.dropped) return null;
  if (app.picked.size > 1) { app.say('Choose just one PDF, then paste the picture.'); return null; }
  const id = [...app.picked][0] ?? (app.multi ? null : app.sel);
  if (!app.byId.has(id)) { app.say('Choose a PDF first, then paste the picture.'); return null; }
  return id;
}
/** Ctrl+V anywhere. Text still goes into the field it was meant for. */
export function pasted(e) {
  const file = [...(e.clipboardData?.files ?? [])].find((f) => f.type.startsWith('image/'));
  if (viewing || !file || (e.target.closest?.('input, textarea, [contenteditable]') && e.clipboardData.types.includes('text/plain'))) return;
  e.preventDefault();
  const id = target();
  if (id != null) setPicture(id, file);
}
/** For the buttons. The browser may ask for permission to read the clipboard, or not allow it at all. */
export async function pastePicture(id) {
  let items;
  try { items = await navigator.clipboard.read(); } catch { return app.say('The browser didn’t allow reading the clipboard. Press Ctrl+V instead.'); }
  for (const i of items) { const type = i.types.find((t) => t.startsWith('image/')); if (type) return setPicture(id, await i.getType(type)); }
  app.say('There is no picture in the clipboard. Copy one first.');
}
