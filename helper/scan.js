// Finds PDFs in a folder and matches them to records by content (SHA-256).
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';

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

const hasUserData = (store, id) => {
  const m = store.row(id);
  return !!(m.brand || m.model || m.device || m.warranty || m.notes || m.favourite || m.thumb_kind !== 'page' || m.thumb_page !== 1
    || store.get('SELECT 1 FROM manual_tags WHERE manual_id = ?', id) || store.get('SELECT 1 FROM saved_pages WHERE manual_id = ?', id));
};

function copyDetails(store, from, to) {
  const a = store.row(from), b = store.row(to);
  store.run('UPDATE manuals SET brand = ?, model = ?, device = ?, warranty = ?, notes = ?, favourite = ?, thumb_kind = ?, thumb_page = ?, thumb_asset = ?, last_page = ?, opened_at = ?, thumb_state = \'pending\' WHERE id = ?',
    b.brand || a.brand, b.model || a.model, b.device || a.device, b.warranty || a.warranty, b.notes || a.notes, a.favourite | b.favourite, a.thumb_kind, a.thumb_page, a.thumb_asset, a.last_page, a.opened_at, to);
  store.run('INSERT OR IGNORE INTO manual_tags SELECT ?, tag_id FROM manual_tags WHERE manual_id = ?', to, from);
  store.run('INSERT OR IGNORE INTO saved_pages (manual_id, page, label) SELECT ?, page, label FROM saved_pages WHERE manual_id = ?', to, from);
}

const byHash = (store, hash) => store.get('SELECT id FROM manuals WHERE hash = ?', hash)?.id;
const nameOf = (file) => path.basename(file).replace(/\.pdf$/i, '');
export function createManual(store, hash, file) {
  return Number(store.run('INSERT INTO manuals (hash, name, added_at) VALUES (?, ?, ?)', hash, nameOf(file), Date.now()).lastInsertRowid);
}
export function placeFile(store, manualId, folderId, file, st) {
  store.run('INSERT INTO locations (manual_id, folder_id, path, size, mtime, present) VALUES (?, ?, ?, ?, ?, 1) ON CONFLICT(path) DO UPDATE SET manual_id = excluded.manual_id, folder_id = excluded.folder_id, size = excluded.size, mtime = excluded.mtime, present = 1',
    manualId, folderId, file, st.size, Math.trunc(st.mtimeMs));
  store.run('UPDATE manuals SET name = ? WHERE id = ?', nameOf(file), manualId);
}

/** Scans one folder. Never deletes a record: files that are gone are only marked absent. */
export async function scanFolder(store, folder, { gate = async () => {}, progress = () => {} } = {}) {
  const result = { folder: folder.name, found: 0, added: 0, updated: 0, missing: 0, unreadable: 0, offline: false };
  if (!(await reachable(folder.path, 15000))) { store.offline.add(folder.id); result.offline = true; return result; }
  store.offline.delete(folder.id);
  const others = new Set(store.all('SELECT path FROM folders WHERE id != ?', folder.id).map((f) => key(f.path)));
  const unread = [], files = await walk(folder.path, others, unread);
  const known = new Map(store.all('SELECT l.*, m.hash FROM locations l JOIN manuals m ON m.id = l.manual_id').map((l) => [key(l.path), l]));
  const changed = [], fresh = new Set(), seen = new Set();
  result.found = files.length;
  for (let i = 0; i < files.length; i++) {
    await gate();
    const file = files[i];
    progress({ done: i, total: files.length, name: nameOf(file) });
    let st, hash;
    try { st = await fsp.stat(file); } catch { result.unreadable++; seen.add(key(file)); continue; }
    seen.add(key(file));
    const loc = known.get(key(file));
    if (loc && loc.size === st.size && loc.mtime === Math.trunc(st.mtimeMs)) {
      if (!loc.present || loc.folder_id !== folder.id || loc.path !== file) { store.run('UPDATE locations SET present = 1, folder_id = ?, path = ? WHERE id = ?', folder.id, file, loc.id); }
      continue;
    }
    try { hash = await hashFile(file, gate); } catch { result.unreadable++; continue; }
    if (loc && loc.hash === hash) { placeFile(store, loc.manual_id, folder.id, file, st); continue; }
    // A different file at a known path is settled at the end, once every moved file has been matched.
    if (loc) { changed.push({ file, st, hash, loc }); continue; }
    store.tx(() => {
      let id = byHash(store, hash);
      if (!id) { id = createManual(store, hash, file); fresh.add(id); result.added++; }
      placeFile(store, id, folder.id, file, st);
    });
  }
  // The drive may have been pulled out during the scan. Only then would everything look missing.
  if (!(await reachable(folder.path, 15000))) { store.offline.add(folder.id); result.offline = true; return result; }
  store.tx(() => {
    for (const l of store.all('SELECT id, path FROM locations WHERE folder_id = ? AND present = 1', folder.id)) {
      if (seen.has(key(l.path)) || unread.some((d) => isInside(l.path, d))) continue;
      store.run('UPDATE locations SET present = 0 WHERE id = ?', l.id);
      result.missing++;
    }
    for (const { file, st, hash, loc } of changed) {
      const old = loc.manual_id, elsewhere = !!store.get('SELECT 1 FROM locations WHERE manual_id = ? AND id != ? AND present = 1', old, loc.id);
      let id = byHash(store, hash);
      result.updated++;
      if (!id && !elsewhere) {
        // A newer edition in the same place: same record, so its tags and notes stay.
        store.run('UPDATE manuals SET hash = ?, pages = NULL, problem = NULL, thumb_state = \'pending\', text_state = \'pending\' WHERE id = ?', hash, old);
        store.run('DELETE FROM page_text WHERE manual_id = ?', old);
        id = old;
      } else {
        if (!id) { id = createManual(store, hash, file); fresh.add(id); }
        // The old file still exists somewhere else, so the newer edition gets its own copy of the details.
        if (id !== old && loc.present && (fresh.has(id) || !hasUserData(store, id))) copyDetails(store, old, id);
      }
      placeFile(store, id, folder.id, file, st);
    }
    store.run('UPDATE folders SET scanned_at = ? WHERE id = ?', Date.now(), folder.id);
  });
  result.unreadable += unread.length;
  return result;
}

/** Removes copies in the Inbox once the same PDF is found in a real folder. */
export async function tidyInbox(store) {
  const inbox = store.get('SELECT * FROM folders WHERE kind = \'inbox\'');
  if (!inbox) return 0;
  let n = 0;
  for (const l of store.all(`SELECT i.id, i.path, o.path other, o.folder_id FROM locations i JOIN locations o ON o.manual_id = i.manual_id AND o.folder_id != i.folder_id AND o.present = 1 WHERE i.folder_id = ? GROUP BY i.id`, inbox.id)) {
    if (store.offline.has(l.folder_id) || !isInside(l.path, inbox.path) || !fs.existsSync(l.other)) continue;
    try { await fsp.rm(l.path, { force: true }); } catch { continue; }
    store.run('DELETE FROM locations WHERE id = ?', l.id);
    n++;
  }
  return n;
}
