// The website's library, run here with Node's SQLite and pretend browser folders. The same shared code answers in the browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createBackend } from '../src/web/backend.js';
import { fromEntry, fromInput, sameFolder } from '../src/web/chosen.js';
import { isPersonal } from '../shared/mode.js';
import { tagFile } from '../helper/publish.js';
import { buildDefaults } from '../scripts/default-data.js';
import { makePdf } from './pdfs.js';
import { setup, until } from './util.js';

/** A folder as a browser hands it over: { 'a.pdf': 'text', sub: {...} }. Set .denied to take permission away. */
class Dir {
  kind = 'directory'; denied = false;
  constructor(name, tree = {}) { this.name = name; this.at = new Map(Object.entries(tree).map(([n, v]) => [n, typeof v === 'string' ? new FileHandle(n, v) : new Dir(n, v)])); }
  check() { if (this.denied) throw Object.assign(new Error('No permission'), { name: 'NotAllowedError' }); }
  async *values() { this.check(); yield* this.at.values(); }
  async get(n, make) { this.check(); if (!this.at.has(n)) { if (!make) throw Object.assign(new Error('None'), { name: 'NotFoundError' }); this.at.set(n, make()); } return this.at.get(n); }
  getDirectoryHandle(n) { return this.get(n); }
  getFileHandle(n, o) { return this.get(n, o?.create && (() => new FileHandle(n, ''))); }
  async removeEntry(n) { this.at.delete(n); }
  async isSameEntry(o) { return o === this; }
  async resolve() { return null; } // None of these is inside another.
}
class FileHandle {
  kind = 'file';
  constructor(name, text) { this.name = name; this.set(text); }
  set(text, time = 1000) { this.file = new File([text], this.name, { lastModified: time }); }
  async getFile() { return this.file; }
  async createWritable() { let d; return { write: async (x) => { d = x; }, close: async () => { this.file = new File([d], this.name, { lastModified: 2000 }); } }; }
}
const pdf = (text) => '%PDF-' + text;
/** Pretends to be the page: each file is one page holding its own text. */
const reader = async (op, { file, page, from }) => { const text = await file.text(); if (op === 'thumb') { if (text.includes('needs a password')) throw new Error('password'); return { pages: 1, page: 1, data: new Uint8Array([1, 2, 3]) }; } return op === 'text' ? { rows: [{ page: from, text }] } : { text: `scan ${page}` }; };

async function site(t, { db = new DatabaseSync(':memory:'), handles = new Map(), inbox = new Dir('Inbox'), defaults = null, ask = reader, disk = new Map(), room = 1e9, online } = {}) {
  const copyFiles = { write: async (n, f) => { const b = await f.arrayBuffer(); disk.set(n, new File([b], n, { lastModified: 5 })); }, read: async (n) => disk.get(n) ?? (() => { throw new Error('gone'); })(), remove: async (n) => { disk.delete(n); }, list: async () => [...disk.keys()], free: async () => room };
  const events = [], b = await createBackend({ db, inbox, defaults, ask, online, copyFiles, emit: (e, d) => events.push([e, d]), handles: { get: async (id) => handles.get(id), put: async (id, h) => handles.set(id, h), delete: async (id) => handles.delete(id) } });
  t.after(() => clearTimeout(b.jobs.teller));
  const x = { ...b, events, handles, inbox, db, disk };
  x.copied = (n = 1) => until(() => events.filter(([e]) => e === 'copied').length >= n, 5000, 'the copy');
  x.api = (m, p, body) => b.handle(m, p, body);
  x.lib = () => x.api('GET', '/library');
  x.find = async (name) => (await x.lib()).manuals.find((m) => m.name === name);
  x.idle = () => until(() => !b.jobs.busy && !b.jobs.scans.length, 5000, 'work to finish');
  x.add = async (what) => { const r = await x.api('POST', '/folders', what); await x.idle(); return r.id; };
  return x;
}
const ERROR = 'Error code E24 means the drain is blocked';

test('IS_PERSONAL chooses the version', () => {
  for (const v of [undefined, '', 'true', 'TRUE']) assert.equal(isPersonal({ IS_PERSONAL: v }), true);
  assert.equal(isPersonal({ IS_PERSONAL: 'false' }), false);
  assert.throws(() => isPersonal({ IS_PERSONAL: 'no' }), /true for the version on this PC/);
});
test('website: a chosen folder is read, searched and tagged, and only its PDFs count', async (t) => {
  const x = await site(t), dir = new Dir('Manuals', { 'Washer.pdf': pdf(ERROR), 'notes.txt': 'no', Car: { 'Golf.PDF': pdf('oil and filters for the car') } });
  const id = await x.add({ handle: dir }), lib = await x.lib(), m = await x.find('Washer');
  assert.deepEqual(lib.manuals.map((k) => [k.name, k.path, k.state, k.pages]).sort(), [['Golf', 'Manuals/Car/Golf.PDF', 'ok', 1], ['Washer', 'Manuals/Washer.pdf', 'ok', 1]]);
  assert.deepEqual(lib.folders.map((f) => [f.kind, f.count]), [['folder', 2]], 'an empty Default and Inbox stay out of sight');
  assert.deepEqual((await x.api('GET', '/search?q=' + encodeURIComponent('e24 drain'))).map((r) => r.id), [m.id]);
  const { id: tag } = await x.api('POST', '/tags', { name: 'kitchen' });
  await x.api('POST', '/manuals/bulk', { ids: [m.id], add: [tag] }); await x.api('PATCH', `/manuals/${m.id}`, { notes: 'filter 12' });
  assert.deepEqual([(await x.find('Washer')).tags, (await x.find('Washer')).notes], [[tag], 'filter 12']);
  assert.equal((await (await x.api('GET', `/manuals/${m.id}/file`)).file.text()), pdf(ERROR));
  assert.equal((await x.api('GET', `/manuals/${m.id}/thumb`)).data.length, 3);
  await assert.rejects(x.api('POST', '/folders', { handle: dir }), { status: 409 }); await assert.rejects(x.api('GET', '/nothing'), { status: 404 });
  // The file is renamed and moved: same contents, same record.
  dir.at.get('Car').at.set('Bosch.pdf', new FileHandle('Bosch.pdf', pdf(ERROR))); dir.at.delete('Washer.pdf');
  await x.api('POST', `/folders/${id}/rescan`); assert.deepEqual([(await x.find('Bosch')).id, (await x.find('Bosch')).tags], [m.id, [tag]]);
});
test('website: a folder needs permission again after a restart, and loses nothing meanwhile', async (t) => {
  const dir = new Dir('Manuals', { 'A.pdf': pdf('words') }), a = await site(t), id = await a.add({ handle: dir }), m = await a.find('A');
  await a.api('PATCH', `/manuals/${m.id}`, { notes: 'mine' });
  dir.denied = true;
  const b = await site(t, { db: a.db, handles: a.handles, inbox: a.inbox });
  assert.deepEqual([(await b.find('A')).state, (await b.find('A')).notes], ['offline', 'mine']);
  await assert.rejects(b.api('GET', `/manuals/${m.id}/file`), { status: 404 });
  assert.equal((await b.api('POST', `/folders/${id}/rescan`)).offline, true); assert.equal((await b.find('A')).state, 'offline', 'not marked missing');
  assert.equal(await b.api('GET', `/folders/${id}/handle`), dir);
  dir.denied = false; await b.api('POST', `/folders/${id}/connect`, {});
  assert.equal((await b.find('A')).state, 'ok');
});
test('website: a browser that can’t remember folders gets the same one back when it is chosen again', async (t) => {
  const files = [{ path: 'sub/A.pdf', file: new File([pdf('words')], 'A.pdf', { lastModified: 5 }) }], a = await site(t), id = await a.add({ name: 'Books', files });
  await a.api('PATCH', `/manuals/${(await a.find('A')).id}`, { notes: 'kept' });
  const b = await site(t, { db: a.db, handles: a.handles });
  assert.equal((await b.find('A')).state, 'offline');
  assert.equal(await b.add({ name: 'Books', files }), id); assert.deepEqual([(await b.find('A')).state, (await b.find('A')).notes], ['ok', 'kept']);
  // Removing a folder and undoing it.
  await b.api('DELETE', `/folders/${id}`); assert.equal((await b.lib()).manuals.length, 0);
  await b.add({ path: 'Books', name: 'My books', tags: [] }); assert.deepEqual([(await b.find('A')).notes, (await b.lib()).folders[0].name], ['kept', 'My books']);
});
test('website: a dropped PDF is kept in the browser until its folder is added', async (t) => {
  const x = await site(t), file = new File([pdf('dropped words')], 'D.pdf');
  const r = await x.api('POST', '/inbox', { file }); await x.idle();
  assert.equal(r.existing, false); assert.equal((await x.find('D')).folder, 'Inbox'); assert.equal((await x.api('POST', '/inbox', { file })).existing, true);
  await assert.rejects(x.api('POST', '/inbox', { file: new File(['hello'], 'x.pdf') }), { status: 400 });
  await x.add({ handle: new Dir('Real', { 'D.pdf': pdf('dropped words') }) });
  assert.deepEqual([(await x.find('D')).id, (await x.find('D')).folder, x.inbox.at.size], [r.id, 'Real', 0]);
});
test('website: work waits while the tab is hidden or paused, and a locked PDF is marked', async (t) => {
  const x = await site(t);
  await x.api('POST', '/visible', { visible: false });
  x.api('POST', '/folders', { handle: new Dir('M', { 'A.pdf': pdf('a'), 'L.pdf': pdf('needs a password') }) });
  await until(() => x.jobs.waiters.length, 2000, 'the pause'); assert.equal(x.jobs.status().paused, 'hidden');
  await x.api('PATCH', '/settings', { paused: true }); await x.api('POST', '/visible', { visible: true }); assert.equal(x.jobs.status().paused, 'manual');
  await x.api('PATCH', '/settings', { paused: false }); await x.idle();
  assert.deepEqual([(await x.find('A')).textState, (await x.find('L')).problem], ['done', 'password']);
});
test('a short Japanese page keeps its text after English recognition', async (t) => {
  const x = await site(t, { ask: async (op, a) => (op === 'ocr' ? { text: 'GARBLED ENGLISH LETTERS' } : reader(op, a)) });
  await x.add({ handle: new Dir('M', { 'Rice.pdf': '取扱説明書' }) });
  assert.equal((await x.api('GET', '/search?q=' + encodeURIComponent('取扱'))).length, 1);
});
test('a backup moves from the PC to the website, where its folders wait to be connected', async (t) => {
  const pc = await setup(t), bytes = makePdf([ERROR]);
  pc.put('Washer.pdf', bytes); await pc.add();
  const m = await pc.find('Washer'); await pc.api('PATCH', `/manuals/${m.id}`, { notes: 'from the PC' }); await pc.api('POST', '/manuals/bulk', { ids: [m.id], add: ['kitchen'] });
  const x = await site(t, { ask: async (op, a) => (op === 'thumb' ? { pages: 1, page: 1, data: null } : { rows: [{ page: a.from, text: ERROR }], text: '' }) });
  assert.deepEqual(await x.api('POST', '/backup', await pc.api('GET', '/backup')), { restored: 1, folders: 1 });
  assert.deepEqual((await x.lib()).folders.map((f) => [f.name, f.offline]), [['books', true]]);
  const dir = new Dir('books'); dir.at.set('Washer.pdf', Object.assign(new FileHandle('Washer.pdf', ''), { file: new File([bytes], 'Washer.pdf') }));
  await x.add({ handle: dir });
  const w = await x.find('Washer'), lib = await x.lib();
  assert.deepEqual([w.notes, w.tags.map((i) => lib.tags.find((k) => k.id === i).name), lib.folders.length, w.state], ['from the PC', ['kitchen'], 1, 'ok']);
  // And back: the PC leaves out folders that only a browser knows.
  assert.deepEqual(await pc.api('POST', '/backup', await x.api('GET', '/backup')), { restored: 1, folders: 0 });
});

test('the Default folder: added to on the PC, built into the website, and taken away again', async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-default-')), def = path.join(tmp, 'default'), out = path.join(tmp, 'out');
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const pc = await setup(t, { defaultDir: def }); pc.put('Washer.pdf', makePdf([ERROR])); await pc.add();
  const m = await pc.find('Washer'); await pc.api('PATCH', `/manuals/${m.id}`, { notes: 'private note' });
  const share = (ids, on) => pc.api('POST', '/manuals/default', { ids, on }); await share([m.id], true); await share([m.id], true);
  assert.deepEqual(fs.readdirSync(def), ['Washer.pdf'], 'copied once'); assert.ok(fs.existsSync(path.join(pc.books, 'Washer.pdf')), 'the original stays');
  const up = (name, body) => fetch(`${pc.url}/api/default?name=${name}`, { method: 'POST', headers: { 'Content-Type': 'application/pdf' }, body });
  assert.equal((await up('Garden.pdf', makePdf(['Mowing the lawn in spring and autumn']))).status, 200); assert.equal((await up('No.pdf', 'hello')).status, 400);
  await pc.idle();
  const lib = await pc.lib(), folder = lib.folders.find((f) => f.kind === 'default');
  assert.deepEqual([folder.name, folder.count, (await pc.find('Washer')).folder], ['Default', 2, 'books']);
  await assert.rejects(pc.api('DELETE', `/folders/${folder.id}`), { status: 409 });
  // A copy in the Inbox isn't dropped just because the PDF is also public.
  const entries = await buildDefaults(def, out), data = path.join(out, 'default-data');
  assert.deepEqual(entries.map((e) => [e.path, e.pages]), [['Garden.pdf', 1], ['Washer.pdf', 1]]);
  assert.ok(!fs.readFileSync(path.join(data, 'index.json'), 'utf8').includes('private')); assert.ok(fs.existsSync(path.join(out, 'default', 'Garden.pdf')));
  const defaults = (list) => ({ entries: list, text: async (h) => JSON.parse(fs.readFileSync(path.join(data, h + '.json'))), thumb: (h) => `/default-data/${h}.webp` });
  const none = () => { throw new Error('the page should not have to read these'); };
  const a = await site(t, { defaults: defaults(entries), ask: none }); await a.idle();
  const w = await a.find('Washer');
  assert.deepEqual([w.folder, w.pages, w.thumb.ready, w.textState, (await a.lib()).folders.map((f) => f.kind)], ['Default', 1, true, 'done', ['default']]);
  assert.deepEqual([(await a.api('GET', `/manuals/${w.id}/file`)).url, (await a.api('GET', `/manuals/${w.id}/thumb`)).url], ['/default/Washer.pdf', `/default-data/${entries[1].hash}.webp`]);
  assert.equal((await a.api('GET', '/search?q=e24'))[0].id, w.id);
  await a.api('PATCH', `/manuals/${w.id}`, { notes: 'visitor' });
  const less = await site(t, { db: a.db, defaults: defaults(entries.slice(0, 1)) }); assert.deepEqual((await less.lib()).manuals.map((k) => k.name), ['Garden']);
  const again = await site(t, { db: a.db, defaults: defaults(entries) }); assert.equal((await again.find('Washer')).notes, 'visitor');
});

test('website: tags on Default PDFs come from the website and visitors can’t change them', async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-default-')), def = path.join(tmp, 'default'), out = path.join(tmp, 'out'); t.after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  fs.mkdirSync(path.join(def, 'Car'), { recursive: true }); fs.writeFileSync(path.join(def, 'Car', 'Golf.pdf'), makePdf(['Golf'])); fs.writeFileSync(path.join(def, 'Plain.pdf'), makePdf(['Plain']));
  const tags = [{ name: 'Vehicle', color: 2, icon: 'Home' }]; fs.writeFileSync(path.join(def, 'tags.json'), tagFile(tags, { 'Car/Golf.pdf': ['Vehicle'] }, { 'Car/Golf.pdf': { brand: 'VW' } }));
  const entries = await buildDefaults(def, out); assert.deepEqual(JSON.parse(fs.readFileSync(path.join(out, 'default-data', 'tags.json'))), tags);
  const x = await site(t, { defaults: { entries, tags, text: async () => [], thumb: () => '' } }); await x.idle();
  const golf = await x.find('Golf'), fixed = { tags, manuals: { [golf.id]: ['Vehicle'] }, info: { [golf.id]: { brand: 'VW' } } };
  assert.deepEqual([(await x.lib()).fixed, (await x.lib()).tags, golf.tags], [fixed, [], []]);
  // A visitor's own tags work beside it, even one with the same name, and removing theirs leaves the website's.
  const mine = (await x.api('POST', '/tags', { name: 'vehicle' })).id; await x.api('POST', '/manuals/bulk', { ids: [golf.id], add: [mine] }); assert.deepEqual((await x.find('Golf')).tags, [mine]);
  await x.api('DELETE', '/tags/' + mine); assert.deepEqual([(await x.lib()).fixed, (await x.find('Golf')).tags], [fixed, []]);
  assert.ok(!JSON.stringify(await x.api('GET', '/backup')).includes('Vehicle'));
});
test('taking PDFs out of Default deletes the copy there and goes back to the original if there is one', async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-default-')), def = path.join(tmp, 'default'); t.after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const pc = await setup(t, { defaultDir: def }), set = (ids, on) => pc.api('POST', '/manuals/default', { ids, on }), files = () => fs.readdirSync(def).sort();
  for (const n of ['A', 'B']) pc.put(n + '.pdf', makePdf(['Manual ' + n])); await pc.add();
  fs.writeFileSync(path.join(def, 'Only.pdf'), makePdf(['Only here'])); await pc.rescan();
  const [a, b, only] = await Promise.all(['A', 'B', 'Only'].map(pc.find)), tag = (await pc.api('POST', '/tags', { name: 'car' })).id;
  await pc.api('POST', '/manuals/bulk', { ids: [a.id, only.id], add: [tag] });
  assert.deepEqual((await set([a.id, b.id], true)).done, [a.id, b.id]); assert.deepEqual(files(), ['A.pdf', 'B.pdf', 'Only.pdf']);
  fs.rmSync(path.join(pc.books, 'B.pdf')); // Its original is gone.
  assert.deepEqual(await set([a.id, b.id, only.id], false), { done: [a.id, b.id, only.id], kept: [a.id], failed: [] });
  assert.deepEqual(files(), []); assert.ok(!fs.existsSync(path.join(pc.dir, 'data', 'Inbox')));
  const now = await pc.find('A'); assert.deepEqual([now.path, now.copies, now.folder, now.state, now.tags], [path.join(pc.books, 'A.pdf'), [], 'books', 'ok', [tag]]); assert.ok(fs.existsSync(now.path));
  assert.equal((await pc.find('B')).state, 'missing'); assert.equal(await pc.find('Only'), undefined);
  fs.writeFileSync(path.join(def, 'Only.pdf'), makePdf(['Only here'])); await pc.rescan(); assert.deepEqual((await pc.find('Only')).tags, [tag], 'its tags come back with it');
  for (const bad of [{ ids: [], on: true }, { ids: [a.id] }, { ids: ['1'], on: false }]) await assert.rejects(pc.api('POST', '/manuals/default', bad), { status: 400 });
});

test('website: a folder that was moved can be chosen again under its new name', async (t) => {
  const b = await site(t), dir = new Dir('Old', { 'A.pdf': pdf('A') }), other = new Dir('Other', { 'B.pdf': pdf('B') }), id = await b.add({ handle: dir }); await b.add({ handle: other });
  const m = await b.find('A'); await b.api('PATCH', '/manuals/' + m.id, { notes: 'mine' }); dir.denied = true;
  assert.equal((await b.api('POST', `/folders/${id}/connect`, {})).offline, true);
  await assert.rejects(b.api('POST', `/folders/${id}/connect`, { handle: other }), { status: 409 });
  await b.api('POST', `/folders/${id}/connect`, { handle: new Dir('New', { 'A.pdf': pdf('A') }) }); await b.idle();
  const l = await b.lib(), now = await b.find('A'); assert.deepEqual([l.folders.find((f) => f.id === id).name, now.id, now.state, now.notes], ['New', m.id, 'ok', 'mine']);
});

test('website: folders chosen or dropped in Safari and Firefox', async (t) => {
  const file = (webkitRelativePath, name = webkitRelativePath.split('/').at(-1)) => Object.assign(new File([pdf(name)], name, { lastModified: 1000 }), { webkitRelativePath });
  assert.equal(fromInput([]), null);
  const got = fromInput([file('Docs/.DS_Store'), file('Docs/A.pdf'), file('Docs/Car/B.PDF')]); assert.deepEqual([got.name, got.files.map((f) => f.path)], ['Docs', ['A.pdf', 'Car/B.PDF']]);
  assert.deepEqual(fromInput([file('', 'A.pdf')]).files.map((f) => f.path), ['A.pdf']);
  assert.deepEqual([['Docs', 'Docs'], ['Mine', 'Docs (2)'], ['Docs', 'Old'], ['Car', 'Car']].map(([name, path]) => sameFolder({ name, path }, 'docs')), [true, true, true, false]);
  // A dropped folder comes in parts, and one file in it can't be read.
  const leaf = (name, bad) => ({ name, isDirectory: false, file: (yes, no) => (bad ? no(new Error('no')) : yes(new File([pdf(name)], name))) });
  const dir = (name, ...parts) => ({ name, isDirectory: true, createReader: () => { const left = [...parts]; return { readEntries: (yes) => yes(left.shift() ?? []) }; } });
  const dropped = await fromEntry(dir('Docs', [leaf('A.pdf'), leaf('x.txt')], [dir('Car', [leaf('B.pdf'), leaf('C.pdf', true)])])); assert.deepEqual([dropped.name, dropped.files.map((f) => f.path)], ['Docs', ['A.pdf', 'Car/B.pdf']]);
  const b = await site(t); await b.add(dropped); assert.deepEqual((await b.lib()).manuals.map((m) => [m.name, m.state]).sort(), [['A', 'ok'], ['B', 'ok']]);
  const broken = new File(['x'], 'Cloud.pdf'); broken.arrayBuffer = async () => { throw new Error('not downloaded'); };
  await b.add({ name: 'Cloud', files: [{ path: 'Cloud.pdf', file: broken }] }); await until(() => b.events.some(([e]) => e === 'unread'), 3000, 'the message'); assert.deepEqual(b.events.find(([e]) => e === 'unread')[1], { folder: 'Cloud', n: 1 });
});

test('website: a folder Safari can’t ask for again is replaced by choosing it, and keeps its details', async (t) => {
  const b = await site(t), dir = new Dir('Docs', { 'A.pdf': pdf('A') }), id = await b.add({ handle: dir }), m = await b.find('A'); await b.api('PATCH', '/manuals/' + m.id, { notes: 'mine' });
  dir.denied = true; assert.equal((await b.find('A')).state, 'offline');
  await b.api('POST', `/folders/${id}/connect`, { name: 'Docs', files: [{ path: 'A.pdf', file: new File([pdf('A')], 'A.pdf', { lastModified: 1000 }) }] }); await b.idle();
  const now = await b.find('A'); assert.deepEqual([now.id, now.state, now.notes, b.handles.size, (await b.lib()).folders.filter((f) => f.kind === 'folder').length], [m.id, 'ok', 'mine', 0, 1]);
});

test('website: a folder can be kept as a copy, updated, turned off and removed', async (t) => {
  const list = (o) => Object.entries(o).map(([path, [text, lastModified = 1000]]) => ({ path, file: new File([pdf(text)], path.split('/').at(-1), { lastModified }) }));
  const a = await site(t), next = () => site(t, { db: a.db, disk: a.disk }), docs = (b) => b.lib().then((l) => l.folders.find((f) => f.name === 'Docs')), text = async (b, name) => (await b.api('GET', `/manuals/${(await b.find(name)).id}/file`)).file.text();
  const id = await a.add({ name: 'Docs', files: list({ 'A.pdf': ['one'], 'Car/B.pdf': ['two'] }), keep: true }); await a.copied();
  assert.deepEqual((await docs(a)).copy, { done: true, bytes: 16 }); assert.equal(a.disk.size, 2); const m = await a.find('A'); await a.api('PATCH', '/manuals/' + m.id, { notes: 'mine' });
  // The next visit opens it without asking, and a rescan changes nothing.
  a.disk.set('stray', new File(['x'], 'stray')); const b = await next(); assert.deepEqual([(await docs(b)).offline, (await b.find('A')).notes, await text(b, 'A'), b.disk.has('stray')], [false, 'mine', '%PDF-one', false]);
  const r = await b.api('POST', `/folders/${id}/rescan`); assert.deepEqual([r.found, r.added, r.updated, r.missing], [2, 0, 0, 0]);
  // Adding it once more brings the same folder up to date, and only copies what changed.
  const kept = [...b.disk.keys()]; assert.equal(await b.add({ name: 'Docs', files: list({ 'A.pdf': ['one'], 'C.pdf': ['three'] }) }), id); await b.copied();
  assert.equal(b.disk.size, 2); assert.equal([...b.disk.keys()].filter((k) => kept.includes(k)).length, 1);
  const c = await next(); assert.deepEqual([await text(c, 'C'), (await c.find('B')).state], ['%PDF-three', 'missing']);
  // Removing it can be undone. After that it is gone for good.
  const f = await docs(c); await c.api('DELETE', '/folders/' + id); const back = await c.add({ path: f.path, name: f.name, tags: [] }); assert.equal(await text(c, 'A'), '%PDF-one'); assert.equal((await docs(c)).copy.done, true);
  assert.deepEqual(await c.api('POST', `/folders/${back}/copy`, { on: true }), { choose: true }); await c.api('POST', `/folders/${back}/copy`, { on: false });
  assert.deepEqual([c.disk.size, (await docs(c)).copy, (await docs(c)).offline, (await c.find('A')).notes], [0, null, true, 'mine']);
});
test('website: copies: not wanted, no room, cut off, and files that can’t be read', async (t) => {
  const one = (path, file = new File([pdf(path)], path, { lastModified: 1000 })) => ({ path, file }), docs = (b) => b.lib().then((l) => l.folders.find((f) => f.name === 'Docs'));
  const no = await site(t); await no.add({ name: 'Docs', files: [one('A.pdf')], keep: false }); assert.deepEqual([no.disk.size, (await docs(no)).copy], [0, null]);
  await no.api('POST', `/folders/${(await docs(no)).id}/copy`, { on: true }); await no.copied(); assert.equal(no.disk.size, 1, 'can be turned on later');
  const full = await site(t, { room: 3 }); await full.add({ name: 'Docs', files: [one('A.pdf')], keep: true }); await full.copied();
  assert.deepEqual([full.events.find(([e]) => e === 'copied')[1], full.disk.size, (await docs(full)).copy, (await docs(full)).offline], [{ name: 'Docs', full: true, had: false }, 0, null, false]);
  const bad = new File(['x'], 'Cloud.pdf'); bad.arrayBuffer = async () => { throw new Error('not downloaded'); };
  const some = await site(t); await some.add({ name: 'Docs', files: [one('A.pdf'), one('Cloud.pdf', bad)], keep: true }); await some.copied(); assert.deepEqual(some.events.find(([e]) => e === 'copied')[1], { name: 'Docs', n: 1, failed: 1 });
  some.db.exec('UPDATE copies SET done = 0'); const cut = await site(t, { db: some.db, disk: some.disk }); assert.equal((await docs(cut)).offline, true, 'a copy that was cut off is chosen again'); assert.equal(cut.disk.size, 1, 'and carries on from there');
});
test('website: without a connection, reading a scan is put off instead of given up', async (t) => {
  let up = false;
  const x = await site(t, { online: async () => up, ask: async (op, a) => { if (op !== 'ocr') return op === 'text' ? { rows: [{ page: 1, text: '' }] } : reader(op, a); if (!up) throw new Error('Failed to fetch'); return { text: 'WARRANTY CARD' }; } });
  await x.add({ handle: new Dir('Papers', { 'Scan.pdf': pdf('scan') }) });
  const waits = () => x.db.prepare('SELECT count(*) n FROM page_text WHERE needs_ocr = 1').get().n;
  assert.equal(waits(), 1);
  up = true; x.jobs.kick(); await x.idle(); assert.equal(waits(), 0);
});

test('shows where a PDF or folder is, or says why it can’t', async (t) => {
  const x = await site(t), dir = new Dir('Manuals', { 'Top.pdf': pdf('top'), Car: { 'Golf.pdf': pdf('golf'), 'Odd.pdf': { 'In.pdf': pdf('in') } } });
  const id = await x.add({ handle: dir }), at = async (name) => x.api('GET', `/manuals/${(await x.find(name)).id}/place`), folder = (p) => x.api('GET', '/place?path=' + encodeURIComponent(p));
  assert.equal((await at('Golf')).handle, dir.at.get('Car').at.get('Golf.pdf')); assert.equal((await at('Top')).handle, dir.at.get('Top.pdf'));
  assert.equal((await folder('Manuals')).handle, dir); assert.equal((await folder('Manuals/Car')).handle, dir.at.get('Car')); assert.equal((await folder('Manuals/Car/Odd.pdf')).handle, dir.at.get('Car').at.get('Odd.pdf'));
  assert.deepEqual(await folder('Manuals/Gone'), { why: 'gone' }); assert.deepEqual(await folder('Elsewhere'), { why: 'gone' });
  await x.api('POST', '/inbox', { file: new File([pdf('loose')], 'Loose.pdf') }); await x.idle(); assert.deepEqual(await at('Loose'), { why: 'inbox' });
  await x.add({ name: 'Safari', files: [{ path: 'S.pdf', file: new File([pdf('s')], 'S.pdf') }] }); assert.deepEqual(await at('S'), { why: 'browser' });
  assert.equal((await x.lib()).folders.some((f) => f.id === id), true);
});
