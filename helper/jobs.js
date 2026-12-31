// One thing at a time: folder scans first, then thumbnails, then text, then text recognition.
import { fork } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { findGame } from './games.js';
import { scanFolder, tidyInbox } from './scan.js';

const WORKER = path.join(import.meta.dirname, 'worker.js');
const LIMIT = { open: 60e3, thumb: 90e3, text: 180e3, ocr: 240e3 };
class Aborted extends Error {}

export class Jobs {
  constructor({ store, thumbsDir, emit, gameCheckMs = 5000 }) {
    Object.assign(this, { store, thumbsDir, emit, gameCheckMs });
    fs.mkdirSync(thumbsDir, { recursive: true });
    this.scans = []; this.skip = new Set(); this.viewers = new Map(); this.game = null; this.busy = false; this.now = null; this.waiters = [];
  }

  /** Why background work is on hold, or null. */
  blocked() {
    const s = this.store.settings();
    if (s.paused) return 'manual';
    if (s.pauseGames && this.game) return 'game';
    if (s.pauseHidden && ![...this.viewers.values()].some(Boolean)) return 'hidden';
    return null;
  }
  status() {
    const queue = this.store.queue();
    return { busy: this.busy, now: this.now, queue, scansWaiting: this.scans.length, paused: this.busy || this.store.settings().paused ? this.blocked() : null, game: this.game };
  }
  tell(force) {
    clearTimeout(this.teller);
    const wait = force ? 0 : Math.max(0, 500 - (Date.now() - (this.told ?? 0)));
    this.teller = setTimeout(() => { this.told = Date.now(); if (!this.closed) this.emit('status', this.status()); }, wait);
  }
  /** Call after anything that may pause or resume work. */
  changed() {
    if (!this.busy || ['manual', 'hidden'].includes(this.blocked())) this.apply();
    else this.checkGame(true).catch(() => this.apply());
  }
  apply() {
    if (this.blocked()) this.stopWorker(); // Frees the processor at once. The page in hand is done again later.
    else for (const w of this.waiters.splice(0)) w();
    this.tell(true);
  }
  async gate() { while (!this.closed && this.blocked()) { this.tell(true); await new Promise((r) => this.waiters.push(r)); } if (this.closed) throw new Aborted('closed'); }

  /** quiet: nobody asked for it, so it waits for a game to end and leaves files alone that couldn't be read before. */
  scan(folderId, quiet = false) {
    return new Promise((resolve, reject) => { this.scans.push({ folderId, quiet, resolve, reject }); this.kick(); });
  }
  kick() {
    if (this.closed) return;
    this.skip.clear();
    if (!this.busy) this.loop().catch((e) => { if (!(e instanceof Aborted)) console.error('Background work stopped:', e); });
  }
  async checkGame(always) {
    const s = this.store.settings(), before = this.game;
    const game = s.pauseGames ? await findGame(s.games) : null;
    if (this.closed) return;
    this.game = game;
    if (always || game !== before) this.apply();
  }
  async loop() {
    this.busy = true;
    clearTimeout(this.idle);
    const poll = async () => {
      if (!['manual', 'hidden'].includes(this.blocked())) await this.checkGame();
      if (this.busy && !this.closed) this.poller = setTimeout(poll, this.game ? this.gameCheckMs * 2 : this.gameCheckMs);
    };
    try {
      if (!this.scans.length && !this.store.nextJob(this.skip)) return;
      await poll();
      while (!this.closed) {
        const scan = this.scans.shift();
        if (scan) { await this.runScan(scan); continue; }
        const job = this.store.nextJob(this.skip);
        if (!job) break;
        await this.gate();
        try { await this.runJob(job); } catch (e) { if (!(e instanceof Aborted)) throw e; }
      }
    } finally {
      this.busy = false; this.now = null; this.game = null;
      clearTimeout(this.poller);
      this.tell(true);
      this.idle = setTimeout(() => this.stopWorker(), 20e3); // Give the memory back when there's nothing to do.
      this.idle.unref();
      if (!this.closed && this.scans.length) this.kick();
    }
  }
  async runScan({ folderId, quiet, resolve, reject }) {
    const folder = this.store.get('SELECT * FROM folders WHERE id = ?', folderId);
    if (!folder) return resolve(null);
    let last = Date.now();
    // Pressing Rescan also gives files that couldn't be read last time another try.
    if (!quiet) this.store.run("UPDATE manuals SET thumb_state = 'pending', text_state = 'pending' WHERE problem = 'unreadable' AND id IN (SELECT manual_id FROM locations WHERE folder_id = ?)", folderId);
    try {
      if (quiet) await this.gate();
      const r = await scanFolder(this.store, folder, {
        gate: () => (this.closed || this.blocked() ? this.gate() : undefined),
        progress: (p) => { this.now = { kind: 'scan', name: folder.name, ...p }; this.tell(); if (Date.now() - last > 3000) { last = Date.now(); this.emit('library'); } },
      });
      if (folder.kind !== 'inbox') r.tidied = await tidyInbox(this.store);
      this.now = null;
      if (!quiet) this.emit('library'); // Otherwise once, after all of the folders.
      resolve(r);
    } catch (e) { this.now = null; if (this.closed || e instanceof Aborted) resolve(null); else reject(e); }
  }
  async runJob(job) {
    const { store } = this, name = path.basename(job.path).replace(/\.pdf$/i, '');
    this.now = { kind: job.kind, name, page: job.kind === 'text' ? job.done : job.page, total: job.pages };
    this.tell();
    // The record may have changed while the work was running, so only write to the same contents.
    const same = () => store.row(job.id)?.hash === job.hash;
    if (!fs.existsSync(job.path)) { // Unplugged or moved since the last scan. Try again after the next one.
      if (!fs.existsSync(job.root)) store.offline.add(job.folder_id);
      this.skip.add(job.id);
      return;
    }
    if (job.kind === 'thumb') {
      const opened = await this.ask('open', { file: job.path, hash: job.hash });
      if (!opened.ok) {
        const problem = opened.error === 'password' ? 'password' : 'unreadable';
        if (problem === 'unreadable') console.error('Could not read', job.path, '-', opened.error);
        if (same()) store.run('UPDATE manuals SET thumb_state = \'error\', text_state = \'error\', problem = ? WHERE id = ?', problem, job.id);
      } else {
        const page = Math.min(job.thumb_page, opened.pages);
        const r = await this.ask('thumb', { file: job.path, hash: job.hash, page, out: this.thumbFile(job.hash, page) });
        if (same()) store.run('UPDATE manuals SET pages = ?, problem = NULL, thumb_page = ?, thumb_state = CASE WHEN thumb_page IN (?, ?) THEN ? ELSE thumb_state END WHERE id = ?', opened.pages, page, job.thumb_page, page, r.ok ? 'done' : 'error', job.id);
      }
      this.emit('manual', store.manual(job.id));
    } else if (job.kind === 'text') {
      const from = job.done + 1, to = Math.min(job.pages, job.done + 10);
      if (from <= job.pages) {
        const r = await this.ask('text', { file: job.path, hash: job.hash, from, to });
        if (!same()) return;
        // Never lose a page silently: an unreadable stretch is stored empty and goes to text recognition.
        store.addText(job.id, r.ok && r.rows.length ? r.rows : Array.from({ length: to - from + 1 }, (_, i) => ({ page: from + i, text: '' })));
      }
      if (to >= job.pages && same()) { store.run('UPDATE manuals SET text_state = \'done\' WHERE id = ?', job.id); this.emit('manual', store.manual(job.id)); }
    } else {
      const r = await this.ask('ocr', { file: job.path, hash: job.hash, page: job.page });
      if (same()) store.setOcr(job.id, job.page, r.ok ? r.text : '');
    }
  }
  thumbFile(hash, page) { return path.join(this.thumbsDir, `${hash}-${page}.webp`); }

  async ask(op, args) {
    await this.gate();
    const w = await this.worker();
    return new Promise((resolve, reject) => {
      const id = (this.seq = (this.seq ?? 0) + 1);
      const done = (fn, v) => { clearTimeout(timer); w.off('message', onMessage); w.off('exit', onExit); fn(v); };
      const onMessage = (m) => { if (m.id === id) done(resolve, m); };
      const onExit = () => (w.stopping ? done(reject, new Aborted(op)) : done(resolve, { ok: false, error: 'The PDF reader stopped.' }));
      const timer = setTimeout(() => { w.kill(); }, LIMIT[op]); // Counts as a failed file, not as a pause.
      w.on('message', onMessage); w.on('exit', onExit);
      w.send({ id, op, ...args }, (err) => { if (err && !w.connected) onExit(); });
    });
  }
  async worker() {
    if (this.proc) return this.proc;
    const w = fork(WORKER, { stdio: ['ignore', 'ignore', 'pipe', 'ipc'], windowsHide: true, execArgv: ['--max-old-space-size=1024'] });
    this.proc = w;
    let err = '';
    w.stderr.on('data', (d) => { err = (err + d).slice(-2000); });
    w.on('exit', (code) => { if (this.proc === w) this.proc = null; if (code && !w.stopping) console.error('PDF reader stopped:', err); });
    await new Promise((resolve, reject) => { w.once('message', resolve); w.once('exit', () => reject(w.stopping ? new Aborted('start') : new Error('The PDF reader could not start. ' + err))); });
    return w;
  }
  stopWorker() { const w = this.proc; this.proc = null; if (w) { w.stopping = true; w.kill(); } }
  /** Lets go of an open PDF, so Windows allows it to be renamed or deleted. */
  close() {
    this.closed = true;
    clearTimeout(this.poller); clearTimeout(this.idle); clearTimeout(this.teller);
    this.stopWorker();
    for (const w of this.waiters.splice(0)) w();
  }
}
