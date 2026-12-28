// The page's side of the website version: passes requests to the worker, reads PDFs for it, and asks for folders.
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
/** Asks for a folder. Must be called from a click. Returns what the worker needs, or null when nothing was chosen. */
export async function pickFolder() {
  if (remembers) {
    try { return { handle: await showDirectoryPicker({ id: 'pdfs', mode: 'read' }) }; } catch (e) { if (e.name === 'AbortError') return null; throw new Error('That folder can’t be opened here. Browsers don’t allow some system folders.'); }
  }
  const list = await new Promise((resolve) => {
    const el = Object.assign(document.createElement('input'), { type: 'file', webkitdirectory: true, multiple: true });
    el.onchange = () => resolve([...el.files]); el.oncancel = () => resolve([]);
    el.click();
  });
  if (!list.length) return null;
  const at = (f) => f.webkitRelativePath || f.name;
  return { name: at(list[0]).split('/')[0], files: list.filter((f) => /\.pdf$/i.test(f.name)).map((f) => ({ path: at(f).split('/').slice(1).join('/') || f.name, file: f })) };
}
/** Connects a folder again after the browser has closed. Must be called from a click. Returns false when it was turned down. */
export async function reconnect(f) {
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
/** Folders dropped on the page, where the browser can say so. Must be called while the drop is being handled. */
export const droppedFolders = (items) => Promise.all([...items].map((i) => i.getAsFileSystemHandle?.().catch(() => null))).then((all) => all.filter((h) => h?.kind === 'directory'));
/** Asks the browser not to clear the library by itself when the disk fills up. */
export const persist = () => navigator.storage.persist?.().catch(() => {});

export function saveFile(name, blob) {
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60e3);
}
