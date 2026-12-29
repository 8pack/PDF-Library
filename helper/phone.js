// Read-only access over the home network, for phones and other PCs. Off unless switched on in Settings, and always behind a PIN.
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { fail, headers, json, readJson, sendAsset, sendManual, sendStatic, sendThumb } from './http.js';

export function hashPin(pin) { const salt = randomBytes(16); return salt.toString('hex') + ':' + scryptSync(pin, salt, 32).toString('hex'); }
export function checkPin(pin, stored) {
  const [salt, hash] = stored.split(':');
  return timingSafeEqual(scryptSync(String(pin), Buffer.from(salt, 'hex'), 32), Buffer.from(hash, 'hex'));
}
export function addresses(port) {
  return Object.values(os.networkInterfaces()).flat().filter((a) => a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.')).map((a) => `http://${a.address}:${port}`);
}

/** Rewrites paths to start at the library folder's name, so another device can group by folder without learning where the files are. */
export function shortPaths(folders) {
  const plain = (p) => p.replace(/\\/g, '/').replace(/\/+$/, ''), low = (p) => plain(p).toLowerCase() + '/', used = new Set(), out = [];
  // Longest first: a file is in the innermost folder that holds it.
  const holder = (p) => out.filter((f) => low(p).startsWith(f.low) && low(p) !== f.low).sort((a, b) => b.low.length - a.low.length)[0];
  const short = (p) => { const f = holder(p); return f && f.short + plain(p).slice(f.low.length - 1); };
  for (const f of [...folders].sort((a, b) => a.path.length - b.path.length)) {
    const name = f.name.replace(/[\\/]/g, ' ').trim() || 'Folder';
    let mine = short(f.path) ?? name;
    for (let i = 2; used.has(mine.toLowerCase()); i++) mine = `${name} (${i})`;
    used.add(mine.toLowerCase()); out.push({ id: f.id, low: low(f.path), short: mine });
  }
  return { folder: (id) => out.find((f) => f.id === id).short, file: short };
}

const DAY = 24 * 3600e3;
export class Phone {
  /** oldPort: where other PCs used to go. It only leads to the address above. */
  constructor({ store, jobs, dist, port, oldPort, host = '0.0.0.0' }) { Object.assign(this, { store, jobs, dist, port, oldPort, host, tries: new Map(), sessions: new Map(), server: null, old: null, error: null }); }
  info() { const on = !!this.server?.listening; return { on, addresses: on ? addresses(this.server.address().port) : [], error: this.error }; }

  async sync() {
    const s = this.store.settings(), want = s.phoneEnabled && !!s.phonePin;
    if (want && !this.server) await this.start();
    if (!want && this.server) await this.stop();
  }
  start() {
    this.error = null;
    this.server = http.createServer((req, res) => { headers(res); this.handle(req, res).catch((e) => { if (res.headersSent) res.destroy(); else json(res, { error: e.status ? e.message : 'Something went wrong.' }, e.status ?? 500); }); });
    return new Promise((resolve) => {
      const listening = async () => { await this.lead(); resolve(); };
      this.server.once('error', (e) => { this.error = e.code === 'EADDRINUSE' ? `Port ${this.port} is already in use.` : e.message; this.server = null; resolve(); });
      this.server.listen(this.port, this.host, listening);
    });
  }
  /** Sends anyone at the old address on to this one. Doing without it is no problem, so a port that is taken is left alone. */
  lead() {
    const to = this.server.address().port;
    this.old = http.createServer((req, res) => {
      headers(res);
      const name = this.hostOf(req);
      if (!name) return json(res, { error: 'Open this page by its number address.' }, 403);
      // A page that is still open there asks for the PIN, and then says what to do.
      if (req.url.startsWith('/api/')) return json(res, { error: 'This page has moved. Refresh it to go to the new address.' }, req.url.startsWith('/api/login') ? 410 : 401);
      res.writeHead(302, { Location: `http://${name}:${to}/`, 'Cache-Control': 'no-store' }); res.end();
    });
    return new Promise((r) => { this.old.once('error', () => { this.old = null; r(); }); this.old.listen(this.oldPort, this.host, r); });
  }
  async stop() {
    this.sessions.clear();
    const all = [this.server, this.old].filter((s) => s?.listening);
    this.server = this.old = null;
    await Promise.all(all.map((s) => { s.closeAllConnections(); return new Promise((r) => s.close(r)); }));
  }
  /** The name this PC was asked for by, if it is one of its own. Another website could point its name here. */
  hostOf(req) { const name = (req.headers.host ?? '').replace(/:\d+$/, ''); return net.isIP(name) || name.toLowerCase() === os.hostname().toLowerCase() ? name : null; }

  signedIn(req) {
    const t = (req.headers.cookie ?? '').split(/;\s*/).find((c) => c.startsWith('ml='))?.slice(3), until = t && this.sessions.get(t);
    if (until && until > Date.now()) return true;
    if (t) this.sessions.delete(t);
    return false;
  }
  async login(req, res) {
    const who = req.socket.remoteAddress, t = this.tries.get(who) ?? { n: 0, until: 0 }, all = this.tries.get('*') ?? { n: 0, until: 0 };
    if (Math.max(t.until, all.until) > Date.now()) throw fail(429, 'Too many wrong PINs. Wait a few minutes and try again.');
    const { pin } = await readJson(req, 1000);
    if (!checkPin(String(pin ?? '').slice(0, 20), this.store.settings().phonePin)) {
      // Five tries for one device and thirty for the whole network, then a wait that doubles each time.
      for (const [k, x, max] of [[who, t, 5], ['*', all, 30]]) { x.n++; if (x.n >= max) x.until = Date.now() + Math.min(DAY, 60e3 * 2 ** (x.n - max)); this.tries.set(k, x); }
      throw fail(401, 'That PIN isn’t right.');
    }
    this.tries.delete(who);
    const token = randomBytes(32).toString('hex');
    this.sessions.set(token, Date.now() + DAY / 2);
    res.setHeader('Set-Cookie', `ml=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=43200`);
    json(res);
  }
  async handle(req, res) {
    const url = new URL(req.url, 'http://x'), p = url.pathname;
    if (!this.hostOf(req)) throw fail(403, 'Open this page by its number address.');
    if (p === '/api/login' && req.method === 'POST') return this.login(req, res);
    if (req.method !== 'GET' && req.method !== 'HEAD') throw fail(405, 'This page is read-only.');
    if (!p.startsWith('/api/')) return sendStatic(req, res, this.dist, ['/index.html', '/phone.html'].includes(p) ? '/' : p, 'index.html');
    if (!this.signedIn(req)) throw fail(401, 'Enter the PIN first.');
    if (p === '/api/library') {
      const s = this.store.settings();
      const folders = this.store.folders(), at = shortPaths(folders);
      return json(res, {
        settings: Object.fromEntries(['theme', 'border', 'view', 'sort', 'group', 'folders', 'brands', 'leftOpen', 'rightOpen', 'pages', 'darkPages'].map((k) => [k, s[k]]).concat([['searches', s.searches.map((x) => { const f = x.place.folder && folders.find((y) => y.path === x.place.folder); return f ? { ...x, place: { folder: at.folder(f.id) } } : x.place.folder ? { ...x, place: 'gone' } : x; })]])), tags: this.store.tags(),
        folders: folders.map((f) => ({ ...f, path: at.folder(f.id) })), manuals: this.store.manuals().map(({ lost, ...m }) => ({ ...m, path: at.file(m.path), copies: m.copies.map(at.file) })),
      });
    }
    if (p === '/api/search') return json(res, await this.store.answerSearch(url.searchParams));
    const find = p.match(/^\/api\/manuals\/(\d+)\/find$/), row = find && this.store.row(Number(find[1]));
    if (row) return json(res, await this.store.answerFind(row.id, url.searchParams));
    const m = p.match(/^\/api\/manuals\/(\d+)\/(file|thumb)$/), a = p.match(/^\/api\/assets\/(\d+)$/);
    if (m?.[2] === 'file') return sendManual(req, res, this.store, Number(m[1]));
    if (m) return sendThumb(req, res, this.store, this.jobs, Number(m[1]));
    if (a) return sendAsset(res, this.store, Number(a[1]));
    throw fail(404, 'Not found.');
  }
}
