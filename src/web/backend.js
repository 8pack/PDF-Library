// The website's stand-in for the helper. It runs in a worker inside the browser and answers the same requests.
import { ASSET_TYPES, Library, basename } from '../../shared/library.js';
import { createManual, placeFile, scanFolder, tidyInbox } from '../../shared/scan.js';
import { fail, libraryRoutes, need } from '../../shared/routes.js';
import { createCopies } from './copies.js';
import { defaultSource, handleSource, isInside, key, listSource, sha256 } from './sources.js';

/**
 * db: see shared/library.js. emit(event, data): tells the page. ask(op, args): has the page read a PDF.
 * handles: get(id), put(id, handle), delete(id) for remembered folders. inbox: a folder handle inside the browser.
 * copyFiles: see copies.js. online(url): whether the website can be reached. defaults: { entries, tags, text(hash), thumb(hash) } made when the site was built, or null when they couldn't be loaded.
 */
export async function createBackend({ db, emit, ask, handles, inbox, defaults, copyFiles, careful, online = async () => true }) {
  const store = new Library(db), sources = new Map(), removed = new Map(), copies = createCopies({ store, files: copyFiles, emit });
  if (careful) store.careful = careful;
  db.exec('CREATE TABLE IF NOT EXISTS thumbs (hash TEXT NOT NULL, page INTEGER NOT NULL, data BLOB NOT NULL, PRIMARY KEY (hash, page))');
  db.exec('DELETE FROM thumbs WHERE hash NOT IN (SELECT hash FROM manuals)');
  const folder = (id) => store.get('SELECT * FROM folders WHERE id = ?', id) ?? (() => { throw fail(404, 'That folder isn’t in the library.'); })();
  const rel = (f, path) => path.slice(f.path.length + 1);
  const fileAt = (f, path) => { const s = sources.get(f.id); if (!s?.file) throw new Error('Not connected'); return s.file(rel(f, path)); };

  // ---- folders
  const ioFor = (f) => {
    const s = sources.get(f.id);
    return {
      key, isInside, reachable: async () => !!s && s.reachable(),
      walk: async (_, skip, unread) => { const bad = [], list = await s.list(bad); unread.push(...bad.map((d) => (d ? f.path + '/' + d : f.path))); return list.map((p) => f.path + '/' + p).sort(); },
      stat: async (p) => { if (s.stat) return s.stat(rel(f, p)); const x = await fileAt(f, p); return { size: x.size, mtimeMs: x.lastModified }; },
      hash: async (p) => (s.hash ? s.hash(rel(f, p)) : sha256(await fileAt(f, p))),
    };
  };
  const checkFolders = () => Promise.all(store.all('SELECT id FROM folders').map(async ({ id }) => { if (await sources.get(id)?.reachable()) store.offline.delete(id); else store.offline.add(id); }));
  /** Which chosen folder is inside which other one. A browser gives no paths, but it can say this. */
  const pairs = new WeakMap();
  async function nested(list) {
    const at = (f) => sources.get(f.id)?.handle;
    return Promise.all(list.map(async (f) => {
      if (!at(f) || f.kind !== 'folder') return f;
      if (!pairs.has(at(f))) pairs.set(at(f), new WeakMap());
      const known = pairs.get(at(f));
      let best = null;
      for (const p of list) if (p !== f && p.kind === 'folder' && at(p)) {
        if (!known.has(at(p))) known.set(at(p), await at(p).resolve(at(f)).catch(() => null));
        const names = known.get(at(p));
        if (names?.length && !(best?.length <= names.length)) best = Object.assign([...names], { id: p.id });
      }
      return best ? { ...f, within: { id: best.id, path: best.join('/') } } : f;
    }));
  }
  function freePath(name) {
    const clean = String(name || 'Folder').replace(/[/\\]/g, ' ').trim().slice(0, 100) || 'Folder';
    let p = clean;
    for (let i = 2; store.get('SELECT 1 FROM folders WHERE path = ?', p); i++) p = `${clean} (${i})`;
    return p;
  }
  /** keep: also keep a copy in this browser. Left out, a folder that has one gets it brought up to date. */
  async function connect(id, { handle, files, keep }) {
    if (handle) await handles.put(id, handle); else await handles.delete(id); // An older one is of no use any more.
    sources.set(id, handle ? handleSource(handle) : listSource(files));
    store.offline.delete(id);
    if (files && (keep ?? copies.info(id))) copies.run(id, sources.get(id)); else if (keep === false) await copies.drop(id);
  }
  async function addFolder({ handle, files, path, name, tags, keep }) {
    const back = !handle && !files && removed.get(path); // Undo after removing a folder.
    if (!handle && !files && !back) throw fail(400, 'Choose a folder first.');
    if (handle) for (const [id, s] of sources) if (s.handle && await s.handle.isSameEntry(handle)) throw fail(409, `“${folder(id).name}” is already in your library.`);
    const title = back ? path : handle?.name ?? name;
    // A folder from a backup, or one from an earlier visit that this browser couldn't remember, takes its place again.
    const waiting = !back && store.get('SELECT id FROM folders WHERE path = ? AND kind = \'folder\'', title ?? '');
    // So does one that is open from its copy, when the same folder is added once more.
    const again = waiting && files && sources.get(waiting.id)?.copied && files.some((f) => store.get('SELECT 1 FROM locations WHERE folder_id = ? AND path = ?', waiting.id, `${title}/${f.path}`));
    let id = waiting && (!sources.has(waiting.id) || again) ? waiting.id : null;
    if (!id) { const p = freePath(title); id = Number(store.run('INSERT INTO folders (path, name) VALUES (?, ?)', p, String(name || p).slice(0, 100)).lastInsertRowid); }
    if (back) {
      copies.move(back.id, id); removed.delete(path);
      sources.set(id, back.source.copied ? copies.source(id) : back.source);
      if (back.source.handle) await handles.put(id, back.source.handle);
      if (!back.source.copied && copies.info(id)) copies.run(id, back.source);
    } else await connect(id, { handle, files, keep });
    store.tagFolder(id, { add: tagIds(tags) });
    emit('library');
    jobs.scan(id).then((r) => { if (r?.unreadable) emit('unread', { folder: r.folder, n: r.unreadable }); }).catch((e) => { console.error('Scan failed:', e); emit('unread', { folder: folder(id).name, n: 0 }); });
    return { id };
  }
  async function keepCopy(file) {
    const name = basename(String(file?.name ?? '')).replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').replace(/[. ]+$/, '');
    if (!/\.pdf$/i.test(name) || name.length > 200) throw fail(400, 'Only PDF files can be added.');
    if (!(await file.slice(0, 1024).text()).includes('%PDF-')) throw fail(400, `“${name}” isn’t a PDF.`);
    const hash = await sha256(file), had = store.get('SELECT m.id FROM manuals m JOIN locations l ON l.manual_id = m.id AND l.present = 1 WHERE m.hash = ?', hash);
    if (had) return { id: had.id, existing: true };
    if (!inbox) throw fail(400, 'This browser can’t keep a copy. Add the folder that holds the PDF instead.');
    let as = name;
    for (let i = 2; await inbox.getFileHandle(as).then(() => true, () => false); i++) as = `${name.slice(0, -4)} (${i}).pdf`;
    const out = await (await inbox.getFileHandle(as, { create: true })).createWritable();
    await out.write(file); await out.close();
    const box = store.get('SELECT * FROM folders WHERE kind = \'inbox\''), saved = await (await inbox.getFileHandle(as)).getFile();
    const id = store.tx(() => { const m = store.get('SELECT id FROM manuals WHERE hash = ?', hash)?.id ?? createManual(store, hash, as); placeFile(store, m, box.id, `${box.path}/${as}`, { size: saved.size, mtimeMs: saved.lastModified }); return m; });
    return { id, existing: false };
  }

  /** The file of a manual, from the first of its places that can be read: { file } on this device or { url } on the website. */
  async function open(id) {
    const m = store.manual(id), spots = m ? [m.path, ...m.copies] : [];
    for (const path of spots) {
      const l = store.get('SELECT * FROM locations WHERE path = ?', path), f = folder(l.folder_id), s = sources.get(f.id);
      try { if (s?.url) return { url: s.url(rel(f, path)) }; const file = await fileAt(f, path); if (file.size === l.size) return { file }; } catch {}
    }
    throw fail(404, 'This file can’t be reached. Connect its folder again, or press Rescan if it was moved.');
  }

  /** Where the first of these paths that has a folder on this device is: { handle }, or { why } there is none to show. */
  async function place(paths) {
    let why = 'gone';
    for (const path of paths) {
      const f = store.all('SELECT * FROM folders').filter((x) => isInside(path, x.path)).sort((a, b) => b.path.length - a.path.length)[0], s = f && sources.get(f.id);
      if (s?.handle && f.kind === 'folder') { try { return { handle: await s.at(rel(f, path)) }; } catch { continue; } }
      if (f) why = f.kind === 'folder' ? (s ? 'browser' : 'gone') : f.kind;
    }
    return { why };
  }

  // ---- background work, one thing at a time as in the helper
  const jobs = {
    scans: [], skip: new Set(), busy: false, now: null, visible: true, waiters: [],
    blocked() { const s = store.settings(); return s.paused ? 'manual' : s.pauseHidden && !this.visible ? 'hidden' : null; },
    status() { return { busy: this.busy, now: this.now, queue: store.queue(), scansWaiting: this.scans.length, paused: this.busy || store.settings().paused ? this.blocked() : null, game: null }; },
    tell(force) { clearTimeout(this.teller); this.teller = setTimeout(() => { this.told = Date.now(); emit('status', this.status()); }, force ? 0 : Math.max(0, 500 - (Date.now() - (this.told ?? 0)))); },
    changed() { if (!this.blocked()) for (const w of this.waiters.splice(0)) w(); this.tell(true); },
    async gate() { while (this.blocked()) { this.tell(true); await new Promise((r) => this.waiters.push(r)); } },
    scan(id) { return new Promise((resolve, reject) => { this.scans.push({ id, resolve, reject }); this.kick(); }); },
    kick() { this.skip.clear(); if (!this.busy) this.loop().catch((e) => console.error('Background work stopped:', e)); },
    async loop() {
      this.busy = true;
      try {
        for (;;) {
          const scan = this.scans.shift(), job = !scan && store.nextJob(this.skip);
          if (!scan && !job) break;
          await this.gate();
          if (scan) await this.runScan(scan); else await this.run(job);
        }
      } finally { this.busy = false; this.now = null; this.tell(true); if (this.scans.length) this.kick(); }
    },
    async runScan({ id, resolve, reject }) {
      const f = store.get('SELECT * FROM folders WHERE id = ?', id);
      if (!f) return resolve(null);
      let last = Date.now();
      store.run('UPDATE manuals SET thumb_state = \'pending\', text_state = \'pending\' WHERE problem = \'unreadable\' AND id IN (SELECT manual_id FROM locations WHERE folder_id = ?)', id);
      try {
        const r = await scanFolder(store, f, { io: ioFor(f), gate: () => this.gate(), progress: (p) => { this.now = { kind: 'scan', name: f.name, ...p }; this.tell(); if (Date.now() - last > 3000) { last = Date.now(); emit('library'); } } });
        // A PDF taken off the website is simply no longer there. What was noted about it is kept, in case it returns.
        if (f.kind === 'default') store.run('DELETE FROM locations WHERE folder_id = ? AND present = 0', id);
        if (f.kind === 'folder') r.tidied = await tidyInbox(store, { exists: async (l) => fileAt(folder(l.folder_id), l.other).then(() => true, () => false), remove: (l, box) => inbox.removeEntry(rel(box, l.path)) });
        resolve(r);
      } catch (e) { reject(e); } finally { this.now = null; emit('library'); }
    },
    async run(job) {
      this.now = { kind: job.kind, name: basename(job.path).replace(/\.pdf$/i, ''), page: job.kind === 'text' ? job.done : job.page, total: job.pages };
      this.tell();
      const same = () => store.row(job.id)?.hash === job.hash, ready = defaults && sources.get(defaultId)?.byHash?.get(job.hash);
      const bad = (problem) => { if (same()) store.run('UPDATE manuals SET thumb_state = \'error\', text_state = \'error\', problem = ? WHERE id = ?', problem, job.id); };
      if (ready && job.kind === 'thumb' && (ready.problem || job.thumb_page === 1)) {
        if (ready.problem) bad(ready.problem); else if (same()) store.run('UPDATE manuals SET pages = ?, problem = NULL, thumb_state = CASE WHEN thumb_page = 1 THEN \'done\' ELSE thumb_state END WHERE id = ?', ready.pages, job.id);
        return emit('manual', store.manual(job.id));
      }
      if (ready && job.kind === 'text') {
        const rows = await defaults.text(job.hash).catch(() => null);
        if (!rows) { this.skip.add(job.id); return; }
        if (same()) { store.addText(job.id, rows); store.run('UPDATE manuals SET text_state = \'done\' WHERE id = ?', job.id); emit('manual', store.manual(job.id)); }
        return;
      }
      let from;
      try { from = await open(job.id); } catch { await checkFolders(); this.skip.add(job.id); return; }
      const read = (op, args = {}) => ask(op, { ...from, hash: job.hash, ...args }).then((r) => ({ ok: true, ...r }), (e) => ({ ok: false, error: e.message }));
      // Without a connection nothing can be said about a PDF or the text recognition on the website, so it is tried again another time.
      const cut = async (r) => { if (r.ok || !(from.url || job.kind === 'ocr') || await online(from.url ?? '/ocr/worker.min.js')) return false; this.skip.add(job.id); return true; };
      if (job.kind === 'thumb') {
        const r = await read('thumb', { page: job.thumb_page });
        if (await cut(r)) return;
        if (!r.ok) bad(r.error === 'password' ? 'password' : 'unreadable');
        else if (same()) {
          if (r.data) store.run('INSERT OR REPLACE INTO thumbs VALUES (?, ?, ?)', job.hash, r.page, r.data);
          store.run('UPDATE manuals SET pages = ?, problem = NULL, thumb_page = CASE WHEN thumb_page = ? THEN ? ELSE thumb_page END, thumb_state = CASE WHEN thumb_page IN (?, ?) THEN ? ELSE thumb_state END WHERE id = ?', r.pages, job.thumb_page, r.page, job.thumb_page, r.page, r.data ? 'done' : 'error', job.id);
        }
        emit('manual', store.manual(job.id));
      } else if (job.kind === 'text') {
        const a = job.done + 1, b = Math.min(job.pages, job.done + 10);
        if (a <= job.pages) {
          const r = await read('text', { from: a, to: b });
          if (!same() || await cut(r)) return;
          store.addText(job.id, r.ok && r.rows.length ? r.rows : Array.from({ length: b - a + 1 }, (_, i) => ({ page: a + i, text: '' })));
        }
        if (b >= job.pages && same()) { store.run('UPDATE manuals SET text_state = \'done\' WHERE id = ?', job.id); emit('manual', store.manual(job.id)); }
      } else { const r = await read('ocr', { page: job.page }); if (await cut(r)) return; if (same()) store.setOcr(job.id, job.page, r.ok ? r.text : ''); }
    },
  };

  /** The website's own tags and product info on the Default PDFs. They live outside the visitor's library, so nothing here can change them. */
  function fixedTags() {
    const by = new Map((defaults?.entries ?? []).map((e) => [e.path, e])), manuals = {}, info = {};
    for (const l of store.all('SELECT l.manual_id id, l.path, f.path root FROM locations l JOIN folders f ON f.id = l.folder_id WHERE f.kind = \'default\' AND l.present = 1')) { const e = by.get(l.path.slice(l.root.length + 1)); if (e?.tags?.length) manuals[l.id] = e.tags; if (Object.keys(e?.info ?? {}).length) info[l.id] = e.info; }
    return { tags: defaults?.tags ?? [], manuals, info };
  }

  // ---- requests
  const { manualId, tagIds, routes: shared } = libraryRoutes({ store, emit, kick: () => jobs.kick() });
  const SETTINGS = { string: ['theme', 'border', 'view', 'sort', 'pages'], boolean: ['darkPages', 'group', 'folders', 'brands', 'withDefault', 'hideDefault', 'leftOpen', 'rightOpen', 'pauseHidden', 'paused'] };
  const routes = [
    ...shared,
    ['GET', /^\/api\/library$/, async () => {
      await checkFolders();
      return { folders: (await nested(store.folders().filter((f) => f.kind === 'folder' || f.count))).map((f) => ({ ...f, copy: copies.info(f.id) })), tags: store.tags(), manuals: store.manuals(), settings: store.publicSettings(), status: jobs.status(), fixed: fixedTags() };
    }],
    ['POST', /^\/api\/folders$/, ({ body }) => addFolder(body)],
    ['GET', /^\/api\/folders\/(\d+)\/handle$/, ({ id }) => sources.get(id)?.handle ?? null],
    ['POST', /^\/api\/folders\/(\d+)\/connect$/, async ({ id, body }) => { folder(id); if (body.handle || body.files) { // The same folder again, or where it was moved to.
      const f = folder(id), name = body.handle?.name ?? body.name;
      if (body.handle) for (const [o, s] of sources) if (o !== id && s.handle && await s.handle.isSameEntry(body.handle)) throw fail(409, `“${folder(o).name}” is already in your library.`);
      await connect(id, body);
      if (name && f.name === f.path) store.run('UPDATE folders SET name = ? WHERE id = ?', String(name).slice(0, 100), id);
    } return jobs.scan(id); }],
    ['POST', /^\/api\/folders\/(\d+)\/copy$/, async ({ id, body }) => { // Turns the copy on or off. choose: the folder has to be chosen first.
      const s = sources.get(folder(id).id);
      if (body.on) { if (!s || s.copied || s.handle) return { choose: true }; copies.run(id, s); } else { await copies.drop(id); if (s?.copied) { sources.delete(id); store.offline.add(id); } }
      emit('library');
    }],
    ['POST', /^\/api\/folders\/(\d+)\/rescan$/, ({ id }) => jobs.scan(id)],
    ['POST', /^\/api\/rescan$/, async () => (await Promise.all(store.all('SELECT id FROM folders').map((f) => jobs.scan(f.id)))).filter(Boolean)],
    ['DELETE', /^\/api\/folders\/(\d+)$/, async ({ id }) => { const f = folder(id), s = sources.get(id); shared.find(([m, re]) => m === 'DELETE' && re.test('/api/folders/1'))[2]({ id }); if (s) removed.set(f.path, { id, source: s }); setTimeout(() => copies.clean(), 15e3).unref?.(); sources.delete(id); await handles.delete(id); }],
    ['POST', /^\/api\/inbox$/, async ({ body }) => { const r = await keepCopy(body.file); emit('library'); jobs.kick(); return r; }],
    ['GET', /^\/api\/manuals\/(\d+)\/file$/, ({ id }) => open(manualId(id))],
    ['GET', /^\/api\/manuals\/(\d+)\/place$/, ({ id }) => { const m = store.manual(manualId(id)); return place([m.path, ...m.copies]); }],
    ['GET', /^\/api\/place$/, ({ params }) => place([params.get('path') ?? ''])],
    ['GET', /^\/api\/manuals\/(\d+)\/thumb$/, ({ id }) => {
      const m = store.row(manualId(id)), t = store.get('SELECT data FROM thumbs WHERE hash = ? AND page = ?', m.hash, m.thumb_page);
      if (t) return { data: t.data, type: 'image/webp' };
      if (m.thumb_page === 1 && defaults && sources.get(defaultId)?.byHash?.has(m.hash)) return { url: defaults.thumb(m.hash) };
      if (m.thumb_state === 'done') { store.run('UPDATE manuals SET thumb_state = \'pending\' WHERE id = ?', id); jobs.kick(); }
      throw fail(404, 'Not made yet.');
    }],
    ['GET', /^\/api\/assets\/(\d+)$/, ({ id }) => { const a = store.asset(id); if (!a) throw fail(404, 'Not found.'); return { data: a.data, type: a.mime }; }],
    ['POST', /^\/api\/assets$/, ({ body: { data, type } }) => { if (!ASSET_TYPES.includes(type)) throw fail(415, 'Use an SVG, PNG, JPEG or WebP picture.'); need(data?.byteLength, 'That file is empty.'); if (data.byteLength > 5 << 20) throw fail(413, 'That is too large.'); return { id: store.addAsset(type, new Uint8Array(data)) }; }],
    ['PATCH', /^\/api\/settings$/, ({ body }) => { store.setSettings(Object.fromEntries(Object.entries(SETTINGS).flatMap(([t, ks]) => ks.filter((k) => typeof body[k] === t).map((k) => [k, t === 'string' ? body[k].slice(0, 30) : body[k]])))); if (Array.isArray(body.searches)) store.setSettings({ searches: body.searches }); if ('paused' in body || 'pauseHidden' in body) jobs.changed(); return { settings: store.publicSettings() }; }],
    ['POST', /^\/api\/visible$/, ({ body }) => { jobs.visible = !!body.visible; jobs.changed(); }],
    ['GET', /^\/api\/backup$/, () => store.exportBackup()],
    ['POST', /^\/api\/backup$/, ({ body }) => {
      // Folders come back by name and wait to be chosen, since only the person can open a folder to a website.
      const used = new Set(), at = (f) => { const n = basename(f.path) || f.name; let p = n; for (let i = 2; used.has(key(p)) || key(p) === 'default' || key(p) === 'inbox'; i++) p = `${n} (${i})`; used.add(key(p)); return p; };
      const r = store.importBackup(body, at);
      emit('library'); jobs.kick();
      return { restored: r.restored, folders: r.folders.length };
    }],
  ];
  async function handle(method, path, body) {
    const url = new URL('/api' + path, 'http://x');
    // The last match wins, so that a route here can replace a shared one.
    const hit = routes.findLast(([m, re]) => m === method && re.test(url.pathname));
    if (!hit) throw fail(404, 'Not found.');
    const m = url.pathname.match(hit[1]);
    return (await hit[2]({ id: Number(m[1]), id2: Number(m[2]), params: url.searchParams, body: body ?? {} })) ?? { ok: true };
  }

  // ---- start
  for (const [kind, name] of [['default', 'Default'], ['inbox', 'Inbox']]) if (!store.get('SELECT 1 FROM folders WHERE kind = ?', kind)) store.run('INSERT INTO folders (path, name, kind) VALUES (?, ?, ?)', freePath(name), name, kind);
  const defaultId = store.get('SELECT id FROM folders WHERE kind = \'default\'').id;
  if (defaults) sources.set(defaultId, defaultSource(defaults.entries));
  if (inbox) sources.set(store.get('SELECT id FROM folders WHERE kind = \'inbox\'').id, handleSource(inbox));
  for (const { id } of store.all('SELECT id FROM folders WHERE kind = \'folder\'')) { const h = await handles.get(id); if (copies.info(id)?.done) sources.set(id, copies.source(id)); else if (h) sources.set(id, handleSource(h)); }
  await copies.clean(true);
  await checkFolders();
  // Wait for the public PDFs, so that the first thing shown is complete.
  if (defaults) await scanFolder(store, folder(defaultId), { io: ioFor(folder(defaultId)) }).then(() => store.run('DELETE FROM locations WHERE folder_id = ? AND present = 0', defaultId));
  for (const f of store.all('SELECT id FROM folders WHERE kind = \'folder\' AND scanned_at = 0')) if (sources.has(f.id)) jobs.scan(f.id).catch((e) => console.error('Scan failed:', e));
  jobs.kick();
  return { handle, store, jobs };
}
