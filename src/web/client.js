// The page's side of the website version: passes requests to the worker, reads PDFs for it, and asks for folders.
import { fromEntry, fromInput, sameFolder } from './chosen.js';

const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
const open = new Map();
let seq = 0, heard = null;
const early = []; // Events from before the page is listening.

const tell = (event, data) => { if (heard) heard(event, data); else early.push([event, data]); };
worker.onmessage = async ({ data: m }) => {
  if (m.ask) {
    let out;
    try { out = { ok: true, value: await (await import('./reader.js')).ops[m.op](m.args) }; } catch (e) { out = { ok: false, error: e?.name === 'PasswordException' ? 'password' : String(e?.message ?? e) }; }
    return worker.postMessage({ answer: m.ask, ...out });
  }
  if (m.event) return tell(m.event, m.data);
  const done = open.get(m.id);
  open.delete(m.id);
  if (m.ok) done?.resolve(m.value); else done?.reject(Object.assign(new Error(m.error), { status: m.status }));
};
worker.onerror = (e) => { console.error(e); tell('failed'); };

export const request = (method, path, body) => new Promise((resolve, reject) => { const id = ++seq; open.set(id, { resolve, reject }); worker.postMessage({ id, method, path, body }); });
export function listen(fn) { heard = fn; for (const e of early.splice(0)) fn(...e); }

/** Remembering a folder needs Chrome or Edge. Other browsers hand over its files for this visit only. */
export const remembers = 'showDirectoryPicker' in window;
let choosing = null; // Ends the last choice that is still open.
/** Asks for a folder. Must be called from a click. Returns what the worker needs, or null when nothing was chosen. */
export async function pickFolder() {
  if (remembers) {
    try { return { handle: await showDirectoryPicker({ id: 'pdfs', mode: 'read' }) }; } catch (e) { if (e.name === 'AbortError') return null; throw new Error('That folder can’t be opened here. Browsers don’t allow some system folders.'); }
  }
  const list = await new Promise((resolve) => {
    choosing?.();
    // It has to be part of the page: Safari can throw away a loose one while its window is open, and the choice with it.
    const el = Object.assign(document.createElement('input'), { type: 'file', webkitdirectory: true, multiple: true, hidden: true });
    const done = (files) => { choosing = null; el.remove(); resolve(files); };
    choosing = () => done([]);
    el.onchange = () => done([...el.files]); el.oncancel = () => done([]);
    document.body.append(el);
    el.click();
  });
  const got = fromInput(list);
  if (got && !got.files.length) throw new Error(`No PDFs were found in “${got.name}” or its subfolders.`);
  return got;
}
/** Connects a folder again after the browser has closed. Must be called from a click. Returns false when it was turned down. */
export async function reconnect(f, keep) {
  // Safari and Firefox can't be asked for permission again, even for a folder that Safari once handed over. Its window has to open straight from the click.
  if (!remembers) {
    const got = await pickFolder();
    if (!got) return false;
    if (!sameFolder(f, got.name)) throw new Error(`That was “${got.name}”, but this is for “${f.name}”. If the folder was renamed or moved, press Relocate next to it in Settings → Folders.`);
    await request('POST', `/folders/${f.id}/connect`, { ...got, keep });
    return true;
  }
  const handle = await request('GET', `/folders/${f.id}/handle`);
  if (handle) { if (await handle.requestPermission({ mode: 'read' }) !== 'granted') return false; return !(await request('POST', `/folders/${f.id}/connect`, {}))?.offline; }
  return relocate(f);
}
/** Has the person choose where a folder is now. Must be called from a click. Returns false when nothing was chosen. */
export async function relocate(f) {
  const got = await pickFolder();
  if (!got) return false;
  await request('POST', `/folders/${f.id}/connect`, got);
  return true;
}
/** Folders dropped on the page, ready to be added. Must be called while the drop is being handled. */
export function droppedFolders(items) {
  if (remembers) return Promise.all([...items].map((i) => i.getAsFileSystemHandle?.().catch(() => null))).then((all) => all.filter((h) => h?.kind === 'directory').map((handle) => ({ handle })));
  return Promise.all([...items].map((i) => i.webkitGetAsEntry?.()).filter((e) => e?.isDirectory).map(fromEntry));
}
/** Opens the browser's file window in the folder of a file, or in a folder itself. No website can open Explorer or Finder. Must be called from a click. */
export async function showPlace(handle) {
  try { await showOpenFilePicker({ startIn: handle, types: [{ description: 'PDF', accept: { 'application/pdf': ['.pdf'] } }] }); } catch (e) { if (e.name !== 'AbortError') throw new Error('The browser couldn’t open that folder.'); } // What is chosen in it doesn't matter.
}
/** Asks the browser not to clear the library by itself when the disk fills up. */
export const persist = () => navigator.storage.persist?.().catch(() => {});

export function saveFile(name, blob) {
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60e3);
}
