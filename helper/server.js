// The helper: a web server that only this laptop can reach. Phones and other PCs get the separate, read-only one in phone.js.
import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { ASSET_TYPES, Store } from './store.js';
import { careful } from './careful.js';
import { Backups } from './backups.js';
import { Jobs } from './jobs.js';
import { Phone, hashPin } from './phone.js';
import { runningPrograms } from './games.js';
import { pickFolder } from './picker.js';
import { Publisher, tagFile } from './publish.js';
import { checkFolders, createManual, hashFile, isInside, placeFile, reachable } from './scan.js';
import { fail, libraryRoutes, need } from '../shared/routes.js';
import { body, headers, json, readJson, sendAsset, sendManual, sendStatic, sendThumb } from './http.js';

const ROOT = path.join(import.meta.dirname, '..');
const GITHUB_LIMIT = 100 * 1024 * 1024; // GitHub refuses larger files.
const PUBLIC_INFO = ['brand', 'model', 'device'];
export const cleanPath = (p) => { const s = String(p ?? '').trim().replace(/^"(.*)"$/, '$1').trim(); return s && path.isAbsolute(s) ? path.resolve(s) : null; };

export async function createHelper({ dataDir = path.join(ROOT, 'data'), dist = path.join(ROOT, 'dist'), defaultDir = path.join(ROOT, 'default'), port = 4817, phonePort = 4818, oldPort = port, phoneHost, gameCheckMs, backupWaitMs, lookWaitMs = 1500, lookGapMs = 600e3, onQuit = () => {}, explorer = showInExplorer, picker = pickFolder } = {}) {
  const store = new Store(dataDir), clients = new Map();
  store.careful = careful;
  const emit = (event, data = {}) => { const msg = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`; for (const res of clients.values()) res.write(msg); };
  const jobs = new Jobs({ store, thumbsDir: path.join(dataDir, 'thumbs'), emit, gameCheckMs });
  const backups = new Backups({ store, dir: path.join(dataDir, 'backups') });
  const phone = new Phone({ store, jobs, dist, port: phonePort, oldPort, host: phoneHost });
  if (store.settings().pcEnabled) store.setSettings({ phoneEnabled: true });
  store.run("DELETE FROM settings WHERE key = 'pcEnabled'"); // From when other PCs had a switch of their own.
  // Other PCs use the same port number on the network address. Windows hands 127.0.0.1 to the server below and everything else to this one.
  const inboxDir = path.join(dataDir, 'Inbox'), tmpDir = path.join(dataDir, 'tmp');
  await fsp.rm(tmpDir, { recursive: true, force: true }); // Only holds uploads that were cut off.

  /** gone: the drive is there but the folder isn't, so it was moved, renamed or deleted. */
  const folderList = () => Promise.all(store.folders().map(async (f) => (f.offline ? { ...f, gone: await reachable(path.parse(f.path).root) } : f)));
  const library = async () => ({ folders: await folderList(), tags: store.tags(), manuals: store.manuals(), settings: store.publicSettings(), status: jobs.status(), phone: phone.info() });
  const publisher = defaultDir ? new Publisher(defaultDir, defaultTags) : null;
  let picking = null; // Set while the folder window is open.
  let leaving = false; // Set once a stop or restart has begun.
  const startId = randomUUID(); // Lets the page tell a restarted helper from the one it replaced.
  /** Answers first, then closes everything. `again` asks whoever started this helper for a new one. */
  function leave(again) {
    if (leaving) throw fail(409, 'The helper is already stopping or restarting.');
    leaving = true;
    setTimeout(async () => { try { await close(); } catch (e) { console.error('Closing failed:', e); } onQuit(again); }, 200);
    return { id: startId };
  }

  async function newFolder(raw) {
    const dir = need(cleanPath(raw), 'Paste a full folder path, such as D:\\Manuals.');
    if (!(await reachable(dir, 10000))) throw fail(400, 'That folder can’t be found. Check the path, or plug the drive in.');
    if (isInside(dir, dataDir) || isInside(dataDir, dir)) throw fail(400, 'That folder holds this app’s own data. Choose another one.');
    const old = store.get('SELECT * FROM folders WHERE path = ?', dir);
    if (old) throw fail(409, `“${old.name}” is already in your library.`);
    return dir;
  }
  async function addFolder({ path: raw, name, tags }) {
    const dir = await newFolder(raw);
    const id = Number(store.run('INSERT INTO folders (path, name) VALUES (?, ?)', dir, String(name || path.basename(dir) || dir).slice(0, 100)).lastInsertRowid);
    store.tagFolder(id, { add: tagIds(tags) });
    emit('library');
    jobs.scan(id).catch((e) => console.error('Scan failed:', e));
    return { id };
  }

  /** Points a folder that was moved at its new place. Folders of the library that were inside it go along. */
  async function relocateFolder(id, { path: raw, sure }) {
    const f = store.get('SELECT * FROM folders WHERE id = ?', id);
    if (!f) throw fail(404, 'That folder isn’t in the library.');
    if (f.kind !== 'folder') throw fail(409, 'This folder is part of the app and stays where it is.');
    const dir = await newFolder(raw), to = (p) => path.join(dir, path.relative(f.path, p));
    const inside = store.all('SELECT path FROM locations WHERE folder_id = ?', id).filter((l) => isInside(l.path, f.path));
    if (!sure && inside.length && !inside.some((l) => fs.existsSync(to(l.path)))) return { unsure: true, path: dir };
    const moves = [[f, dir]];
    for (const o of store.all("SELECT * FROM folders WHERE kind = 'folder' AND id != ?", id)) {
      if (!isInside(o.path, f.path) || await reachable(o.path) || !(await reachable(to(o.path))) || store.get('SELECT 1 FROM folders WHERE path = ?', to(o.path))) continue;
      moves.push([o, to(o.path)]);
    }
    store.tx(() => {
      for (const [o, next] of moves) {
        store.run('UPDATE folders SET path = ?, name = ? WHERE id = ?', next, o.name === path.basename(o.path) ? path.basename(next) || next : o.name, o.id);
        for (const l of store.all('SELECT id, path FROM locations WHERE folder_id = ?', o.id)) if (isInside(l.path, o.path)) store.run('UPDATE OR IGNORE locations SET path = ? WHERE id = ?', path.join(next, path.relative(o.path, l.path)), l.id);
        store.offline.delete(o.id);
        store.changeSearches((s) => (s.place.folder === o.path ? { ...s, place: { folder: next } } : s));
      }
    });
    emit('library');
    for (const [o] of moves) jobs.scan(o.id).catch((e) => console.error('Scan failed:', e));
    return { name: store.get('SELECT name FROM folders WHERE id = ?', id).name, moved: moves.length };
  }

  /** Connects a PDF whose file was moved with the file again. Returns { outside } when no folder of the library holds the file. */
  async function relocateFile(id, { path: raw }) {
    const { hash } = store.row(manualId(id)), file = need(cleanPath(raw), 'Choose a PDF.');
    const st = /\.pdf$/i.test(file) && await fsp.stat(file).catch(() => null);
    if (!st || !st.isFile()) throw fail(400, 'That PDF can’t be found.');
    if (await hashFile(file).catch(() => { throw fail(400, 'That PDF can’t be read. It may be open in another program.'); }) !== hash) throw fail(409, 'That is a different PDF, or another version of it. Choose the same file that went missing.');
    const holder = store.all('SELECT * FROM folders').filter((f) => isInside(file, f.path)).sort((a, b) => b.path.length - a.path.length)[0];
    const old = store.all('SELECT l.*, f.kind FROM locations l JOIN folders f ON f.id = l.folder_id WHERE l.manual_id = ? ORDER BY l.present', id);
    if (holder) {
      placeFile(store, id, holder.id, file, st);
      jobs.scan(holder.id).catch((e) => console.error('Scan failed:', e)); // Others that were moved along with it are found too.
    } else if (old.length && old.every((l) => l.kind === 'default' && !l.present)) { // It was only ever in Default, so it goes back there.
      if (st.size > GITHUB_LIMIT) throw fail(413, 'GitHub doesn’t accept files over 100 MB, so this PDF can’t go in Default.');
      const folder = defaultFolder(), target = fs.existsSync(old[0].path) || !isInside(old[0].path, folder.path) ? freeName(folder.path, path.basename(old[0].path)) : old[0].path;
      await fsp.mkdir(path.dirname(target), { recursive: true });
      await fsp.copyFile(file, target, fs.constants.COPYFILE_EXCL);
      placeFile(store, id, folder.id, target, await fsp.stat(target));
      store.run('DELETE FROM locations WHERE manual_id = ? AND folder_id = ? AND present = 0', id, folder.id);
    } else return { outside: path.dirname(file) };
    emit('library'); jobs.kick();
    return { folder: holder?.name ?? 'Default', copied: !holder };
  }

  /** The Default folder is part of the project, so its PDFs go to GitHub and show on the website. */
  async function setUpDefault() {
    if (!defaultDir) return;
    await fsp.mkdir(defaultDir, { recursive: true });
    const known = store.get('SELECT id FROM folders WHERE kind = \'default\' OR path = ? ORDER BY kind = \'default\' DESC', defaultDir);
    if (known) store.run('UPDATE OR IGNORE folders SET path = ?, kind = \'default\' WHERE id = ?', defaultDir, known.id); // The project may have moved.
    else store.run('INSERT INTO folders (path, name, kind) VALUES (?, \'Default\', \'default\')', defaultDir);
  }
  const defaultFolder = () => store.get('SELECT * FROM folders WHERE kind = \'default\'') ?? (() => { throw fail(404, 'There is no Default folder here.'); })();
  const inDefault = (hash) => store.get('SELECT m.id, l.path FROM manuals m JOIN locations l ON l.manual_id = m.id AND l.present = 1 JOIN folders f ON f.id = l.folder_id AND f.kind = \'default\' WHERE m.hash = ?', hash);
  function freeName(dir, name) { const stem = name.slice(0, -4); let file = path.join(dir, name); for (let i = 2; fs.existsSync(file); i++) file = path.join(dir, `${stem} (${i}).pdf`); return file; }
  /** Copies a PDF that is already in the library into the Default folder. The original stays where it is. */
  async function copyToDefault(id) {
    const folder = defaultFolder(), m = store.manual(manualId(id)), { hash } = store.row(id);
    if (inDefault(hash)) return store.manual(id);
    const st = m && await fsp.stat(m.path).catch(() => null);
    if (!st) throw fail(404, 'This file can’t be reached right now.');
    if (st.size > GITHUB_LIMIT) throw fail(413, 'GitHub doesn’t accept files over 100 MB, so this PDF can’t go in Default.');
    if (await hashFile(m.path) !== hash) throw fail(409, 'This file has changed. Press Rescan, then try again.');
    const file = freeName(folder.path, path.basename(m.path));
    await fsp.copyFile(m.path, file, fs.constants.COPYFILE_EXCL);
    placeFile(store, id, folder.id, file, await fsp.stat(file));
    return store.manual(id);
  }

  /** Deletes a PDF from the Default folder, whether or not there is another copy. Returns true when the library still has one that can be opened. */
  async function takeFromDefault(id) {
    const folder = defaultFolder();
    manualId(id);
    for (const l of store.all('SELECT id, path FROM locations WHERE manual_id = ? AND folder_id = ?', id, folder.id)) { await fsp.rm(l.path, { force: true }); store.run('DELETE FROM locations WHERE id = ?', l.id); }
    // An original that has gone since the last scan shows as missing straight away. One on an unplugged drive is left alone.
    for (const l of store.all('SELECT l.id, l.path, f.path folder FROM locations l JOIN folders f ON f.id = l.folder_id WHERE l.manual_id = ? AND l.present = 1', id)) if (!fs.existsSync(l.path) && await reachable(l.folder)) store.run('UPDATE locations SET present = 0 WHERE id = ?', l.id);
    return store.manual(id)?.state === 'ok';
  }
  /** What the website shows about each Default PDF: its own tags, those from its folders, and its product info. The warranty date and notes stay private. */
  function defaultTags() {
    const folders = store.folders(), pub = folders.find((f) => f.kind === 'default'), all = new Map(store.tags().map((t) => [t.id, t])), used = new Set(), files = {}, info = {};
    const inherited = new Map(folders.map((f) => [f.id, f.tags]));
    for (const l of store.all('SELECT manual_id, path FROM locations WHERE folder_id = ? AND present = 1 ORDER BY path', pub?.id ?? 0)) {
      const m = store.manual(l.manual_id), tags = [...new Set([...m.tags, ...m.folderIds.flatMap((f) => inherited.get(f) ?? [])])].map((t) => all.get(t)).filter(Boolean);
      for (const t of tags) used.add(t);
      const rel = path.relative(pub.path, l.path).split(path.sep).join('/'), about = PUBLIC_INFO.map((k) => [k, m[k].trim()]).filter(([, v]) => v);
      if (tags.length) files[rel] = tags.map((t) => t.name).sort();
      if (about.length) info[rel] = Object.fromEntries(about);
    }
    const image = (t) => { const a = t.asset && store.asset(t.asset); return a && a.data.length <= 100 * 1024 ? { image: `data:${a.mime};base64,${Buffer.from(a.data).toString('base64')}` } : {}; };
    return tagFile([...used].sort((a, b) => (a.name < b.name ? -1 : 1)).map((t) => ({ name: t.name, color: t.color, icon: t.icon, ...image(t) })), files, info);
  }
  let sorting = Promise.resolve(); // One change to the Default folder at a time.
  const setDefault = (list, on) => (sorting = sorting.catch(() => {}).then(async () => {
    const out = { done: [], kept: [], failed: [] }; // kept: removed from Default, with a copy still in the library.
    for (const id of new Set(list)) {
      try { if (on) await copyToDefault(id); else if (await takeFromDefault(id)) out.kept.push(id); out.done.push(id); } catch (e) {
        if (!e.status) console.error('Default folder:', e);
        out.failed.push({ name: store.manual(id)?.name ?? 'A PDF', error: e.status ? e.message : 'The file couldn’t be changed. It may be open in another program.' });
      }
    }
    emit('library'); jobs.kick();
    return out;
  }));

  async function receive(req, rawName, target = null) {
    // A browser hides where a dropped file came from, so keep a copy until its folder is added.
    const name = path.basename(String(rawName ?? '').replaceAll('\\', '/')).replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').replace(/[. ]+$/, '');
    if (!/\.pdf$/i.test(name) || name.length > 200) throw fail(400, 'Only PDF files can be added.');
    await fsp.mkdir(tmpDir, { recursive: true });
    const tmp = path.join(tmpDir, randomUUID()), out = await fsp.open(tmp, 'w'), h = createHash('sha256');
    let head = Buffer.alloc(0), size = 0;
    try {
      for await (const c of req) { if (head.length < 1024) head = Buffer.concat([head, c]).subarray(0, 1024); size += c.length; if (target && size > GITHUB_LIMIT) throw fail(413, `“${name}” is over 100 MB, which GitHub doesn’t accept.`); h.update(c); await out.write(c); }
      await out.close();
      if (!req.complete) throw fail(400, 'The upload was cut off.');
      if (!head.includes('%PDF-')) throw fail(400, `“${name}” isn’t a PDF.`);
      const hash = h.digest('hex'), had = target ? inDefault(hash) : store.get('SELECT m.id FROM manuals m JOIN locations l ON l.manual_id = m.id AND l.present = 1 WHERE m.hash = ?', hash);
      if (had) return { id: had.id, existing: true };
      const dir = target?.path ?? inboxDir;
      await fsp.mkdir(dir, { recursive: true });
      const file = freeName(dir, name);
      await fsp.rename(tmp, file);
      const st = await fsp.stat(file);
      return store.tx(() => {
        if (!target) store.run('INSERT OR IGNORE INTO folders (path, name, kind) VALUES (?, \'Inbox\', \'inbox\')', inboxDir);
        const folder = target ?? store.get('SELECT id FROM folders WHERE path = ?', inboxDir), known = store.get('SELECT id FROM manuals WHERE hash = ?', hash);
        const id = known?.id ?? createManual(store, hash, file);
        placeFile(store, id, folder.id, file, st);
        return { id, existing: false };
      });
    } finally { await out.close().catch(() => {}); await fsp.rm(tmp, { force: true }); }
  }

  async function changeBackups({ on, folder }) {
    if (typeof folder === 'string' && folder) {
      const dir = need(cleanPath(folder), 'Choose a folder.');
      if (!(await reachable(dir, 10000))) throw fail(400, 'That folder can’t be found.');
      if (isInside(dir, dataDir) || path.relative(dataDir, dir) === '') throw fail(400, 'That folder holds this app’s own data, where backups already are. Choose another one.');
      if (defaultDir && (isInside(dir, defaultDir) || path.relative(defaultDir, dir) === '')) throw fail(400, 'Everything in Default is meant to be public, and backups hold your notes. Choose another folder.');
      store.setSettings({ backupFolder: dir });
    } else if (folder === '') store.setSettings({ backupFolder: '' });
    if (typeof on === 'boolean') store.setSettings({ autoBackup: on });
    if (folder || on) await backups.run(new Date(), true);
    else if (folder === '') backups.error = null;
    return backups.info();
  }

  async function changeSettings(p) {
    const out = {}, s = store.settings();
    for (const k of ['theme', 'border', 'view', 'sort', 'pages']) if (typeof p[k] === 'string') out[k] = p[k].slice(0, 30);
    for (const k of ['group', 'folders', 'brands', 'leftOpen', 'rightOpen', 'darkPages', 'pauseHidden', 'pauseGames', 'paused', 'autoScan']) if (typeof p[k] === 'boolean') out[k] = p[k];
    if (Array.isArray(p.searches)) out.searches = p.searches;
    if (Array.isArray(p.games)) out.games = [...new Set(p.games.map((g) => String(g).trim().slice(0, 120)).filter(Boolean))].slice(0, 200);
    if (p.phonePin !== undefined) {
      if (!/^\d{6}$/.test(String(p.phonePin))) throw fail(400, 'Use exactly 6 digits for the PIN.');
      out.phonePin = hashPin(String(p.phonePin));
      phone.sessions.clear();
    }
    if (typeof p.phoneEnabled === 'boolean') {
      if (p.phoneEnabled && !out.phonePin && !s.phonePin) throw fail(400, 'Set a 6-digit PIN first.');
      out.phoneEnabled = p.phoneEnabled;
    }
    store.setSettings(out);
    if ('phonePin' in out || 'phoneEnabled' in out) await phone.sync();
    if (['paused', 'pauseHidden', 'pauseGames', 'games'].some((k) => k in out)) jobs.changed();
    return { settings: store.publicSettings(), phone: phone.info() };
  }

  const { manualId, tagIds, routes: shared } = libraryRoutes({ store, emit, kick: () => jobs.kick() });
  const routes = [
    // Changes are only taken as JSON, which another website can't send here.
    ...shared.map(([method, re, fn]) => [method, re, async ({ req, url, id, id2 }) => fn({ id, id2, params: url.searchParams, body: ['POST', 'PATCH'].includes(method) ? await readJson(req) : undefined })]),
    ['GET', /^\/api\/library$/, async () => {
      await checkFolders(store);
      // Default is small, so a file deleted there shows as missing without a rescan.
      for (const l of store.all("SELECT l.id, l.path, l.folder_id FROM locations l JOIN folders f ON f.id = l.folder_id WHERE f.kind = 'default' AND l.present = 1")) if (!store.offline.has(l.folder_id) && !fs.existsSync(l.path)) store.run('UPDATE locations SET present = 0 WHERE id = ?', l.id);
      return library();
    }],
    ['POST', /^\/api\/manuals\/(\d+)\/reveal$/, async ({ id }) => {
      const m = store.manual(manualId(id));
      if (!m || !fs.existsSync(m.path)) throw fail(404, 'This file can’t be reached right now.');
      await explorer(m.path);
    }],
    ['POST', /^\/api\/reveal-folder$/, async ({ req }) => {
      const { path: p } = await readJson(req), at = typeof p === 'string' && p ? path.resolve(p + '/') : null; // The slash keeps "D:" from meaning the folder last used there.
      if (!at || !store.folders().some((f) => isInside(at, f.path))) throw fail(400, 'That folder isn’t in your library.');
      if (!fs.statSync(at, { throwIfNoEntry: false })?.isDirectory()) throw fail(404, 'This folder can’t be reached right now.');
      await explorer(at, true);
    }],
    ['POST', /^\/api\/assets$/, async ({ req }) => {
      const mime = (req.headers['content-type'] ?? '').split(';')[0];
      if (!ASSET_TYPES.includes(mime)) throw fail(415, 'Use an SVG, PNG, JPEG or WebP picture.');
      return { id: store.addAsset(mime, need(await body(req, 5 << 20), 'That file is empty.')) };
    }],
    ['POST', /^\/api\/folders$/, async ({ req }) => addFolder(await readJson(req))],
    ['POST', /^\/api\/folders\/(\d+)\/relocate$/, async ({ req, id }) => relocateFolder(id, await readJson(req))],
    ['POST', /^\/api\/manuals\/(\d+)\/relocate$/, async ({ req, id }) => { const b = await readJson(req); return (sorting = sorting.catch(() => {}).then(() => relocateFile(id, b))); }],
    ['POST', /^\/api\/pick-(folder|pdf)$/, async ({ req, res, url }) => {
      await readJson(req); // As for every change, only a request made by this page's own code has this type.
      if (picking) throw fail(409, 'A window for choosing is already open. Look for it behind your other windows.');
      const mine = picking = new AbortController(), gone = () => mine.abort();
      res.on('close', gone); // Closing or reloading the page closes the window too.
      try { return { path: await picker(mine.signal, url.pathname.endsWith('pdf')) }; } finally { picking = null; res.off('close', gone); }
    }],
    ['POST', /^\/api\/folders\/(\d+)\/rescan$/, ({ id }) => jobs.scan(id)],
    ['POST', /^\/api\/rescan$/, async () => (await Promise.all(store.all('SELECT id FROM folders').map((f) => jobs.scan(f.id)))).filter(Boolean)],
    ['POST', /^\/api\/inbox$/, async ({ req, url }) => { const r = await receive(req, url.searchParams.get('name')); emit('library'); jobs.kick(); return r; }],
    ['POST', /^\/api\/default$/, async ({ req, url }) => { const r = await receive(req, url.searchParams.get('name'), defaultFolder()); emit('library'); jobs.kick(); return r; }],
    ['POST', /^\/api\/manuals\/default$/, async ({ req }) => { const b = await readJson(req); if (!Array.isArray(b.ids) || !b.ids.length || !b.ids.every(Number.isInteger) || typeof b.on !== 'boolean') throw fail(400, 'Choose at least one PDF.'); return setDefault(b.ids, b.on); }],
    ['GET', /^\/api\/default\/changes$/, () => need(publisher, 'There is no Default folder here.').changes()],
    ['POST', /^\/api\/default\/publish$/, async ({ req }) => { await readJson(req); return need(publisher, 'There is no Default folder here.').publish(); }],
    ['PATCH', /^\/api\/settings$/, async ({ req }) => changeSettings(await readJson(req))],
    ['GET', /^\/api\/programs$/, () => runningPrograms()],
    ['POST', /^\/api\/visible$/, async ({ req }) => { const b = await readJson(req); if (jobs.viewers.has(b.client)) { jobs.viewers.set(b.client, !!b.visible); jobs.changed(); if (b.visible) lookAgain(lookGapMs * 6); } }],
    ['GET', /^\/api\/backup$/, ({ res }) => { res.setHeader('Content-Disposition', `attachment; filename="Personal PDF Library backup ${new Date().toISOString().slice(0, 10)}.json"`); return store.exportBackup(); }],
    ['POST', /^\/api\/backup$/, async ({ req }) => {
      const b = await readJson(req, 300 << 20);
      const dir = path.join(dataDir, 'backups'); // What was here before is saved first, so an import can be taken back.
      await fsp.mkdir(dir, { recursive: true });
      await fsp.writeFile(path.join(dir, `before-import-${new Date().toISOString().replace(/[:.]/g, '-')}.json`), JSON.stringify(store.exportBackup()));
      const r = store.importBackup(b, (f) => (path.isAbsolute(f.path) ? f.path : null)); // The website's folders have no place on a disk.
      emit('library');
      for (const id of r.folders) jobs.scan(id).catch((e) => console.error('Scan failed:', e));
      jobs.kick();
      return { restored: r.restored, folders: r.folders.length };
    }],
    ['GET', /^\/api\/backups$/, () => backups.info()],
    ['PATCH', /^\/api\/backups$/, async ({ req }) => changeBackups(await readJson(req))],
    ['POST', /^\/api\/backups\/now$/, async ({ req }) => { await readJson(req); const r = await backups.run(new Date(), true); return { ...await backups.info(), ...r }; }],
    ['POST', /^\/api\/backups\/show$/, async ({ req }) => { await readJson(req); await fsp.mkdir(backups.dir, { recursive: true }); await explorer(backups.dir, true); }],
    ['POST', /^\/api\/quit$/, () => leave(false)],
    ['POST', /^\/api\/restart$/, async ({ req }) => { await readJson(req); return leave(true); }],
  ];

  async function handle(req, res) {
    headers(res);
    const url = new URL(req.url, 'http://x'), p = url.pathname, own = server.address().port;
    // Another website can point a name at this address or send requests here from your browser. Both are refused.
    if (!['127.0.0.1:' + own, 'localhost:' + own].includes(req.headers.host)) throw fail(403, 'Not allowed.');
    const origin = req.headers.origin, site = req.headers['sec-fetch-site'];
    if (origin && !['http://127.0.0.1:' + own, 'http://localhost:' + own].includes(origin)) throw fail(403, 'Not allowed.');
    if (p === '/api/health') return json(res, { app: 'manual-library', id: startId });
    if (p.startsWith('/api/') && site && site !== 'same-origin' && site !== 'none') throw fail(403, 'Not allowed.');
    if (!p.startsWith('/api/')) { if (req.method !== 'GET' && req.method !== 'HEAD') throw fail(405, 'Not allowed.'); return sendStatic(req, res, dist, p, 'index.html'); }
    if (p === '/api/events' && req.method === 'GET') return listen(req, res, url.searchParams.get('client') || randomUUID());
    const file = p.match(/^\/api\/manuals\/(\d+)\/(file|thumb)$/), asset = p.match(/^\/api\/assets\/(\d+)$/);
    if (req.method === 'GET' && file) return file[2] === 'file' ? sendManual(req, res, store, Number(file[1])) : sendThumb(req, res, store, jobs, Number(file[1]));
    if (req.method === 'GET' && asset) return sendAsset(res, store, Number(asset[1]));
    for (const [method, re, fn] of routes) {
      const m = p.match(re);
      if (m && method === req.method) return json(res, await fn({ req, res, url, id: Number(m[1]), id2: Number(m[2]) }));
    }
    throw fail(404, 'Not found.');
  }
  // Looks for new files when the app is opened, or shown again after an hour. gap: how long ago the last look has to be.
  let looked = -Infinity, looking;
  function lookAgain(gap) {
    if (!store.settings().autoScan || Date.now() - looked < gap) return;
    looked = Date.now();
    looking = setTimeout(async () => { // The page comes first.
      const all = await Promise.all(store.all("SELECT id FROM folders WHERE kind != 'inbox'").map((f) => jobs.scan(f.id, true).catch((e) => { console.error('Scan failed:', e); })));
      if (jobs.closed) return;
      emit('library');
      const found = all.filter((r) => r?.added);
      if (found.length) emit('found', { n: found.reduce((n, r) => n + r.added, 0), folders: found.map((r) => r.folder) });
    }, lookWaitMs);
  }
  function listen(req, res, client) {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' });
    res.write(`event: status\ndata: ${JSON.stringify(jobs.status())}\n\n`);
    clients.set(client, res);
    jobs.viewers.set(client, url0(req).searchParams.get('visible') !== '0');
    jobs.changed(); jobs.kick(); lookAgain(lookGapMs);
    res.on('close', () => { if (clients.get(client) === res) { clients.delete(client); jobs.viewers.delete(client); jobs.changed(); } });
  }
  const url0 = (req) => new URL(req.url, 'http://x');

  await setUpDefault();
  const server = http.createServer((req, res) => {
    handle(req, res).catch((e) => {
      if (!e.status) console.error(req.method, req.url, e);
      if (res.headersSent) res.destroy(); else { req.resume(); json(res, { error: e.status ? e.message : 'Something went wrong in the helper.' }, e.status ?? 500); }
    });
  });
  server.requestTimeout = 0; // Large PDFs can take a while to drop in.
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, '127.0.0.1', resolve); });
  await phone.sync();
  // A first scan that was cut off by closing the app carries on next time.
  // The Default folder is small and changes with the project, so it is checked every time.
  for (const f of store.all("SELECT id FROM folders WHERE kind = 'default' OR (kind = 'folder' AND scanned_at = 0)")) jobs.scan(f.id).catch((e) => console.error('Scan failed:', e));
  backups.start(backupWaitMs);
  let closing;
  const close = () => (closing ??= (async () => {
    clearTimeout(looking); jobs.close(); await backups.stop(); await phone.stop();
    for (const r of clients.values()) r.end();
    server.closeAllConnections();
    await new Promise((r) => server.close(r));
    store.close();
  })());
  return { server, store, jobs, phone, backups, close, port: server.address().port };
}

/** Shows a file marked in its folder, or opens a folder. */
function showInExplorer(file, folder) {
  return new Promise((resolve, reject) => {
    // Explorer needs the quotes exactly here. A Windows path can't contain a quote itself.
    const p = spawn('explorer.exe', [folder ? `"${file}"` : `/select,"${file}"`], { windowsVerbatimArguments: true, detached: true, stdio: 'ignore' });
    p.once('error', reject); p.once('spawn', () => { p.unref(); resolve(); });
  });
}
export const lowPriority = () => { try { os.setPriority(0, os.constants.priority.PRIORITY_BELOW_NORMAL); } catch {} };
