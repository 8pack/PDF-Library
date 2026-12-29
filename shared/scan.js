// Matches the PDFs in a folder to records by content (SHA-256). Shared by the helper and the website.
import { basename } from './library.js';

const hasUserData = (store, id) => {
  const m = store.row(id);
  return !!(m.brand || m.model || m.device || m.warranty || m.notes || m.favourite || m.thumb_kind !== 'page' || m.thumb_page !== 1
    || store.get('SELECT 1 FROM manual_tags WHERE manual_id = ?', id) || store.get('SELECT 1 FROM saved_pages WHERE manual_id = ?', id) || store.get('SELECT 1 FROM highlights WHERE manual_id = ?', id));
};

function copyDetails(store, from, to) {
  const a = store.row(from), b = store.row(to);
  store.run('UPDATE manuals SET brand = ?, model = ?, device = ?, warranty = ?, notes = ?, favourite = ?, thumb_kind = ?, thumb_page = ?, thumb_asset = ?, last_page = ?, opened_at = ?, thumb_state = \'pending\' WHERE id = ?',
    b.brand || a.brand, b.model || a.model, b.device || a.device, b.warranty || a.warranty, b.notes || a.notes, a.favourite | b.favourite, a.thumb_kind, a.thumb_page, a.thumb_asset, a.last_page, a.opened_at, to);
  store.run('INSERT OR IGNORE INTO manual_tags SELECT ?, tag_id FROM manual_tags WHERE manual_id = ?', to, from);
  store.run('INSERT OR IGNORE INTO saved_pages (manual_id, page, label, note) SELECT ?, page, label, note FROM saved_pages WHERE manual_id = ?', to, from);
  if (!store.get('SELECT 1 FROM highlights WHERE manual_id = ?', to)) store.run('INSERT INTO highlights (manual_id, page, color, text, note, rects) SELECT ?, page, color, text, note, rects FROM highlights WHERE manual_id = ?', to, from);
}

const byHash = (store, hash) => store.get('SELECT id FROM manuals WHERE hash = ?', hash)?.id;
const nameOf = (file) => basename(file).replace(/\.pdf$/i, '');
export function createManual(store, hash, file) {
  return Number(store.run('INSERT INTO manuals (hash, name, added_at) VALUES (?, ?, ?)', hash, nameOf(file), Date.now()).lastInsertRowid);
}
export function placeFile(store, manualId, folderId, file, st) {
  store.run('INSERT INTO locations (manual_id, folder_id, path, size, mtime, present) VALUES (?, ?, ?, ?, ?, 1) ON CONFLICT(path) DO UPDATE SET manual_id = excluded.manual_id, folder_id = excluded.folder_id, size = excluded.size, mtime = excluded.mtime, present = 1',
    manualId, folderId, file, st.size, Math.trunc(st.mtimeMs));
  store.run('UPDATE manuals SET name = ? WHERE id = ?', nameOf(file), manualId);
}

/**
 * Scans one folder. Never deletes a record: files that are gone are only marked absent.
 * io reaches the files: reachable(folder), walk(folder, skip, unread), stat(file), hash(file, gate), key(path) and isInside(child, parent).
 */
export async function scanFolder(store, folder, { io, gate = async () => {}, progress = () => {} } = {}) {
  const result = { folder: folder.name, found: 0, added: 0, updated: 0, missing: 0, unreadable: 0, offline: false };
  const { key, isInside } = io;
  if (!(await io.reachable(folder))) { store.offline.add(folder.id); result.offline = true; return result; }
  store.offline.delete(folder.id);
  const others = new Set(store.all('SELECT path FROM folders WHERE id != ?', folder.id).map((f) => key(f.path)));
  const unread = [], files = await io.walk(folder, others, unread);
  const known = new Map(store.all('SELECT l.*, m.hash FROM locations l JOIN manuals m ON m.id = l.manual_id').map((l) => [key(l.path), l]));
  const changed = [], fresh = new Set(), seen = new Set();
  result.found = files.length;
  for (let i = 0; i < files.length; i++) {
    await gate();
    const file = files[i];
    progress({ done: i, total: files.length, name: nameOf(file) });
    let st, hash;
    try { st = await io.stat(file); } catch { result.unreadable++; seen.add(key(file)); continue; }
    seen.add(key(file));
    const loc = known.get(key(file));
    if (loc && loc.size === st.size && loc.mtime === Math.trunc(st.mtimeMs)) {
      if (!loc.present || loc.folder_id !== folder.id || loc.path !== file) { store.run('UPDATE locations SET present = 1, folder_id = ?, path = ? WHERE id = ?', folder.id, file, loc.id); }
      continue;
    }
    try { hash = await io.hash(file, gate); } catch { result.unreadable++; continue; }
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
  if (!(await io.reachable(folder))) { store.offline.add(folder.id); result.offline = true; return result; }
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
export async function tidyInbox(store, { exists, remove }) {
  const inbox = store.get('SELECT * FROM folders WHERE kind = \'inbox\'');
  if (!inbox) return 0;
  let n = 0;
  for (const l of store.all('SELECT i.id, i.path, o.path other, o.folder_id FROM locations i JOIN locations o ON o.manual_id = i.manual_id AND o.present = 1 JOIN folders f ON f.id = o.folder_id AND f.kind = \'folder\' WHERE i.folder_id = ? GROUP BY i.id', inbox.id)) {
    if (store.offline.has(l.folder_id) || !(await exists(l))) continue;
    try { await remove(l, inbox); } catch { continue; }
    store.run('DELETE FROM locations WHERE id = ?', l.id);
    n++;
  }
  return n;
}
