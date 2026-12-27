// Runs the website's library in the background of the page: opens the database, then answers the page's requests.
import { openDb } from './db.js';
import { createBackend } from './backend.js';

const idb = (mode, fn) => new Promise((resolve, reject) => {
  const r = indexedDB.open('pdf-library', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('folders');
  r.onerror = () => reject(r.error);
  r.onsuccess = () => { const db = r.result, q = fn(db.transaction('folders', mode).objectStore('folders')); q.onsuccess = () => { resolve(q.result); db.close(); }; q.onerror = () => { reject(q.error); db.close(); }; };
});
const handles = { get: (id) => idb('readonly', (s) => s.get(id)), put: (id, h) => idb('readwrite', (s) => s.put(h, id)), delete: (id) => idb('readwrite', (s) => s.delete(id)) };

const asked = new Map();
let seq = 0;
const LIMIT = { thumb: 90e3, text: 180e3, ocr: 240e3 };
function ask(op, args) {
  return new Promise((resolve, reject) => {
    const n = ++seq, timer = setTimeout(() => { asked.delete(n); reject(new Error('This took too long.')); }, LIMIT[op]);
    asked.set(n, (m) => { clearTimeout(timer); asked.delete(n); if (m.ok) resolve(m.value); else reject(new Error(m.error)); });
    postMessage({ ask: n, op, args });
  });
}
async function loadDefaults() {
  const get = async (p) => { const r = await fetch('/default-data/' + p); if (!r.ok) throw new Error(`${p}: ${r.status}`); return r.json(); };
  try { return { entries: await get('index.json'), tags: await get('tags.json').catch(() => []), text: (hash) => get(hash + '.json'), thumb: (hash) => `/default-data/${hash}.webp` }; } catch (e) { console.error('The Default PDFs could not be loaded:', e); return null; }
}
async function start() {
  const root = await navigator.storage.getDirectory(); // Fails in a private window in some browsers.
  const inbox = 'createWritable' in FileSystemFileHandle.prototype ? await root.getDirectoryHandle('Inbox', { create: true }) : null;
  const [db, defaults] = await Promise.all([openDb(), loadDefaults()]);
  return createBackend({ db, handles, inbox, defaults, ask, emit: (event, data = {}) => postMessage({ event, data }) });
}

// The database belongs to one tab at a time. A second tab waits here until the first one is closed.
let resolveStarted, rejectStarted;
const started = new Promise((a, b) => { resolveStarted = a; rejectStarted = b; });
started.catch(() => {});
const hold = (lock) => {
  if (!lock) { postMessage({ event: 'waiting' }); return navigator.locks.request('pdf-library', hold); }
  start().then(resolveStarted, rejectStarted);
  return new Promise(() => {});
};
navigator.locks.request('pdf-library', { ifAvailable: true }, (lock) => { if (lock) return hold(lock); hold(null); }).catch(rejectStarted);

addEventListener('message', async ({ data: m }) => {
  if (m.answer) return asked.get(m.answer)?.(m);
  try { postMessage({ id: m.id, ok: true, value: await (await started).handle(m.method, m.path, m.body) }); } catch (e) {
    if (!e.status) console.error(m.method, m.path, e);
    postMessage({ id: m.id, ok: false, status: e.status ?? 500, error: e.status ? e.message : 'Something went wrong while reading your library in this browser.' });
  }
});
started.catch((e) => { console.error(e); postMessage({ event: 'failed' }); });
