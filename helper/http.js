// Small HTTP pieces shared by the laptop and phone servers.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { isInside } from './scan.js';

export const fail = (status, message) => Object.assign(new Error(message), { status });
const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', svg: 'image/svg+xml', png: 'image/png', webp: 'image/webp', json: 'application/json', webmanifest: 'application/manifest+json', wasm: 'application/wasm', ico: 'image/x-icon' };
export const CSP = "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data: blob:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";

export function headers(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader('Content-Security-Policy', CSP);
}
export function json(res, value, status = 200) {
  const body = JSON.stringify(value ?? { ok: true });
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(body);
}
export async function body(req, limit = 5 << 20) {
  const parts = [];
  let n = 0;
  for await (const c of req) { n += c.length; if (n > limit) throw fail(413, 'That is too large.'); parts.push(c); }
  return Buffer.concat(parts);
}
export async function readJson(req, limit) {
  if (!/^application\/json/.test(req.headers['content-type'] ?? '')) throw fail(415, 'Expected JSON.');
  try { return JSON.parse((await body(req, limit)).toString('utf8') || '{}'); } catch (e) { throw e.status ? e : fail(400, 'That request could not be read.'); }
}

export async function sendFile(req, res, file, { type, cache = 'no-cache' } = {}) {
  let st;
  try { st = await fsp.stat(file); } catch { throw fail(404, 'Not found.'); }
  if (!st.isFile()) throw fail(404, 'Not found.');
  const h = { 'Content-Type': type ?? TYPES[path.extname(file).slice(1).toLowerCase()] ?? 'application/octet-stream', 'Cache-Control': cache, 'Accept-Ranges': 'bytes' };
  let start = 0, end = st.size - 1, status = 200;
  const m = req.headers.range?.match(/^bytes=(\d*)-(\d*)$/);
  if (m && (m[1] || m[2])) {
    if (m[1]) { start = Number(m[1]); if (m[2]) end = Math.min(end, Number(m[2])); } else start = Math.max(0, st.size - Number(m[2]));
    if (start > end) { res.writeHead(416, { 'Content-Range': `bytes */${st.size}` }); return res.end(); }
    status = 206;
    h['Content-Range'] = `bytes ${start}-${end}/${st.size}`;
  }
  h['Content-Length'] = Math.max(0, end - start + 1);
  res.writeHead(status, h);
  if (req.method === 'HEAD' || st.size === 0) return res.end();
  const s = fs.createReadStream(file, { start, end });
  s.on('error', () => res.destroy());
  res.on('close', () => s.destroy()); // Don't keep a file open after the page stops reading it.
  s.pipe(res);
}

/** Serves the built page. */
export function sendStatic(req, res, dist, pathname, index) {
  const rel = pathname === '/' ? index : decodeURIComponent(pathname).slice(1), file = path.resolve(dist, rel);
  if (!isInside(file, dist)) throw fail(404, 'Not found.');
  return sendFile(req, res, file, { cache: /^(assets|pdfjs[^/]*)\//.test(rel) ? 'public, max-age=31536000, immutable' : 'no-cache' });
}

export async function sendManual(req, res, store, id) {
  const spots = store.all('SELECT l.path, f.path root FROM locations l JOIN folders f ON f.id = l.folder_id WHERE l.manual_id = ? AND l.present = 1', id);
  for (const s of spots) {
    try {
      // Follow links first: only files that really are inside one of the added folders are served.
      if (isInside(await fsp.realpath(s.path), await fsp.realpath(s.root))) return await sendFile(req, res, s.path, { type: 'application/pdf', cache: 'no-store' });
    } catch (e) { if (res.headersSent) throw e; }
  }
  throw fail(404, 'This file can’t be reached. If it is on another drive, plug the drive in.');
}
export async function sendThumb(req, res, store, jobs, id) {
  const m = store.row(id);
  if (!m) throw fail(404, 'Not found.');
  const file = jobs.thumbFile(m.hash, m.thumb_page);
  if (!fs.existsSync(file)) {
    if (m.thumb_state === 'done') { store.run('UPDATE manuals SET thumb_state = \'pending\' WHERE id = ?', id); jobs.kick(); }
    throw fail(404, 'Not made yet.');
  }
  return sendFile(req, res, file, { cache: 'private, max-age=31536000, immutable' });
}
export function sendAsset(res, store, id) {
  const a = store.asset(id);
  if (!a) throw fail(404, 'Not found.');
  // An uploaded SVG can hold scripts. The sandbox stops them, even if the picture is opened by itself.
  res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox");
  res.writeHead(200, { 'Content-Type': a.mime, 'Cache-Control': 'private, max-age=31536000, immutable' });
  res.end(Buffer.from(a.data));
}
