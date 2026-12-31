// All reads and writes of the library's SQLite database. Shared by the helper (Node's SQLite) and the website (SQLite inside the browser).
import { exact, howFrom, look, pattern, snippet } from './find.js';
import { cleanSearches } from './searches.js';
import { suggest } from './suggest.js';
import { rotated } from './turn.js';

const SOFT_COLORS = 13; // The numbered colours in src/lib/icons.js. Any other colour is kept as #rrggbb.
export const DEFAULT_SETTINGS = {
  theme: 'system', border: 'auto', view: 'large', sort: 'name', group: false, folders: false, brands: false, // Grouping: group is by device, folders by folder, brands by brand.
  withDefault: false, hideDefault: false, // Website only. PDFs that are only in Default: whether All PDFs has them, and whether they are left out everywhere.
  leftOpen: true, rightOpen: true,
  pages: 'one', darkPages: false, // The viewer: one page, all of them below each other (scroll), or two side by side.
  searches: [], // See searches.js.
  pauseHidden: true, pauseGames: true, games: [], paused: false, autoScan: true,
  phoneEnabled: false, phonePin: null, // Phones and other PCs.
  autoBackup: true, backupFolder: '', // PC only. Where a second copy of each backup goes.
};
// Settings that a backup carries. Network access and where backups go are left out on purpose.
const BACKUP_SETTINGS = ['theme', 'border', 'view', 'sort', 'group', 'folders', 'brands', 'withDefault', 'hideDefault', 'leftOpen', 'rightOpen', 'pages', 'darkPages', 'searches', 'pauseHidden', 'pauseGames', 'games', 'autoScan'];
export const HIGHLIGHTS = ['yellow', 'green', 'blue', 'pink'];

export const SCHEMA = `
CREATE TABLE IF NOT EXISTS manuals (
  id INTEGER PRIMARY KEY, hash TEXT NOT NULL UNIQUE, name TEXT NOT NULL DEFAULT '',
  pages INTEGER, brand TEXT NOT NULL DEFAULT '', model TEXT NOT NULL DEFAULT '',
  device TEXT NOT NULL DEFAULT '', warranty TEXT NOT NULL DEFAULT '', notes TEXT NOT NULL DEFAULT '',
  favourite INTEGER NOT NULL DEFAULT 0,
  thumb_kind TEXT NOT NULL DEFAULT 'page', thumb_page INTEGER NOT NULL DEFAULT 1, thumb_asset INTEGER,
  last_page INTEGER NOT NULL DEFAULT 1, added_at INTEGER NOT NULL, opened_at INTEGER NOT NULL DEFAULT 0,
  thumb_state TEXT NOT NULL DEFAULT 'pending', text_state TEXT NOT NULL DEFAULT 'pending', problem TEXT
);
CREATE TABLE IF NOT EXISTS folders (
  id INTEGER PRIMARY KEY, path TEXT NOT NULL UNIQUE COLLATE NOCASE, name TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'folder', scanned_at INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS locations (
  id INTEGER PRIMARY KEY, manual_id INTEGER NOT NULL REFERENCES manuals(id) ON DELETE CASCADE,
  folder_id INTEGER NOT NULL REFERENCES folders(id) ON DELETE CASCADE,
  path TEXT NOT NULL UNIQUE COLLATE NOCASE, size INTEGER NOT NULL, mtime INTEGER NOT NULL,
  present INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS loc_manual ON locations(manual_id);
CREATE INDEX IF NOT EXISTS loc_folder ON locations(folder_id);
CREATE TABLE IF NOT EXISTS assets (id INTEGER PRIMARY KEY, mime TEXT NOT NULL, data BLOB NOT NULL);
CREATE TABLE IF NOT EXISTS tags (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE,
  color INTEGER NOT NULL DEFAULT 7, icon TEXT NOT NULL DEFAULT 'None', asset INTEGER
);
CREATE TABLE IF NOT EXISTS manual_tags (
  manual_id INTEGER NOT NULL REFERENCES manuals(id) ON DELETE CASCADE,
  tag_id INTEGER NOT NULL REFERENCES tags(id) ON DELETE CASCADE, PRIMARY KEY (manual_id, tag_id)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS folder_tags (
  folder_id INTEGER NOT NULL REFERENCES folders(id) ON DELETE CASCADE,
  tag_id INTEGER NOT NULL REFERENCES tags(id) ON DELETE CASCADE, PRIMARY KEY (folder_id, tag_id)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS saved_pages (
  id INTEGER PRIMARY KEY, manual_id INTEGER NOT NULL REFERENCES manuals(id) ON DELETE CASCADE,
  page INTEGER NOT NULL, label TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', UNIQUE (manual_id, page)
);
-- rects: [[x1, y1, x2, y2], ...] in the PDF's own measure, so they fit at any size and however the page is turned.
CREATE TABLE IF NOT EXISTS highlights (
  id INTEGER PRIMARY KEY, manual_id INTEGER NOT NULL REFERENCES manuals(id) ON DELETE CASCADE,
  page INTEGER NOT NULL, color TEXT NOT NULL, text TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', rects TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS highlight_manual ON highlights(manual_id);
-- PDFs that get no more suggestions for their product info.
CREATE TABLE IF NOT EXISTS unsuggested (manual_id INTEGER PRIMARY KEY REFERENCES manuals(id) ON DELETE CASCADE);
-- Pages turned by hand, in degrees clockwise. Page 0 is the whole PDF.
CREATE TABLE IF NOT EXISTS rotations (
  manual_id INTEGER NOT NULL REFERENCES manuals(id) ON DELETE CASCADE,
  page INTEGER NOT NULL, angle INTEGER NOT NULL, PRIMARY KEY (manual_id, page)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS page_text (
  id INTEGER PRIMARY KEY, manual_id INTEGER NOT NULL REFERENCES manuals(id) ON DELETE CASCADE,
  page INTEGER NOT NULL, text TEXT NOT NULL, source TEXT NOT NULL DEFAULT 'pdf',
  needs_ocr INTEGER NOT NULL DEFAULT 0, cjk INTEGER NOT NULL DEFAULT 0, UNIQUE (manual_id, page)
);
CREATE INDEX IF NOT EXISTS text_ocr ON page_text(needs_ocr) WHERE needs_ocr = 1;
CREATE VIRTUAL TABLE IF NOT EXISTS page_fts USING fts5(text, content='page_text', content_rowid='id', tokenize='unicode61 remove_diacritics 2');
-- Japanese and Chinese have no spaces between words, so they get a three-character index.
CREATE VIRTUAL TABLE IF NOT EXISTS page_tri USING fts5(text, content='page_text', content_rowid='id', tokenize='trigram');
CREATE TRIGGER IF NOT EXISTS text_ai AFTER INSERT ON page_text BEGIN
  INSERT INTO page_fts(rowid, text) VALUES (new.id, new.text); END;
CREATE TRIGGER IF NOT EXISTS text_ad AFTER DELETE ON page_text BEGIN
  INSERT INTO page_fts(page_fts, rowid, text) VALUES ('delete', old.id, old.text); END;
CREATE TRIGGER IF NOT EXISTS text_au AFTER UPDATE OF text ON page_text BEGIN
  INSERT INTO page_fts(page_fts, rowid, text) VALUES ('delete', old.id, old.text);
  INSERT INTO page_fts(rowid, text) VALUES (new.id, new.text); END;
CREATE TRIGGER IF NOT EXISTS tri_ai AFTER INSERT ON page_text WHEN new.cjk = 1 BEGIN
  INSERT INTO page_tri(rowid, text) VALUES (new.id, new.text); END;
CREATE TRIGGER IF NOT EXISTS tri_ad AFTER DELETE ON page_text WHEN old.cjk = 1 BEGIN
  INSERT INTO page_tri(page_tri, rowid, text) VALUES ('delete', old.id, old.text); END;
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
PRAGMA user_version = 1;
`;

const CJK = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/;
const quote = (s) => '"' + s.replaceAll('"', '""') + '"';
const now = () => Date.now();
export const basename = (p) => p.replace(/[\\/]+$/, '').split(/[\\/]/).pop();
const toBase64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 32768) s += String.fromCharCode(...u8.subarray(i, i + 32768)); return btoa(s); };
const fromBase64 = (s) => { try { return Uint8Array.from(atob(s), (c) => c.charCodeAt(0)); } catch { return new Uint8Array(); } };
const cleanRects = (v) => (Array.isArray(v) ? v : []).filter((r) => Array.isArray(r) && r.length === 4 && r.every(Number.isFinite)).slice(0, 500).map((r) => r.map((n) => Math.round(n * 100) / 100));
const TEXT_FIELDS = ['brand', 'model', 'device', 'warranty', 'notes'];

/** One search word as a safe FTS5 expression. "E24" also finds "E 24" and "DW-400" also finds "DW400". */
export function ftsWord(word, last) {
  const forms = new Set([word]);
  const split = word.match(/^([\p{L}]{1,4})[-:. ]?(\d+)$/u);
  if (split) { forms.add(split[1] + split[2]); forms.add(split[1] + ' ' + split[2]); }
  const joined = word.replace(/[-_./]/g, '');
  if (/\d/.test(word) && joined) forms.add(joined);
  // The last word may still be half typed, so it matches as a beginning.
  return '(' + [...forms].map((f) => quote(f) + (last ? '*' : '')).join(' OR ') + ')';
}

export class Library {
  /** db needs exec(sql) and prepare(sql), which gives all, get, run and iterate as Node's SQLite does. */
  constructor(db) {
    this.db = db;
    this.db.exec(SCHEMA);
    if (!this.db.prepare("SELECT name FROM pragma_table_info('saved_pages') WHERE name = 'note'").all().length) this.db.exec("ALTER TABLE saved_pages ADD COLUMN note TEXT NOT NULL DEFAULT ''"); // From before saved pages had notes.
    this.cache = new Map();
    /** Folder ids whose root can't be reached right now, such as an unplugged drive. */
    this.offline = new Set();
  }
  close() { this.db.close(); }
  q(sql) {
    let s = this.cache.get(sql);
    if (!s) this.cache.set(sql, (s = this.db.prepare(sql)));
    return s;
  }
  all(sql, ...a) { return this.q(sql).all(...a); }
  get(sql, ...a) { return this.q(sql).get(...a); }
  run(sql, ...a) { return this.q(sql).run(...a); }
  tx(fn) {
    if (this.inTx) return fn();
    this.db.exec('BEGIN IMMEDIATE'); this.inTx = true;
    try { const r = fn(); this.db.exec('COMMIT'); return r; } catch (e) { this.db.exec('ROLLBACK'); throw e; } finally { this.inTx = false; }
  }

  // ---- settings
  settings() {
    const s = { ...DEFAULT_SETTINGS };
    for (const r of this.all('SELECT key, value FROM settings')) s[r.key] = JSON.parse(r.value);
    return s;
  }
  setSettings(patch) {
    this.tx(() => { for (const [k, v] of Object.entries(patch)) if (k in DEFAULT_SETTINGS) this.run('INSERT INTO settings VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', k, JSON.stringify(k === 'searches' ? cleanSearches(v) : v)); });
  }
  publicSettings() { const { phonePin, ...s } = this.settings(); return { ...s, phonePinSet: !!phonePin }; }

  // ---- library
  folders() {
    const tags = Map.groupBy(this.all('SELECT * FROM folder_tags'), (r) => r.folder_id);
    const counts = new Map(this.all('SELECT folder_id, count(DISTINCT manual_id) n FROM locations GROUP BY folder_id').map((r) => [r.folder_id, r.n]));
    return this.all('SELECT * FROM folders ORDER BY kind = \'inbox\', name COLLATE NOCASE').map((f) => ({
      id: f.id, path: f.path, name: f.name, kind: f.kind, offline: this.offline.has(f.id), scannedAt: f.scanned_at,
      count: counts.get(f.id) ?? 0, tags: (tags.get(f.id) ?? []).map((t) => t.tag_id),
    }));
  }
  tags() {
    return this.all('SELECT * FROM tags ORDER BY name COLLATE NOCASE')
      .map((t) => ({ id: t.id, name: t.name, color: t.color, icon: t.icon, asset: t.asset }));
  }
  manuals(onlyId) {
    const where = onlyId ? 'WHERE manual_id = ' + Number(onlyId) : '';
    const byManual = (rows) => Map.groupBy(rows, (r) => r.manual_id);
    const locs = byManual(this.db.prepare(`SELECT l.*, f.name folder, f.kind FROM locations l JOIN folders f ON f.id = l.folder_id ${where} ORDER BY l.id`).all());
    const tags = byManual(this.db.prepare(`SELECT * FROM manual_tags ${where}`).all());
    const saved = byManual(this.db.prepare(`SELECT * FROM saved_pages ${where} ORDER BY page`).all());
    const turned = byManual(this.db.prepare(`SELECT * FROM rotations ${where}`).all());
    const marks = byManual(this.db.prepare(`SELECT * FROM highlights ${where} ORDER BY page, id`).all());
    const out = [];
    for (const m of this.db.prepare(`SELECT * FROM manuals ${onlyId ? 'WHERE id = ' + Number(onlyId) : ''}`).all()) {
      const l = locs.get(m.id);
      if (!l) continue; // Kept in the database, but none of its folders are in the library.
      const rank = (x) => (x.present ? 0 : 4) + (this.offline.has(x.folder_id) ? 2 : 0) + (x.kind === 'folder' ? 0 : 1);
      l.sort((a, b) => rank(a) - rank(b));
      const best = l[0], own = l.filter((x) => x.kind !== 'default');
      out.push({
        id: m.id, name: basename(best.path).replace(/\.pdf$/i, ''), path: best.path, folderId: best.folder_id, folder: best.folder,
        folderIds: [...new Set(l.filter((x) => x.present || x === best).map((x) => x.folder_id))],
        copies: l.filter((x) => x.present && x !== best).map((x) => x.path),
        lost: own.some((x) => x.present) ? null : own[0]?.path ?? (best.present ? null : best.path), // Where the original was, once it is gone.
        state: !best.present ? 'missing' : this.offline.has(best.folder_id) ? 'offline' : 'ok',
        pages: m.pages, brand: m.brand, model: m.model, device: m.device, warranty: m.warranty, notes: m.notes, favourite: !!m.favourite,
        thumb: { kind: m.thumb_kind, page: m.thumb_page, asset: m.thumb_asset, ready: m.thumb_state === 'done', v: m.hash.slice(0, 8) + '-' + m.thumb_page },
        lastPage: m.last_page, addedAt: m.added_at, openedAt: m.opened_at, problem: m.problem, textState: m.text_state,
        tags: (tags.get(m.id) ?? []).map((t) => t.tag_id), saved: (saved.get(m.id) ?? []).map((s) => ({ id: s.id, page: s.page, label: s.label, note: s.note })),
        highlights: (marks.get(m.id) ?? []).map(({ manual_id, rects, ...h }) => ({ ...h, rects: JSON.parse(rects) })),
        turned: Object.fromEntries((turned.get(m.id) ?? []).map((r) => [r.page, r.angle])),
      });
    }
    return out;
  }
  manual(id) { return this.manuals(id)[0]; }
  row(id) { return this.get('SELECT * FROM manuals WHERE id = ?', id); }

  updateManual(id, p) {
    this.tx(() => {
      for (const f of TEXT_FIELDS) if (typeof p[f] === 'string') this.run(`UPDATE manuals SET ${f} = ? WHERE id = ?`, p[f].slice(0, 20000), id);
      if (typeof p.favourite === 'boolean') this.run('UPDATE manuals SET favourite = ? WHERE id = ?', +p.favourite, id);
      if (Number.isInteger(p.lastPage) && p.lastPage > 0) this.run('UPDATE manuals SET last_page = ? WHERE id = ?', p.lastPage, id);
      if (p.opened) this.run('UPDATE manuals SET opened_at = ? WHERE id = ?', now(), id);
      if (p.thumb) this.setThumb(id, p.thumb);
      if (p.rotate) this.setTurned(id, rotated(this.turned(id), p.rotate));
    });
  }
  turned(id) { return Object.fromEntries(this.all('SELECT page, angle FROM rotations WHERE manual_id = ?', id).map((r) => [r.page, r.angle])); }
  setTurned(id, turned) {
    this.run('DELETE FROM rotations WHERE manual_id = ?', id);
    for (const [page, angle] of Object.entries(turned)) this.run('INSERT INTO rotations VALUES (?, ?, ?)', id, Number(page), angle);
  }
  setThumb(id, { kind, page, asset }) {
    if (!['page', 'image', 'icon'].includes(kind)) return;
    const old = this.row(id);
    if (!old) return;
    const pg = Number.isInteger(page) && page > 0 ? Math.min(page, old.pages ?? page) : old.thumb_page;
    const as = Number.isInteger(asset) ? asset : old.thumb_asset;
    if (kind === 'image' && !as) return;
    this.run('UPDATE manuals SET thumb_kind = ?, thumb_page = ?, thumb_asset = ?, thumb_state = CASE WHEN thumb_page = ? THEN thumb_state ELSE \'pending\' END WHERE id = ?', kind, pg, as, pg, id);
  }
  forget(id) {
    // Only records whose file is gone can be removed, and only when asked for by name.
    if (this.manual(id)?.state !== 'missing') return false;
    this.run('DELETE FROM manuals WHERE id = ?', id);
    return true;
  }

  // ---- tags
  tagByName(name) { return this.get('SELECT * FROM tags WHERE name = ?', name); }
  ensureTag(name) {
    name = name.trim().slice(0, 60);
    if (!name) return null;
    return this.tagByName(name)?.id ?? Number(this.run('INSERT INTO tags (name) VALUES (?)', name).lastInsertRowid);
  }
  updateTag(id, p) {
    if (typeof p.name === 'string' && p.name.trim()) {
      const other = this.tagByName(p.name.trim());
      if (other && other.id !== id) throw Object.assign(new Error('Another tag already has that name.'), { status: 409 });
      const was = this.get('SELECT name FROM tags WHERE id = ?', id)?.name, name = p.name.trim().slice(0, 60);
      this.run('UPDATE tags SET name = ? WHERE id = ?', name, id);
      if (was !== name) this.changeSearches((s) => ({ ...s, tags: s.tags.map((t) => (t === was ? name : t)) }));
    }
    if ((Number.isInteger(p.color) && p.color >= 0 && p.color < SOFT_COLORS) || /^#[0-9a-f]{6}$/i.test(p.color)) this.run('UPDATE tags SET color = ? WHERE id = ?', typeof p.color === 'string' ? p.color.toLowerCase() : p.color, id);
    if (typeof p.icon === 'string') this.run('UPDATE tags SET icon = ?, asset = NULL WHERE id = ?', p.icon.slice(0, 40), id);
    if (Number.isInteger(p.asset)) this.run('UPDATE tags SET asset = ? WHERE id = ?', p.asset, id);
  }
  /** Saved searches follow a tag or folder that gets another name or place. */
  changeSearches(fn) { const { searches } = this.settings(); if (searches.length) this.setSettings({ searches: searches.map(fn) }); }
  deleteTag(id) {
    const tag = this.get('SELECT * FROM tags WHERE id = ?', id);
    if (!tag) return null;
    const snap = { tag: { ...tag }, manuals: this.all('SELECT manual_id FROM manual_tags WHERE tag_id = ?', id).map((r) => r.manual_id), folders: this.all('SELECT folder_id FROM folder_tags WHERE tag_id = ?', id).map((r) => r.folder_id) };
    this.run('DELETE FROM tags WHERE id = ?', id);
    return snap;
  }
  restoreTag({ tag, manuals = [], folders = [] }) {
    return this.tx(() => {
      const id = this.ensureTag(String(tag.name));
      this.updateTag(id, { color: tag.color, icon: tag.icon });
      if (tag.asset) this.updateTag(id, { asset: tag.asset });
      for (const m of manuals) this.run('INSERT OR IGNORE INTO manual_tags SELECT id, ? FROM manuals WHERE id = ?', id, m);
      for (const f of folders) this.run('INSERT OR IGNORE INTO folder_tags SELECT id, ? FROM folders WHERE id = ?', id, f);
      return id;
    });
  }
  tagManuals(ids, { add = [], remove = [] }) {
    this.tx(() => {
      for (const m of ids) {
        for (const t of add) this.run('INSERT OR IGNORE INTO manual_tags SELECT m.id, t.id FROM manuals m, tags t WHERE m.id = ? AND t.id = ?', m, t);
        for (const t of remove) this.run('DELETE FROM manual_tags WHERE manual_id = ? AND tag_id = ?', m, t);
      }
    });
  }
  tagFolder(id, { add = [], remove = [] }) {
    this.tx(() => {
      for (const t of add) this.run('INSERT OR IGNORE INTO folder_tags SELECT f.id, t.id FROM folders f, tags t WHERE f.id = ? AND t.id = ?', id, t);
      for (const t of remove) this.run('DELETE FROM folder_tags WHERE folder_id = ? AND tag_id = ?', id, t);
    });
  }
  addAsset(mime, data) { return Number(this.run('INSERT INTO assets (mime, data) VALUES (?, ?)', mime, data).lastInsertRowid); }
  asset(id) { return this.get('SELECT * FROM assets WHERE id = ?', id); }

  // ---- saved pages
  /** Saves a page, or changes one that is saved already. What isn't given stays as it is. */
  savePage(manualId, page, { label, note } = {}) {
    const old = this.get('SELECT label, note FROM saved_pages WHERE manual_id = ? AND page = ?', manualId, page);
    this.run('INSERT INTO saved_pages (manual_id, page, label, note) VALUES (?, ?, ?, ?) ON CONFLICT(manual_id, page) DO UPDATE SET label = excluded.label, note = excluded.note',
      manualId, page, (typeof label === 'string' ? label.trim().slice(0, 200) : old?.label) || 'Page ' + page, typeof note === 'string' ? note.trim().slice(0, 5000) : old?.note ?? '');
  }
  deleteSavedPage(manualId, id) { this.run('DELETE FROM saved_pages WHERE id = ? AND manual_id = ?', id, manualId); }

  // ---- highlights
  addHighlight(manualId, { page, color, text, rects, note }) {
    this.run('INSERT INTO highlights (manual_id, page, color, text, note, rects) VALUES (?, ?, ?, ?, ?, ?)', manualId, page, HIGHLIGHTS.includes(color) ? color : HIGHLIGHTS[0], String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, 5000), String(note ?? '').trim().slice(0, 5000), JSON.stringify(cleanRects(rects)));
  }
  updateHighlight(manualId, id, { color, note }) {
    if (HIGHLIGHTS.includes(color)) this.run('UPDATE highlights SET color = ? WHERE id = ? AND manual_id = ?', color, id, manualId);
    if (typeof note === 'string') this.run('UPDATE highlights SET note = ? WHERE id = ? AND manual_id = ?', note.trim().slice(0, 5000), id, manualId);
  }
  deleteHighlight(manualId, id) { this.run('DELETE FROM highlights WHERE id = ? AND manual_id = ?', id, manualId); }

  // ---- suggested product info
  suggestions() {
    const text = new Map(), off = new Set(this.all('SELECT manual_id FROM unsuggested').map((r) => r.manual_id)), folder = new Map(this.folders().map((f) => [f.id, f]));
    for (const r of this.q('SELECT manual_id, substr(text, 1, 4000) text FROM page_text WHERE page <= 3 ORDER BY manual_id, page').iterate()) text.set(r.manual_id, (text.get(r.manual_id) ?? '') + '\n' + r.text);
    const found = suggest(this.manuals().map((m) => { const f = folder.get(m.folderId); return { id: m.id, name: m.name, brand: m.brand.trim(), model: m.model.trim(), device: m.device.trim(), dir: m.path.replace(/[^\\/]+$/, ''), folders: [f.name, ...m.path.slice(f.path.length + 1).split(/[\\/]/).slice(0, -1)], text: text.get(m.id) ?? '' }; }));
    return found.filter((s) => !off.has(s.id));
  }
  /** items: [{ id, brand, model, device }] with what was accepted. off: ids that shouldn't be suggested again, on: ids that may be again. */
  answerSuggestions({ items = [], off = [], on = [] }) {
    this.tx(() => {
      for (const { id, brand, model, device } of items) this.updateManual(id, { brand, model, device });
      for (const id of off) this.run('INSERT OR IGNORE INTO unsuggested SELECT id FROM manuals WHERE id = ?', id);
      for (const id of on) this.run('DELETE FROM unsuggested WHERE manual_id = ?', id);
    });
  }

  // ---- background work, worked out from the state of each record so it survives a restart
  nextJob(skip = new Set()) {
    const from = `FROM manuals m JOIN locations l ON l.manual_id = m.id AND l.present = 1 JOIN folders f ON f.id = l.folder_id`;
    const pick = (rows) => rows.find((r) => !skip.has(r.id) && !this.offline.has(r.folder_id));
    const cols = 'm.id, m.hash, m.pages, m.thumb_page, l.path, l.folder_id, f.path root';
    const some = (sql) => { for (const r of this.q(sql).iterate()) if (pick([r])) return { ...r }; };
    const thumb = some(`SELECT ${cols} ${from} WHERE m.thumb_state = 'pending' ORDER BY m.id`);
    if (thumb) return { kind: 'thumb', ...thumb };
    const text = some(`SELECT ${cols}, (SELECT coalesce(max(page), 0) FROM page_text p WHERE p.manual_id = m.id) done ${from} WHERE m.text_state = 'pending' AND m.pages IS NOT NULL ORDER BY m.id`);
    if (text) return { kind: 'text', ...text };
    const ocr = some(`SELECT ${cols}, p.page ${from} JOIN page_text p ON p.manual_id = m.id AND p.needs_ocr = 1 ORDER BY m.id, p.page`);
    if (ocr) return { kind: 'ocr', ...ocr };
    return null;
  }
  queue() {
    const live = 'EXISTS (SELECT 1 FROM locations l WHERE l.manual_id = m.id AND l.present = 1)';
    return {
      thumbs: this.get(`SELECT count(*) n FROM manuals m WHERE thumb_state = 'pending' AND ${live}`).n,
      text: this.get(`SELECT count(*) n FROM manuals m WHERE text_state = 'pending' AND ${live}`).n,
      ocr: this.get('SELECT count(*) n FROM page_text WHERE needs_ocr = 1').n,
    };
  }
  addText(manualId, rows) {
    this.tx(() => { for (const r of rows) this.run('INSERT OR REPLACE INTO page_text (manual_id, page, text, needs_ocr, cjk) VALUES (?, ?, ?, ?, ?)', manualId, r.page, r.text, +(r.text.replace(/\s/g, '').length < 20), +CJK.test(r.text)); });
  }
  setOcr(manualId, page, text) {
    // Delete and insert, so both search indexes follow the change.
    this.tx(() => {
      const old = this.get('SELECT text FROM page_text WHERE manual_id = ? AND page = ?', manualId, page);
      if (!old) return;
      // Recognition reads English only, so a short Japanese page, such as a cover, keeps the text it has.
      const best = !CJK.test(old.text) && text.trim().length > old.text.trim().length ? text : old.text;
      this.run('DELETE FROM page_text WHERE manual_id = ? AND page = ?', manualId, page);
      this.run('INSERT INTO page_text (manual_id, page, text, source, needs_ocr, cjk) VALUES (?, ?, ?, \'ocr\', 0, ?)', manualId, page, best, +CJK.test(best));
    });
  }

  // ---- search inside manuals
  search(query, limit = 40) {
    const words = query.normalize('NFKC').trim().split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).slice(0, 12);
    if (!words.length) return [];
    const typing = !/\s$/.test(query);
    const pick = (table, match) => this.q(`SELECT p.manual_id id, p.page, p.source, snippet(${table}, 0, char(1), char(2), '…', 14) snip
      FROM ${table} JOIN page_text p ON p.id = ${table}.rowid WHERE ${table} MATCH ? ORDER BY bm25(${table}) LIMIT 400`).all(match);
    let rows;
    if (CJK.test(query)) {
      const long = words.filter((w) => [...w].length >= 3), short = words.filter((w) => [...w].length < 3);
      const like = (w) => '%' + w.replace(/[\\%_]/g, '\\$&') + '%';
      if (long.length) rows = pick('page_tri', long.map(quote).join(' AND '));
      else {
        // The three-character index can't answer one or two characters, so look through the text itself.
        rows = this.db.prepare(`SELECT manual_id id, page, source, text FROM page_text WHERE cjk = 1 AND ${short.map(() => "text LIKE ? ESCAPE '\\'").join(' AND ')} LIMIT 400`).all(...short.map(like))
          .map(({ text, ...r }) => { const i = Math.max(0, text.indexOf(short[0])), a = Math.max(0, i - 20); return { ...r, snip: (a ? '…' : '') + text.slice(a, i) + '\x01' + text.slice(i, i + short[0].length) + '\x02' + text.slice(i + short[0].length, i + 40) + '…' }; });
      }
      if (long.length && short.length) {
        const has = this.q('SELECT text FROM page_text WHERE manual_id = ? AND page = ?');
        rows = rows.filter((r) => { const t = has.get(r.id, r.page).text; return short.every((w) => t.includes(w)); });
      }
    } else rows = pick('page_fts', words.map((w, i) => ftsWord(w, typing && i === words.length - 1)).join(' AND '));
    const seen = new Map(), out = [], shown = new Set(this.all('SELECT DISTINCT manual_id id FROM locations').map((r) => r.id));
    for (const r of rows) {
      const n = seen.get(r.id) ?? 0;
      if (n >= 5 || !shown.has(r.id)) continue; // At most five pages of one manual, so it can't crowd out the rest.
      seen.set(r.id, n + 1);
      out.push({ id: r.id, page: r.page, source: r.source, snippet: r.snip.replace(/\s+/g, ' ') });
      if (out.length >= limit) break;
    }
    return out;
  }
  /** Runs look() from find.js. The helper and the website each put a version here that can stop a regular expression that takes too long. */
  careful(re, texts) { return look(re, texts); }
  /** Searches with match case, whole word or regular expression. Goes through the text itself, a piece at a time so that other work gets its turn. */
  async searchExact(query, how, { limit = 200, ms = 8000 } = {}) {
    const q = query.slice(0, 500), results = [], seen = new Map(), start = now(), found = new Set();
    if (!q.trim()) return { results };
    const re = pattern(q, how), shown = new Set(this.all('SELECT DISTINCT manual_id id FROM locations').map((r) => r.id));
    let after = 0, more = false;
    while (!more) {
      const rows = this.all('SELECT id row, manual_id id, page, source, text FROM page_text WHERE id > ? ORDER BY id LIMIT 200', after);
      if (!rows.length) break;
      after = rows.at(-1).row;
      const use = rows.filter((r) => shown.has(r.id) && (seen.get(r.id) ?? 0) < 5), got = how.regex ? await this.careful(re, use.map((r) => r.text)) : look(re, use.map((r) => r.text));
      for (const [i, r] of use.entries()) {
        const n = seen.get(r.id) ?? 0;
        if (!got[i] || n >= 5 || found.has(r.id + '-' + r.page)) continue; // At most five pages of one manual, as in search(). A page that is read again meanwhile comes by twice.
        if (results.length >= limit) { more = true; break; }
        seen.set(r.id, n + 1); found.add(r.id + '-' + r.page);
        results.push({ id: r.id, page: r.page, source: r.source, snippet: snippet(r.text, got[i].at) });
      }
      if (now() - start > ms) more = true;
      await new Promise((r) => setTimeout(r));
    }
    return { results: results.sort((a, b) => a.id - b.id || a.page - b.page), more };
  }
  async findExact(id, needle, how) {
    if (!needle.trim()) return [];
    const re = pattern(needle.slice(0, 500), how), rows = this.all('SELECT page, text FROM page_text WHERE manual_id = ? ORDER BY page', id), texts = rows.map((r) => r.text);
    const got = how.regex ? await this.careful(re, texts) : look(re, texts);
    return rows.flatMap((r, i) => (got[i] ? [{ page: r.page, hits: got[i].n }] : []));
  }
  /** Answers the page's two search requests. exact tells it that the options were understood. */
  async answerSearch(params) { const how = howFrom(params), q = params.get('q') ?? ''; return exact(how) ? { exact: true, ...await this.searchExact(q, how) } : this.search(q); }
  async answerFind(id, params) {
    const how = howFrom(params), q = params.get('q') ?? '', ready = this.row(id).text_state === 'done';
    return exact(how) ? { ready, exact: true, pages: ready ? await this.findExact(id, q, how) : [] } : { ready, pages: this.findInManual(id, q) };
  }
  findInManual(id, needle) {
    const n = needle.toLowerCase().replace(/\s+/g, ' ').trim();
    if (!n) return [];
    const out = [];
    for (const r of this.q('SELECT page, text FROM page_text WHERE manual_id = ? ORDER BY page').iterate(id)) {
      const hits = r.text.toLowerCase().replace(/\s+/g, ' ').split(n).length - 1;
      if (hits) out.push({ page: r.page, hits });
    }
    return out;
  }

  // ---- backup
  exportBackup() {
    const tagName = new Map(this.all('SELECT id, name FROM tags').map((t) => [t.id, t.name]));
    const names = (rows) => rows.map((r) => tagName.get(r.tag_id));
    const used = new Set();
    const manuals = this.all('SELECT * FROM manuals').map((m) => {
      if (m.thumb_asset) used.add(m.thumb_asset);
      return {
        hash: m.hash, name: m.name, brand: m.brand, model: m.model, device: m.device, warranty: m.warranty, notes: m.notes, favourite: !!m.favourite,
        thumb: { kind: m.thumb_kind, page: m.thumb_page, asset: m.thumb_asset }, lastPage: m.last_page, addedAt: m.added_at, openedAt: m.opened_at,
        tags: names(this.all('SELECT tag_id FROM manual_tags WHERE manual_id = ?', m.id)),
        saved: this.all('SELECT page, label, note FROM saved_pages WHERE manual_id = ? ORDER BY page', m.id).map((s) => ({ ...s })),
        highlights: this.all('SELECT page, color, text, note, rects FROM highlights WHERE manual_id = ? ORDER BY page, id', m.id).map((h) => ({ ...h, rects: JSON.parse(h.rects) })),
        turned: this.turned(m.id),
      };
    });
    const tags = this.all('SELECT name, color, icon, asset FROM tags').map((t) => { if (t.asset) used.add(t.asset); return { ...t }; });
    const settings = this.settings();
    return {
      app: 'manual-library', version: 1, exportedAt: new Date().toISOString(), tags, manuals,
      folders: this.all('SELECT * FROM folders WHERE kind = \'folder\'').map((f) => ({ path: f.path, name: f.name, tags: names(this.all('SELECT tag_id FROM folder_tags WHERE folder_id = ?', f.id)) })),
      settings: Object.fromEntries(BACKUP_SETTINGS.map((k) => [k, settings[k]])),
      assets: [...used].map((id) => this.asset(id)).filter(Boolean).map((a) => ({ id: a.id, mime: a.mime, data: toBase64(new Uint8Array(a.data)) })),
    };
  }
  /** Puts back everything in the backup. Manuals that the backup doesn't mention are left alone. folderPath says where a folder in the backup would be here, or null to leave it out. */
  importBackup(b, folderPath = (f) => f.path) {
    if (b?.app !== 'manual-library' || b.version !== 1 || !Array.isArray(b.manuals) || !Array.isArray(b.tags)) throw Object.assign(new Error('This file isn’t a Personal PDF Library backup.'), { status: 400 });
    const str = (v) => (typeof v === 'string' ? v.slice(0, 20000) : ''), int = (v, d) => (Number.isInteger(v) ? v : d);
    return this.tx(() => {
      const assets = new Map();
      for (const a of b.assets ?? []) if (ASSET_TYPES.includes(a.mime)) assets.set(a.id, this.addAsset(a.mime, fromBase64(String(a.data))));
      for (const t of b.tags) {
        const id = this.ensureTag(str(t.name));
        if (!id) continue;
        this.updateTag(id, { color: t.color, icon: str(t.icon) || 'None' });
        if (assets.has(t.asset)) this.updateTag(id, { asset: assets.get(t.asset) });
      }
      let restored = 0;
      for (const m of b.manuals) {
        if (!/^[0-9a-f]{64}$/.test(m.hash)) continue;
        this.run('INSERT OR IGNORE INTO manuals (hash, name, added_at) VALUES (?, ?, ?)', m.hash, str(m.name), int(m.addedAt, now()));
        const { id } = this.get('SELECT id FROM manuals WHERE hash = ?', m.hash);
        this.run('UPDATE manuals SET brand = ?, model = ?, device = ?, warranty = ?, notes = ?, favourite = ?, last_page = ?, added_at = ?, opened_at = ? WHERE id = ?',
          str(m.brand), str(m.model), str(m.device), str(m.warranty), str(m.notes), +!!m.favourite, Math.max(1, int(m.lastPage, 1)), int(m.addedAt, now()), int(m.openedAt, 0), id);
        this.setThumb(id, { kind: m.thumb?.kind, page: m.thumb?.page, asset: assets.get(m.thumb?.asset) });
        this.run('DELETE FROM manual_tags WHERE manual_id = ?', id);
        this.tagManuals([id], { add: (m.tags ?? []).map((n) => this.ensureTag(str(n))).filter(Boolean) });
        this.run('DELETE FROM saved_pages WHERE manual_id = ?', id);
        for (const s of m.saved ?? []) if (Number.isInteger(s.page)) this.savePage(id, s.page, { label: str(s.label), note: str(s.note) });
        if (Array.isArray(m.highlights)) { // Older backups don't say.
          this.run('DELETE FROM highlights WHERE manual_id = ?', id);
          for (const h of m.highlights) if (Number.isInteger(h?.page) && h.page > 0 && cleanRects(h.rects).length) this.addHighlight(id, h);
        }
        if (m.turned && typeof m.turned === 'object') this.setTurned(id, Object.entries(m.turned).reduce((t, [page, by]) => rotated(t, { page: Number(page), by }), {})); // Older backups don't say.
        restored++;
      }
      const added = [];
      for (const f of b.folders ?? []) {
        const at = str(f.path) && folderPath(f);
        if (!at) continue;
        const r = this.run('INSERT OR IGNORE INTO folders (path, name) VALUES (?, ?)', at, str(f.name) || basename(at));
        const { id } = this.get('SELECT id FROM folders WHERE path = ?', at);
        if (r.changes) added.push(id);
        this.run('DELETE FROM folder_tags WHERE folder_id = ?', id);
        this.tagFolder(id, { add: (f.tags ?? []).map((n) => this.ensureTag(str(n))).filter(Boolean) });
      }
      this.setSettings(Object.fromEntries(BACKUP_SETTINGS.filter((k) => b.settings && k in b.settings && typeof b.settings[k] === typeof DEFAULT_SETTINGS[k]).map((k) => [k, b.settings[k]])));
      return { restored, folders: added };
    });
  }
}
export const ASSET_TYPES = ['image/svg+xml', 'image/png', 'image/webp', 'image/jpeg'];
