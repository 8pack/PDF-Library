import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHelper } from '../helper/server.js';

export const until = async (fn, ms = 30000, what = 'condition') => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) throw new Error('Timed out waiting for ' + what); await new Promise((r) => setTimeout(r, 60)); } };
/** A helper with its own temporary data and folders, plus a page that is "open" so that jobs may run. */
export async function setup(t, opts = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-test-')), books = path.join(dir, 'books'), shown = [];
  fs.mkdirSync(books);
  const make = () => createHelper({ dataDir: path.join(dir, 'data'), defaultDir: null, port: 0, phonePort: 0, oldPort: 0, phoneHost: '127.0.0.1', gameCheckMs: 300, explorer: async (f) => { shown.push(f); }, ...opts });
  const x = { dir, books, shown };
  const start = async () => {
    // Now and then the free port Windows gives is one that fetch refuses, such as 6000.
    for (;;) { x.h = await make(); if (await fetch('http://127.0.0.1:' + x.h.port + '/api/health').then(() => true, (e) => e.cause?.message !== 'bad port')) break; await x.h.close(); }
    x.url = `http://127.0.0.1:${x.h.port}`;
    if (opts.page !== false) { const r = await fetch(x.url + '/api/events?client=test'); x.events = r.body.getReader(); await x.events.read(); }
  };
  await start();
  x.restart = async () => { await x.h.close(); await start(); };
  x.api = async (method, p, b) => {
    const r = await fetch(x.url + '/api' + p, { method, headers: b === undefined ? {} : { 'Content-Type': 'application/json' }, body: b === undefined ? undefined : JSON.stringify(b) });
    const j = await r.json();
    if (!r.ok) throw Object.assign(new Error(j.error), { status: r.status });
    return j;
  };
  x.put = (name, buf) => { const f = path.join(books, name); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, buf); return f; };
  x.lib = () => x.api('GET', '/library');
  x.find = async (name) => (await x.lib()).manuals.find((m) => m.name === name);
  x.idle = () => until(async () => { const s = x.h.jobs.status(); return !s.busy && !s.scansWaiting; }, 60000, 'background work to finish');
  x.add = async (p = books, more = {}) => { const r = await x.api('POST', '/folders', { path: p, ...more }); await x.idle(); return r.id; };
  x.rescan = async () => { const r = await x.api('POST', '/rescan'); await x.idle(); return r; };
  t.after(async () => { await x.h.close(); await new Promise((r) => setTimeout(r, 150)); fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); });
  return x;
}
