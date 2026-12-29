import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { makePdf } from './pdfs.js';
import { setup } from './util.js';

const pdf = (s) => makePdf([`${s} page one with enough words to read`, `${s} page two with enough words to read`]);

test('adds a folder with subfolders and makes thumbnails', async (t) => {
  const x = await setup(t);
  x.put('Dishwasher.pdf', pdf('Dishwasher')); x.put('Kitchen/Oven.PDF', pdf('Oven')); x.put('notes.txt', 'no'); x.put('broken.pdf', 'not a pdf at all');
  await x.add('"' + x.books + '"'); // Explorer's "Copy as path" adds quotes.
  const { manuals, folders } = await x.lib();
  assert.deepEqual(manuals.map((m) => m.name).sort(), ['Dishwasher', 'Oven', 'broken']);
  assert.equal(folders[0].count, 3);
  const d = manuals.find((m) => m.name === 'Dishwasher');
  assert.equal(d.pages, 2); assert.equal(d.thumb.ready, true);
  const img = await fetch(`${x.url}/api/manuals/${d.id}/thumb`);
  assert.equal(img.headers.get('content-type'), 'image/webp'); assert.ok((await img.arrayBuffer()).byteLength > 300);
  assert.equal(manuals.find((m) => m.name === 'broken').problem, 'unreadable');
  await assert.rejects(x.add(), { status: 409 });
  await assert.rejects(x.add(path.join(x.dir, 'nope')), { status: 400 });
});

test('shows folders of the library in Explorer, and no others', async (t) => {
  const x = await setup(t), show = (p) => x.api('POST', '/reveal-folder', { path: p });
  x.put('Car/Golf/Manual.pdf', pdf('Golf')); await x.add(); x.shown.length = 0;
  await show(x.books); await show(x.books.replaceAll('\\', '/') + '/Car/Golf');
  assert.deepEqual(x.shown, [x.books, path.join(x.books, 'Car', 'Golf')]);
  for (const p of [x.dir, x.books + '/..', x.books + '2', '', 5]) await assert.rejects(show(p), { status: 400 });
  for (const p of ['/Nope', '/Car/Golf/Manual.pdf']) await assert.rejects(show(x.books + p), { status: 404 });
  assert.equal(x.shown.length, 2);
});
test('tags and notes follow a renamed or moved file', async (t) => {
  const x = await setup(t);
  const f = x.put('Old name.pdf', pdf('Washer'));
  await x.add();
  const m = await x.find('Old name');
  await x.api('POST', '/manuals/bulk', { ids: [m.id], add: ['warranty'] });
  await x.api('PATCH', '/manuals/' + m.id, { notes: 'Filter 1234', brand: 'Acme' });
  fs.mkdirSync(path.join(x.books, 'sub')); fs.renameSync(f, path.join(x.books, 'sub', 'New name.pdf'));
  await x.rescan();
  const { manuals } = await x.lib();
  assert.equal(manuals.length, 1);
  assert.deepEqual([manuals[0].id, manuals[0].name, manuals[0].notes, manuals[0].tags.length, manuals[0].state], [m.id, 'New name', 'Filter 1234', 1, 'ok']);
});

test('a newer edition in the same place keeps its tags, notes and saved pages', async (t) => {
  const x = await setup(t);
  const f = x.put('Router.pdf', pdf('Router first edition'));
  await x.add();
  const m = await x.find('Router');
  await x.api('POST', '/manuals/bulk', { ids: [m.id], add: ['network'] });
  await x.api('POST', `/manuals/${m.id}/saved`, { page: 2, label: 'Reset', note: 'Hold for 10 s' });
  fs.writeFileSync(f, makePdf(['Router second edition covers firmware updates', 'b', 'c'])); fs.utimesSync(f, new Date(), new Date(Date.now() + 5000));
  await x.rescan();
  const n = await x.find('Router');
  assert.deepEqual([n.id, n.pages, n.tags.length, n.saved[0].label, n.saved[0].note], [m.id, 3, 1, 'Reset', 'Hold for 10 s']);
  assert.equal((await x.api('GET', '/search?q=firmware')).length, 1);
  assert.equal((await x.api('GET', '/search?q=first')).length, 0, 'text of the old edition is gone');
});

test('moving the old edition and putting a new one in its place keeps both tagged', async (t) => {
  const x = await setup(t);
  const f = x.put('Car.pdf', pdf('Car 2019'));
  await x.add();
  const m = await x.find('Car');
  await x.api('POST', '/manuals/bulk', { ids: [m.id], add: ['vehicle'] });
  fs.renameSync(f, path.join(x.books, 'Zz old car.pdf')); fs.writeFileSync(f, pdf('Car 2024 edition'));
  await x.rescan();
  const { manuals } = await x.lib(), old = manuals.find((k) => k.name === 'Zz old car'), fresh = manuals.find((k) => k.name === 'Car');
  assert.equal(old.id, m.id); assert.notEqual(fresh.id, m.id);
  assert.equal(old.tags.length, 1); assert.equal(fresh.tags.length, 1);
});

test('swapping two files keeps each one’s own tags', async (t) => {
  const x = await setup(t);
  const a = x.put('a.pdf', pdf('Alpha')), b = x.put('b.pdf', pdf('Beta longer text'));
  await x.add();
  const [ma, mb] = [await x.find('a'), await x.find('b')];
  await x.api('POST', '/manuals/bulk', { ids: [ma.id], add: ['one'] }); await x.api('POST', '/manuals/bulk', { ids: [mb.id], add: ['two'] });
  const tmp = path.join(x.dir, 'tmp.pdf');
  fs.renameSync(a, tmp); fs.renameSync(b, a); fs.renameSync(tmp, b);
  await x.rescan();
  assert.equal((await x.find('b')).id, ma.id); assert.equal((await x.find('a')).id, mb.id);
  assert.equal((await x.find('b')).tags.length, 1); assert.equal((await x.find('a')).tags.length, 1);
});

test('unplugging a drive loses nothing, and a missing file is only marked', async (t) => {
  const x = await setup(t);
  const f = x.put('Drill.pdf', pdf('Drill')); x.put('Saw.pdf', pdf('Saw'));
  await x.add();
  const m = await x.find('Drill');
  await x.api('POST', '/manuals/bulk', { ids: [m.id], add: ['tools'], favourite: true });
  fs.renameSync(x.books, x.books + '-unplugged');
  await x.rescan();
  let d = await x.find('Drill');
  assert.deepEqual([d.state, d.tags.length, d.favourite], ['offline', 1, true]);
  await assert.rejects(x.api('DELETE', '/manuals/' + m.id), { status: 409 });
  fs.renameSync(x.books + '-unplugged', x.books);
  await x.rescan();
  assert.equal((await x.find('Drill')).state, 'ok');
  fs.rmSync(f);
  await x.rescan();
  d = await x.find('Drill');
  assert.deepEqual([d.state, d.tags.length], ['missing', 1]);
  await x.restart();
  assert.equal((await x.find('Drill')).tags.length, 1);
});

test('two copies are one manual, and a removed folder’s details come back with it', async (t) => {
  const x = await setup(t);
  x.put('One.pdf', pdf('Same')); x.put('copy/Two.pdf', pdf('Same'));
  const id = await x.add();
  const { manuals } = await x.lib();
  assert.equal(manuals.length, 1); assert.equal(manuals[0].copies.length, 1);
  await x.api('PATCH', '/manuals/' + manuals[0].id, { notes: 'keep me' });
  await x.api('DELETE', '/folders/' + id);
  assert.equal((await x.lib()).manuals.length, 0);
  await x.add();
  assert.equal((await x.lib()).manuals[0].notes, 'keep me');
});

test('a folder inside another folder keeps its own files', async (t) => {
  const x = await setup(t);
  x.put('Top.pdf', pdf('Top')); x.put('Car/Car.pdf', pdf('Car'));
  await x.add(); const car = await x.add(path.join(x.books, 'Car'));
  await x.rescan();
  const { manuals } = await x.lib();
  assert.equal(manuals.length, 2); assert.equal(manuals.find((m) => m.name === 'Car').folderId, car);
  assert.ok(manuals.every((m) => m.state === 'ok'));
});

test('a dropped PDF goes to the Inbox and leaves it when its folder is added', async (t) => {
  const x = await setup(t);
  const bytes = pdf('Mower'); x.put('Garden/Mower.pdf', bytes);
  const drop = (name, b) => fetch(`${x.url}/api/inbox?name=${encodeURIComponent(name)}`, { method: 'POST', headers: { 'Content-Type': 'application/pdf' }, body: b });
  const r = await (await drop('..\\..\\Mower.pdf', bytes)).json();
  await x.idle();
  const inbox = path.join(x.dir, 'data', 'Inbox', 'Mower.pdf');
  assert.ok(fs.existsSync(inbox)); assert.equal(r.existing, false);
  await x.api('PATCH', '/manuals/' + r.id, { notes: 'blade' });
  assert.equal((await (await drop('again.pdf', bytes)).json()).existing, true);
  assert.equal((await drop('fake.pdf', 'hello')).status, 400); assert.equal((await drop('a.exe', bytes)).status, 400);
  await x.add(path.join(x.books, 'Garden'));
  const { manuals } = await x.lib();
  assert.equal(fs.existsSync(inbox), false);
  assert.deepEqual([manuals.length, manuals[0].folder, manuals[0].notes], [1, 'Garden', 'blade']);
});

test('the device can be set on several PDFs at once', async (t) => {
  const x = await setup(t);
  for (const n of ['A', 'B', 'C']) x.put(n + '.pdf', pdf(n));
  await x.add(x.books); const [a, b, c] = [await x.find('A'), await x.find('B'), await x.find('C')];
  await x.api('PATCH', '/manuals/' + a.id, { notes: 'keep', device: 'Old', favourite: true }); await x.api('PATCH', '/manuals/' + c.id, { device: 'Other' });
  const r = await x.api('POST', '/manuals/bulk', { ids: [a.id, b.id], device: '  Kettle ' });
  assert.deepEqual(r.manuals.map((m) => [m.device, m.notes, m.favourite]), [['Kettle', 'keep', true], ['Kettle', '', false]]);
  assert.equal((await x.find('C')).device, 'Other');
  await x.api('POST', '/manuals/bulk', { ids: [a.id], add: ['tag'] }); assert.equal((await x.find('A')).device, 'Kettle', 'tagging leaves it alone');
  await x.api('POST', '/manuals/bulk', { ids: [a.id, b.id], device: '' }); assert.equal((await x.find('B')).device, '');
});
test('tag colours: the numbered ones, any other as #rrggbb, and nothing else', async (t) => {
  const x = await setup(t), { id } = await x.api('POST', '/tags', { name: 'Pump' }), set = async (color) => (await x.api('PATCH', '/tags/' + id, { color })).tags[0].color;
  assert.equal(await set(12), 12); assert.equal(await set('#A1B2C3'), '#a1b2c3');
  for (const bad of [13, -1, 1.5, 'red', '#fff', '#12345g', '#123456;x', null, ['#123456', 1]]) assert.equal(await set(bad), '#a1b2c3', String(bad));
  const backup = await x.api('GET', '/backup'), snap = await x.api('DELETE', '/tags/' + id);
  await x.api('POST', '/tags/restore', snap); assert.equal((await x.lib()).tags[0].color, '#a1b2c3');
  const y = await setup(t); await y.api('POST', '/backup', backup); assert.equal((await y.lib()).tags[0].color, '#a1b2c3');
});
test('tags: folder tags, rename, delete and undo', async (t) => {
  const x = await setup(t);
  x.put('A.pdf', pdf('A'));
  const f = await x.add(x.books, { tags: ['kitchen'] });
  const m = await x.find('A');
  const { tags } = await x.api('POST', '/manuals/bulk', { ids: [m.id], add: ['Warranty', 'warranty'] });
  assert.equal(tags.length, 2, 'the same name in other capitals is the same tag');
  const w = tags.find((k) => k.name === 'Warranty');
  await x.api('PATCH', '/tags/' + w.id, { color: 1, icon: 'Warranty' });
  await x.api('PATCH', '/folders/' + f, { add: [w.id] });
  await assert.rejects(x.api('PATCH', '/tags/' + w.id, { name: 'KITCHEN' }), { status: 409 });
  const snap = await x.api('DELETE', '/tags/' + w.id);
  assert.equal((await x.find('A')).tags.length, 0);
  const { id } = await x.api('POST', '/tags/restore', snap);
  const l = await x.lib();
  assert.deepEqual(l.manuals[0].tags, [id]); assert.ok(l.folders[0].tags.includes(id)); assert.equal(l.tags.find((k) => k.id === id).color, 1);
});

test('a backup restores everything into an empty library', async (t) => {
  const x = await setup(t);
  x.put('Kettle.pdf', pdf('Kettle'));
  await x.add(x.books, { tags: ['kitchen'] });
  const m = await x.find('Kettle');
  const { id: asset } = await (await fetch(x.url + '/api/assets', { method: 'POST', headers: { 'Content-Type': 'image/png' }, body: Buffer.from('89504e470d0a1a0a', 'hex') })).json();
  await x.api('POST', '/manuals/bulk', { ids: [m.id], add: ['descale'], favourite: true });
  await x.api('PATCH', '/manuals/' + m.id, { notes: 'Descaled in May', brand: 'Acme', model: 'K-1', device: 'Kettle', warranty: '2028-01-01', lastPage: 2, thumb: { kind: 'image', asset } });
  await x.api('POST', `/manuals/${m.id}/saved`, { page: 2, label: 'Descaling', note: 'Use citric acid' });
  await x.api('PATCH', '/manuals/' + m.id, { rotate: { page: 0, by: 90 } });
  assert.deepEqual((await x.api('PATCH', '/manuals/' + m.id, { rotate: { page: 2, by: 180 } })).turned, { 0: 90, 2: 180 });
  await x.api('PATCH', '/settings', { theme: 'forest', games: ['game.exe'], phonePin: '123456' });
  const backup = await x.api('GET', '/backup');
  assert.ok(!JSON.stringify(backup).includes('phonePin'));
  const y = await setup(t);
  assert.deepEqual(await y.api('POST', '/backup', backup), { restored: 1, folders: 1 });
  await y.idle();
  const l = await y.lib(), n = l.manuals[0], names = (ids) => ids.map((i) => l.tags.find((k) => k.id === i).name);
  assert.deepEqual([n.name, n.notes, n.brand, n.model, n.device, n.warranty, n.favourite, n.lastPage, n.saved[0].label, n.saved[0].note, n.thumb.kind, n.turned], ['Kettle', 'Descaled in May', 'Acme', 'K-1', 'Kettle', '2028-01-01', true, 2, 'Descaling', 'Use citric acid', 'image', { 0: 90, 2: 180 }]);
  assert.deepEqual([names(n.tags), names(l.folders[0].tags), l.settings.theme, l.settings.games], [['descale'], ['kitchen'], 'forest', ['game.exe']]);
  assert.equal((await fetch(`${y.url}/api/assets/${n.thumb.asset}`)).headers.get('content-type'), 'image/png');
  await assert.rejects(y.api('POST', '/backup', { app: 'other' }), { status: 400 });
});

test('a moved folder can be relocated, with the folders inside it, and keeps everything', async (t) => {
  const x = await setup(t), moved = path.join(x.dir, 'elsewhere'), empty = path.join(x.dir, 'empty'); fs.mkdirSync(empty);
  x.put('Drill.pdf', pdf('Drill')); x.put('Car/Golf.pdf', pdf('Golf'));
  const id = await x.add(x.books, { tags: ['tools'] }), inner = await x.add(path.join(x.books, 'Car')), golf = await x.find('Golf');
  await x.api('PATCH', '/manuals/' + golf.id, { notes: 'mine' });
  fs.renameSync(x.books, moved);
  assert.deepEqual((await x.lib()).folders.map((f) => [f.offline, f.gone]), [[true, true], [true, true]]);
  const go = (b, f = id) => x.api('POST', `/folders/${f}/relocate`, b);
  assert.equal((await go({ path: empty })).unsure, true); assert.equal((await x.lib()).folders.find((f) => f.id === id).path, x.books, 'nothing changed yet');
  await assert.rejects(go({ path: path.join(x.dir, 'nowhere') }), { status: 400 }); await assert.rejects(go({ path: x.dir }), { status: 400 });
  assert.equal((await go({ path: moved })).moved, 2); await x.idle();
  const l = await x.lib(), at = (i) => l.folders.find((f) => f.id === i);
  assert.deepEqual([at(id).path, at(id).name, at(id).tags.length, at(id).offline, at(inner).path], [moved, 'elsewhere', 1, false, path.join(moved, 'Car')]);
  assert.deepEqual(l.manuals.map((m) => [m.name, m.state, m.notes]).sort(), [['Drill', 'ok', ''], ['Golf', 'ok', 'mine']]); assert.equal((await x.find('Golf')).id, golf.id);
  await assert.rejects(go({ path: moved }), { status: 409 });
});

test('a missing PDF can be relocated, in the library, outside it and in Default', async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-default-')), def = path.join(tmp, 'default'); t.after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const x = await setup(t, { defaultDir: def }), out = path.join(x.dir, 'out'); fs.mkdirSync(out);
  const a = x.put('A.pdf', pdf('A')), b = x.put('B.pdf', pdf('B')); await x.add(); fs.writeFileSync(path.join(def, 'Only.pdf'), pdf('Only')); await x.rescan();
  const go = (m, p) => x.api('POST', `/manuals/${m.id}/relocate`, { path: p }), [A, B, Only] = await Promise.all(['A', 'B', 'Only'].map(x.find));
  assert.deepEqual([A.lost, Only.lost], [null, null]);
  await x.api('POST', '/manuals/default', { ids: [A.id], on: true });
  // The original of a Default PDF and one other are moved within the library, under new names.
  fs.mkdirSync(path.join(x.books, 'New')); fs.rmSync(a); fs.renameSync(b, path.join(x.books, 'New', 'B2.pdf')); fs.writeFileSync(path.join(out, 'A.pdf'), pdf('A')); await x.rescan();
  const lost = await x.find('A'); assert.deepEqual([lost.state, lost.lost, lost.folder], ['ok', a, 'Default']); assert.equal((await x.find('B2')).lost, null);
  await assert.rejects(go(A, path.join(x.books, 'New', 'B2.pdf')), { status: 409 }); await assert.rejects(go(A, path.join(out, 'none.pdf')), { status: 400 });
  assert.deepEqual(await go(A, path.join(out, 'A.pdf')), { outside: out }); assert.equal((await x.find('A')).lost, a, 'only asked');
  fs.renameSync(path.join(out, 'A.pdf'), path.join(x.books, 'New', 'A.pdf')); assert.equal((await go(A, path.join(x.books, 'New', 'A.pdf'))).folder, 'books'); await x.idle();
  const back = await x.find('A'); assert.deepEqual([back.lost, back.folder, back.id, back.copies.length], [null, 'books', A.id, 1]);
  // One that was only in Default goes back there, and its deletion shows without a rescan.
  await x.api('PATCH', '/manuals/' + Only.id, { notes: 'mine' }); fs.renameSync(path.join(def, 'Only.pdf'), path.join(out, 'Else.pdf'));
  const gone = await x.find('Only'); assert.deepEqual([gone.state, gone.lost], ['missing', path.join(def, 'Only.pdf')]);
  assert.equal((await go(Only, path.join(out, 'Else.pdf'))).copied, true); await x.idle();
  const only = await x.find('Only'); assert.deepEqual([only.state, only.notes, only.lost], ['ok', 'mine', null]); assert.ok(fs.existsSync(path.join(out, 'Else.pdf')) && fs.existsSync(path.join(def, 'Only.pdf')));
});

test('a saved page keeps its name when only the note changes, and the other way round', async (t) => {
  const x = await setup(t); x.put('A.pdf', pdf('A')); await x.add();
  const m = await x.find('A'), save = async (b) => { const [{ page, label, note }] = (await x.api('POST', `/manuals/${m.id}/saved`, b)).saved; return [page, label, note]; };
  assert.deepEqual(await save({ page: 2 }), [2, 'Page 2', '']);
  assert.deepEqual(await save({ page: 2, label: 'Torque' }), [2, 'Torque', '']);
  assert.deepEqual(await save({ page: 2, note: ' 25 Nm\nlong bolts ' }), [2, 'Torque', '25 Nm\nlong bolts']);
  assert.deepEqual(await save({ page: 2, label: '  ' }), [2, 'Page 2', '25 Nm\nlong bolts']);
  assert.deepEqual(await save({ page: 2, note: '' }), [2, 'Page 2', '']);
});

test('a library from before saved pages had notes gets room for them and loses nothing', async (t) => {
  const x = await setup(t); x.put('A.pdf', pdf('A')); await x.add();
  const m = await x.find('A'); await x.api('POST', `/manuals/${m.id}/saved`, { page: 2, label: 'Old one' });
  x.h.store.db.exec('ALTER TABLE saved_pages DROP COLUMN note');
  await x.restart();
  assert.deepEqual((await x.find('A')).saved.map((s) => [s.page, s.label, s.note]), [[2, 'Old one', '']]);
  assert.equal((await x.api('POST', `/manuals/${m.id}/saved`, { page: 2, note: 'New' })).saved[0].note, 'New');
});
