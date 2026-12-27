// Finds and reads the PDFs in folders on this PC. Matching them to records is in shared/scan.js.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { scanFolder as scan, tidyInbox as tidy } from '../shared/scan.js';

export { createManual, placeFile } from '../shared/scan.js';

const key = (p) => (process.platform === 'win32' ? path.resolve(p).toLowerCase() : path.resolve(p));
export const isInside = (child, parent) => { const r = path.relative(key(parent), key(child)); return r === '' || (!r.startsWith('..' + path.sep) && r !== '..' && !path.isAbsolute(r)); };

export async function hashFile(file, gate) {
  const h = createHash('sha256');
  for await (const chunk of fs.createReadStream(file, { highWaterMark: 1 << 20 })) { h.update(chunk); if (gate) await gate(); }
  return h.digest('hex');
}

/** True when the folder can be read. A sleeping or missing network drive must not hang the page. */
export async function reachable(dir, ms = 3000) {
  let timer;
  const late = new Promise((r) => { timer = setTimeout(r, ms, false); });
  const ok = fsp.stat(dir).then((s) => s.isDirectory(), () => false);
  return Promise.race([ok, late]).finally(() => clearTimeout(timer));
}

export async function checkFolders(store) {
  const before = [...store.offline].sort().join();
  await Promise.all(store.all('SELECT id, path FROM folders').map(async (f) => { if (await reachable(f.path)) store.offline.delete(f.id); else store.offline.add(f.id); }));
  return before !== [...store.offline].sort().join();
}

async function walk(root, skip, unread) {
  const files = [], dirs = [root];
  while (dirs.length) {
    const dir = dirs.pop();
    let list;
    try { list = await fsp.readdir(dir, { withFileTypes: true }); } catch { unread.push(dir); continue; }
    for (const e of list) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) { if (!skip.has(key(full))) dirs.push(full); } else if (e.isFile() && /\.pdf$/i.test(e.name)) files.push(full);
    }
  }
  return files.sort();
}

/** How a scan reaches files on this PC. */
const io = { key, isInside, reachable: (f) => reachable(f.path, 15000), walk: (f, skip, unread) => walk(f.path, skip, unread), stat: (file) => fsp.stat(file), hash: hashFile };
export const scanFolder = (store, folder, opts) => scan(store, folder, { ...opts, io });

export const tidyInbox = (store) => tidy(store, { exists: (l) => fs.existsSync(l.other), remove: async (l, inbox) => { if (!isInside(l.path, inbox.path)) throw new Error('Not in the Inbox'); await fsp.rm(l.path, { force: true }); } });
