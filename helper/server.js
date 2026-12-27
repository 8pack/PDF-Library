// The helper: a web server that only this laptop can reach. Phones and other PCs get the separate, read-only ones in phone.js.
import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { ASSET_TYPES, Store } from './store.js';
import { Jobs } from './jobs.js';
import { Phone, hashPin } from './phone.js';
import { runningPrograms } from './games.js';
import { pickFolder } from './picker.js';
import { checkFolders, createManual, isInside, placeFile, reachable } from './scan.js';
import { body, fail, headers, json, readJson, sendAsset, sendManual, sendStatic, sendThumb } from './http.js';

const ROOT = path.join(import.meta.dirname, '..');
export const cleanPath = (p) => { const s = String(p ?? '').trim().replace(/^"(.*)"$/, '$1').trim(); return s && path.isAbsolute(s) ? path.resolve(s) : null; };

export async function createHelper({ dataDir = path.join(ROOT, 'data'), dist = path.join(ROOT, 'dist'), port = 4817, phonePort = 4818, pcPort = port, phoneHost, gameCheckMs, onQuit = () => {}, explorer = showInExplorer, picker = pickFolder } = {}) {
  const store = new Store(dataDir), clients = new Map();
  const emit = (event, data = {}) => { const msg = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`; for (const res of clients.values()) res.write(msg); };
  const jobs = new Jobs({ store, thumbsDir: path.join(dataDir, 'thumbs'), emit, gameCheckMs });
  const phone = new Phone({ store, jobs, dist, port: phonePort, host: phoneHost });
  // Other PCs use the same port number on the network address. Windows hands 127.0.0.1 to the server below and everything else to this one.
  const pcs = new Phone({ store, jobs, dist, port: pcPort, host: phoneHost, pc: true, tries: phone.tries });
  const inboxDir = path.join(dataDir, 'Inbox'), tmpDir = path.join(dataDir, 'tmp');
  await fsp.rm(tmpDir, { recursive: true, force: true }); // Only holds uploads that were cut off.

  const library = async () => ({ folders: store.folders(), tags: store.tags(), manuals: store.manuals(), settings: store.publicSettings(), status: jobs.status(), phone: phone.info(), pcs: pcs.info() });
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
  const need = (v, msg) => { if (!v) throw fail(400, msg); return v; };
  const ids = (v) => (Array.isArray(v) ? v.filter(Number.isInteger) : []);
  const tagIds = (v) => (Array.isArray(v) ? v : []).map((t) => (typeof t === 'string' ? store.ensureTag(t) : t)).filter(Number.isInteger);

  async function addFolder({ path: raw, name, tags }) {
    const dir = need(cleanPath(raw), 'Paste a full folder path, such as D:\\Manuals.');
    if (!(await reachable(dir, 10000))) throw fail(400, 'That folder can’t be found. Check the path, or plug the drive in.');
    if (isInside(dir, dataDir) || isInside(dataDir, dir)) throw fail(400, 'That folder holds this app’s own data. Choose another one.');
    const old = store.get('SELECT * FROM folders WHERE path = ?', dir);
    if (old) throw fail(409, `“${old.name}” is already in your library.`);
    const id = Number(store.run('INSERT INTO folders (path, name) VALUES (?, ?)', dir, String(name || path.basename(dir) || dir).slice(0, 100)).lastInsertRowid);
    store.tagFolder(id, { add: tagIds(tags) });
    emit('library');
    jobs.scan(id).catch((e) => console.error('Scan failed:', e));
    return { id };
  }

  async function receive(req, rawName) {
    // A browser hides where a dropped file came from, so keep a copy until its folder is added.
    const name = path.basename(String(rawName ?? '').replaceAll('\\', '/')).replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').replace(/[. ]+$/, '');
    if (!/\.pdf$/i.test(name) || name.length > 200) throw fail(400, 'Only PDF files can be added.');
    await fsp.mkdir(tmpDir, { recursive: true });
    const tmp = path.join(tmpDir, randomUUID()), out = await fsp.open(tmp, 'w'), h = createHash('sha256');
    let head = Buffer.alloc(0);
    try {
      for await (const c of req) { if (head.length < 1024) head = Buffer.concat([head, c]).subarray(0, 1024); h.update(c); await out.write(c); }
      await out.close();
      if (!req.complete) throw fail(400, 'The upload was cut off.');
      if (!head.includes('%PDF-')) throw fail(400, `“${name}” isn’t a PDF.`);
      const hash = h.digest('hex'), had = store.get('SELECT m.id FROM manuals m JOIN locations l ON l.manual_id = m.id AND l.present = 1 WHERE m.hash = ?', hash);
      if (had) return { id: had.id, existing: true };
      await fsp.mkdir(inboxDir, { recursive: true });
      const stem = name.slice(0, -4);
      let file = path.join(inboxDir, name);
      for (let i = 2; fs.existsSync(file); i++) file = path.join(inboxDir, `${stem} (${i}).pdf`);
      await fsp.rename(tmp, file);
      const st = await fsp.stat(file);
      return store.tx(() => {
        store.run('INSERT OR IGNORE INTO folders (path, name, kind) VALUES (?, \'Inbox\', \'inbox\')', inboxDir);
        const folder = store.get('SELECT id FROM folders WHERE path = ?', inboxDir), known = store.get('SELECT id FROM manuals WHERE hash = ?', hash);
        const id = known?.id ?? createManual(store, hash, file);
        placeFile(store, id, folder.id, file, st);
        return { id, existing: false };
      });
    } finally { await out.close().catch(() => {}); await fsp.rm(tmp, { force: true }); }
  }

  async function changeSettings(p) {
    const out = {}, s = store.settings();
    for (const k of ['theme', 'border', 'view', 'sort']) if (typeof p[k] === 'string') out[k] = p[k].slice(0, 30);
    for (const k of ['group', 'leftOpen', 'rightOpen', 'pauseHidden', 'pauseGames', 'paused']) if (typeof p[k] === 'boolean') out[k] = p[k];
    if (Array.isArray(p.games)) out.games = [...new Set(p.games.map((g) => String(g).trim().slice(0, 120)).filter(Boolean))].slice(0, 200);
    if (p.phonePin !== undefined) {
      if (!/^\d{6}$/.test(String(p.phonePin))) throw fail(400, 'Use exactly 6 digits for the PIN.');
      out.phonePin = hashPin(String(p.phonePin));
      phone.sessions.clear(); pcs.sessions.clear();
    }
    for (const k of ['phoneEnabled', 'pcEnabled']) if (typeof p[k] === 'boolean') {
      if (p[k] && !out.phonePin && !s.phonePin) throw fail(400, 'Set a 6-digit PIN first.');
      out[k] = p[k];
    }
    store.setSettings(out);
    if ('phonePin' in out || 'phoneEnabled' in out || 'pcEnabled' in out) { await phone.sync(); await pcs.sync(); }
    if (['paused', 'pauseHidden', 'pauseGames', 'games'].some((k) => k in out)) jobs.changed();
    return { settings: store.publicSettings(), phone: phone.info(), pcs: pcs.info() };
  }

  const manualId = (id) => { if (!store.row(id)) throw fail(404, 'That manual isn’t in the library.'); return id; };
  const tell = (list) => { for (const id of list) { const m = store.manual(id); if (m) emit('manual', m); } };
  const routes = [
    ['GET', /^\/api\/library$/, async () => { await checkFolders(store); return library(); }],
    ['GET', /^\/api\/search$/, ({ url }) => store.search(url.searchParams.get('q') ?? '')],
    ['PATCH', /^\/api\/manuals\/(\d+)$/, async ({ req, id }) => { store.updateManual(manualId(id), await readJson(req)); jobs.kick(); tell([id]); return store.manual(id); }],
    ['DELETE', /^\/api\/manuals\/(\d+)$/, ({ id }) => { if (!store.forget(id)) throw fail(409, 'Only manuals whose file is missing can be removed.'); emit('library'); }],
    ['GET', /^\/api\/manuals\/(\d+)\/find$/, ({ id, url }) => ({ ready: store.row(manualId(id)).text_state === 'done', pages: store.findInManual(id, url.searchParams.get('q') ?? '') })],
    ['POST', /^\/api\/manuals\/(\d+)\/saved$/, async ({ req, id }) => { const b = await readJson(req); need(Number.isInteger(b.page) && b.page > 0, 'Which page?'); store.savePage(manualId(id), b.page, b.label ?? ''); tell([id]); return store.manual(id); }],
    ['DELETE', /^\/api\/manuals\/(\d+)\/saved\/(\d+)$/, ({ id, id2 }) => { store.deleteSavedPage(manualId(id), id2); tell([id]); return store.manual(id); }],
    ['POST', /^\/api\/manuals\/(\d+)\/reveal$/, async ({ id }) => {
      const m = store.manual(manualId(id));
      if (!m || !fs.existsSync(m.path)) throw fail(404, 'This file can’t be reached right now.');
      await explorer(m.path);
    }],
    ['POST', /^\/api\/manuals\/bulk$/, async ({ req }) => {
      const b = await readJson(req), list = ids(b.ids);
      store.tagManuals(list, { add: tagIds(b.add), remove: ids(b.remove) });
      if (typeof b.favourite === 'boolean') store.tx(() => { for (const i of list) store.updateManual(i, { favourite: b.favourite }); });
      emit('library');
      return { tags: store.tags(), manuals: list.map((i) => store.manual(i)).filter(Boolean) };
    }],
    ['POST', /^\/api\/tags$/, async ({ req }) => { const id = need(store.ensureTag(String((await readJson(req)).name ?? '')), 'Type a name for the tag.'); emit('library'); return { id, tags: store.tags() }; }],
    ['POST', /^\/api\/tags\/restore$/, async ({ req }) => { const b = await readJson(req); need(b.tag?.name, 'Nothing to restore.'); const id = store.restoreTag(b); emit('library'); return { id, tags: store.tags() }; }],
    ['PATCH', /^\/api\/tags\/(\d+)$/, async ({ req, id }) => { store.updateTag(id, await readJson(req)); emit('library'); return { tags: store.tags() }; }],
    ['DELETE', /^\/api\/tags\/(\d+)$/, ({ id }) => { const snap = store.deleteTag(id); if (!snap) throw fail(404, 'That tag is already gone.'); emit('library'); return snap; }],
    ['POST', /^\/api\/assets$/, async ({ req }) => {
      const mime = (req.headers['content-type'] ?? '').split(';')[0];
      if (!ASSET_TYPES.includes(mime)) throw fail(415, 'Use an SVG, PNG, JPEG or WebP picture.');
      return { id: store.addAsset(mime, need(await body(req, 5 << 20), 'That file is empty.')) };
    }],
    ['POST', /^\/api\/folders$/, async ({ req }) => addFolder(await readJson(req))],
    ['POST', /^\/api\/pick-folder$/, async ({ req, res }) => {
      await readJson(req); // As for every change, only a request made by this page's own code has this type.
      if (picking) throw fail(409, 'The folder window is already open. Look for it behind your other windows.');
      const mine = picking = new AbortController(), gone = () => mine.abort();
      res.on('close', gone); // Closing or reloading the page closes the window too.
      try { return { path: await picker(mine.signal) }; } finally { picking = null; res.off('close', gone); }
    }],
    ['PATCH', /^\/api\/folders\/(\d+)$/, async ({ req, id }) => {
      const b = await readJson(req);
      if (typeof b.name === 'string' && b.name.trim()) store.run('UPDATE folders SET name = ? WHERE id = ?', b.name.trim().slice(0, 100), id);
      store.tagFolder(id, { add: tagIds(b.add), remove: ids(b.remove) });
      emit('library');
      return { folders: store.folders(), tags: store.tags() };
    }],
    ['DELETE', /^\/api\/folders\/(\d+)$/, ({ id }) => { // Forgets where the files are. Tags and notes stay, and come back if the folder does.
      const f = store.get('SELECT kind FROM folders WHERE id = ?', id);
      if (f?.kind === 'inbox') throw fail(409, 'The Inbox holds the only copy of PDFs you dropped in.');
      store.run('DELETE FROM folders WHERE id = ?', id); emit('library');
    }],
    ['POST', /^\/api\/folders\/(\d+)\/rescan$/, ({ id }) => jobs.scan(id)],
    ['POST', /^\/api\/rescan$/, async () => (await Promise.all(store.all('SELECT id FROM folders').map((f) => jobs.scan(f.id)))).filter(Boolean)],
    ['POST', /^\/api\/inbox$/, async ({ req, url }) => { const r = await receive(req, url.searchParams.get('name')); emit('library'); jobs.kick(); return r; }],
    ['PATCH', /^\/api\/settings$/, async ({ req }) => changeSettings(await readJson(req))],
    ['GET', /^\/api\/programs$/, () => runningPrograms()],
    ['POST', /^\/api\/visible$/, async ({ req }) => { const b = await readJson(req); if (jobs.viewers.has(b.client)) { jobs.viewers.set(b.client, !!b.visible); jobs.changed(); } }],
    ['GET', /^\/api\/backup$/, ({ res }) => { res.setHeader('Content-Disposition', `attachment; filename="Personal PDF Library backup ${new Date().toISOString().slice(0, 10)}.json"`); return store.exportBackup(); }],
    ['POST', /^\/api\/backup$/, async ({ req }) => {
      const b = await readJson(req, 300 << 20);
      const dir = path.join(dataDir, 'backups'); // What was here before is saved first, so an import can be taken back.
      await fsp.mkdir(dir, { recursive: true });
      await fsp.writeFile(path.join(dir, `before-import-${new Date().toISOString().replace(/[:.]/g, '-')}.json`), JSON.stringify(store.exportBackup()));
      const r = store.importBackup(b);
      emit('library');
      for (const id of r.folders) jobs.scan(id).catch((e) => console.error('Scan failed:', e));
      jobs.kick();
      return { restored: r.restored, folders: r.folders.length };
    }],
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
  function listen(req, res, client) {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' });
    res.write(`event: status\ndata: ${JSON.stringify(jobs.status())}\n\n`);
    clients.set(client, res);
    jobs.viewers.set(client, url0(req).searchParams.get('visible') !== '0');
    jobs.changed(); jobs.kick();
    res.on('close', () => { if (clients.get(client) === res) { clients.delete(client); jobs.viewers.delete(client); jobs.changed(); } });
  }
  const url0 = (req) => new URL(req.url, 'http://x');

  const server = http.createServer((req, res) => {
    handle(req, res).catch((e) => {
      if (!e.status) console.error(req.method, req.url, e);
      if (res.headersSent) res.destroy(); else { req.resume(); json(res, { error: e.status ? e.message : 'Something went wrong in the helper.' }, e.status ?? 500); }
    });
  });
  server.requestTimeout = 0; // Large PDFs can take a while to drop in.
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, '127.0.0.1', resolve); });
  await phone.sync(); await pcs.sync();
  // A first scan that was cut off by closing the app carries on next time.
  for (const f of store.all("SELECT id FROM folders WHERE kind = 'folder' AND scanned_at = 0")) jobs.scan(f.id).catch((e) => console.error('Scan failed:', e));
  let closing;
  const close = () => (closing ??= (async () => {
    jobs.close(); await phone.stop(); await pcs.stop();
    for (const r of clients.values()) r.end();
    server.closeAllConnections();
    await new Promise((r) => server.close(r));
    store.close();
  })());
  return { server, store, jobs, phone, pcs, close, port: server.address().port };
}

function showInExplorer(file) {
  return new Promise((resolve, reject) => {
    // Explorer needs the quotes exactly here. A Windows path can't contain a quote itself.
    const p = spawn('explorer.exe', [`/select,"${file}"`], { windowsVerbatimArguments: true, detached: true, stdio: 'ignore' });
    p.once('error', reject); p.once('spawn', () => { p.unref(); resolve(); });
  });
}
export const lowPriority = () => { try { os.setPriority(0, os.constants.priority.PRIORITY_BELOW_NORMAL); } catch {} };
