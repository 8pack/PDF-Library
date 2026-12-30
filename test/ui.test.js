// The parts of the page that can be checked without a browser: page sizes, arrow steps, tag colours and choosing a folder.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PLAIN } from '../shared/find.js';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { chapterAt, edges, fitScale, growth, linkBox, nextStop, swipe } from '../src/lib/page.js';
import { makePdf } from './pdfs.js';
import { about, fitting, matcher, shows } from '../src/lib/filter.js';
import { ICON_SET } from '../src/lib/icon-set.js';
import { findIcons } from '../src/lib/icons.js';
import { groupByFolder, nest, visible } from '../src/lib/folders.js';
import { beside } from '../src/lib/listing.js';
import { sameTag, saveTag } from '../src/lib/tags.js';
import { angleOf, rotated } from '../shared/turn.js';
import { setup, until } from './util.js';

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} is not ${b}`);
test('fit width and fit height fill the area', () => {
  const box = { width: 1032, height: 832, bar: 17 }, tall = { width: 500, height: 800 }, wide = { width: 1600, height: 400 };
  near(fitScale('fit', tall, box), 2); near(fitScale('height', tall, box), 1); near(fitScale(1.25, tall, box), 1.25);
  near(fitScale('height', wide, box) * 400, 783); // Leaves room for the sideways scrollbar.
  near(fitScale('height', { width: 5, height: 5 }, box), 3); near(fitScale('height', tall, { ...box, height: 0 }), 0.1);
});
test('a sideways sweep turns the page only from the side it was at', () => {
  const at = (o) => swipe({ x: 200, dx: 0, dy: 0, ms: 200, width: 390, left: true, right: true, ...o });
  assert.deepEqual([at({ dx: -90 }), at({ dx: 90 }), at({ dx: -90, right: false }), at({ dx: 90, left: false })], [1, -1, 0, 0]);
  assert.deepEqual([at({ dx: -30 }), at({ dx: -90, dy: 80 }), at({ dx: -90, ms: 1500 }), at({ dx: 90, x: 5 })].map(Math.abs), [0, 0, 0, 0], 'a tap, a scroll, a slow drag and the phone’s own back gesture');
});

test('the PDF beside another follows the list and skips those that can’t be opened', () => {
  const go = (id, d) => beside([4, 9, 2, 7], id, d, (i) => i !== 9);
  assert.deepEqual([go(4, 1), go(2, -1), go(2, 1), go(7, 1), go(4, -1), go(5, 1)], [2, 4, 7, null, null, null]);
});

test('the contents show the chapter a page is in', () => {
  const o = [[1, 0], [3, 0], [3, 1], [6, 1], [6, 2], [9, 0], [2, 0]].map(([page, depth]) => ({ page, depth }));
  const go = (page, chosen) => { const c = chapterAt(o, page, chosen); return [c.at, ...c.above]; };
  assert.deepEqual([go(1), go(2), go(5), go(8), go(20)], [[0], [6], [2, 1], [4, 3, 1], [5]]);
  assert.deepEqual([go(3, 1), go(4, 1), chapterAt([], 1).at, chapterAt([{ page: 4, depth: 0 }], 2).at], [[1], [2, 1], -1, -1]);
});

test('links sit in the right place on the page, also when it is turned', async (t) => {
  const task = getDocument({ data: new Uint8Array(makePdf(['x'])), verbosity: 0 }); t.after(() => task.destroy());
  const p = await (await task.promise).getPage(1), [, , W, H] = p.view;
  assert.deepEqual(linkBox(p.getViewport({ scale: 2, rotation: 0 }), [10, 20, 40, 30]), { x: 20, y: (H - 30) * 2, w: 60, h: 20 });
  assert.deepEqual(linkBox(p.getViewport({ scale: 1, rotation: 180 }), [10, 20, 40, 30]), { x: W - 40, y: 20, w: 30, h: 10 });
});
test('turning a page adds to turning the whole PDF', () => {
  let t = rotated({}, { page: 0, by: 90 }); t = rotated(t, { page: 3, by: -90 });
  assert.deepEqual([t, angleOf(t, 1), angleOf(t, 3)], [{ 0: 90, 3: 270 }, 90, 0]);
  t = rotated(t, { page: 3, by: 180 }); assert.deepEqual([t, angleOf(t, 3)], [{ 0: 90, 3: 90 }, 180]);
  assert.deepEqual(rotated(t, { page: 3, by: 270 }), { 0: 90 }, 'nothing is kept for a page that is back');
  for (const bad of [{ page: 1, by: 45 }, { page: -1, by: 90 }, { page: 1.5, by: 90 }, { by: 90 }, {}]) assert.deepEqual(rotated(t, bad), t);
  assert.deepEqual([rotated(t, { reset: true }), angleOf(undefined, 1)], [{}, 0]);
});
test('grouping by folder indents subfolders and links to the ones added themselves', () => {
  const show = (l, f, p) => groupByFolder(l, f, p).map((g) => '  '.repeat(g.depth) + (g.to === undefined ? g.title + ':' + g.items.map((m) => m.id) : '> ' + g.title));
  const F = (id, name, path, more) => ({ id, name, path, kind: 'folder', ...more }), M = (id, path, copies = []) => ({ id, path, copies });
  const pc = [F(1, 'Manuals', 'D:\\Manuals'), F(2, 'Golf', 'D:\\manuals\\Car\\Golf'), F(3, 'Default', 'C:\\App\\default', { kind: 'default' }), F(4, 'Man', 'D:\\Man')];
  const list = [M(1, 'D:\\Manuals\\a.pdf'), M(2, 'D:\\Manuals\\Car\\Golf\\b.pdf'), M(3, 'D:\\Manuals\\Audio\\Old\\c.pdf', ['C:\\App\\default\\c.pdf']), M(4, 'D:\\Man\\d.pdf'), M(5, 'D:\\Manuals\\Car\\e.pdf'), M(6, 'C:\\App\\default\\f.pdf')];
  assert.deepEqual(show(list, pc), ['Default:6', 'Golf:2', 'Man:4', 'Manuals:1', '  Audio > Old:3', '  Car:5', '    > Golf']);
  assert.deepEqual(show(list, pc, 3).slice(0, 1), ['Default:3,6'], 'a PDF with copies goes under the folder being looked at');
  assert.deepEqual(show([list[0]], pc), ['Manuals:1'], 'no button to a folder that isn’t listed');
  assert.deepEqual(show([list[1]], pc), ['Golf:2', 'Manuals:', '  Car:', '    > Golf']);
  assert.deepEqual(show([M(1, 'D:\\x.pdf')], [F(1, 'Drive', 'D:\\')]), ['Drive:1']);
  const deep = (...p) => show(p.map((x, i) => M(i + 1, 'D:\\T\\' + x)), [F(1, 'T', 'D:\\T')]);
  assert.deepEqual(deep('a\\b\\c\\one\\x.pdf', 'a\\b\\c\\two\\y.pdf'), ['T:', '  a > b > c:', '    one:1', '    two:2'], 'a chain ends where it splits');
  assert.deepEqual(deep('a\\b\\x.pdf', 'a\\b\\c\\d\\y.pdf'), ['T:', '  a > b:1', '    c > d:2'], 'or where there are PDFs');
  // The website: no real paths, and the outer folder's list holds the inner one's files too.
  const site = [F(1, 'Books', 'Books'), F(2, 'VW', 'VW', { within: { id: 1, path: 'Car/VW' } })];
  assert.deepEqual(show([M(1, 'Books/Car/VW/Old/a.pdf', ['VW/Old/a.pdf']), M(2, 'Books/Car/b.pdf')], site), ['Books:', '  Car:2', '    > VW', 'VW:', '  Old:1']);
});
test('grouping by folder still works for a list without paths', () => {
  assert.deepEqual(groupByFolder([{ id: 1, folderId: 2 }], [{ id: 1, name: 'A', kind: 'folder' }, { id: 2, name: 'B', kind: 'folder' }]).map((g) => [g.title, g.items.length]), [['B', 1]]);
});
test('folding a folder away hides its subfolders too, and each remembers its own state', () => {
  const F = (id, name, path) => ({ id, name, path, kind: 'folder' }), M = (id, path) => ({ id, path });
  const flat = groupByFolder([M(1, 'D:\\B\\a.pdf'), M(2, 'D:\\B\\Car\\b.pdf'), M(3, 'D:\\B\\Car\\Old\\c.pdf'), M(4, 'D:\\B\\Garden\\d.pdf'), M(5, 'D:\\Z\\e.pdf')], [F(1, 'B', 'D:\\B'), F(2, 'Z', 'D:\\Z')]), tree = nest(flat);
  const key = (t) => flat.find((g) => g.title === t).key, ids = (...shut) => visible(tree, new Set(shut.map(key))).map((m) => m.id).join('');
  assert.deepEqual(tree.map((g) => [g.id, g.title, g.subs.map((x) => [x.title, x.subs.length])]), [[1, 'B', [['Car', 1], ['Garden', 0]]], [2, 'Z', []]]);
  assert.deepEqual([ids(), ids('Old'), ids('Car'), ids('B'), ids('B', 'Old', 'Z')], ['12345', '1245', '145', '5', '']);
  assert.notEqual(groupByFolder([M(1, 'E:\\B\\a.pdf')], [F(1, 'B', 'E:\\B')])[0].key, key('B'), 'another folder that gets the same id starts open');
});
test('arrows move most of a screen, stop at the edge, then change page', () => {
  const b = { clientHeight: 1000, scrollHeight: 2000, scrollTop: 0 };
  assert.equal(nextStop(b, 0, 1), 850); assert.equal(nextStop(b, 850, 1), 1000); assert.equal(nextStop(b, 1000, 1), null);
  assert.equal(nextStop(b, 1000, -1), 150); assert.equal(nextStop(b, 150, -1), 0); assert.equal(nextStop(b, 0, -1), null);
  assert.equal(nextStop({ ...b, scrollHeight: 1000 }, 0, 1), null);
  assert.deepEqual([edges(b), edges({ ...b, scrollTop: 999 })], [{ top: true, end: false }, { top: false, end: true }]);
});
test('a new tag gets the chosen colour and an existing one keeps its own', async (t) => {
  const x = await setup(t), tags = async () => (await x.lib()).tags, color = async (id) => (await tags()).find((k) => k.id === id).color;
  const { id } = await saveTag(x.api, await tags(), { name: 'Garden', color: 1 });
  assert.equal(await color(id), 1);
  assert.equal((await saveTag(x.api, await tags(), { name: ' garden ', color: 4 })).id, id); assert.equal(await color(id), 1, 'not changed without asking');
  await saveTag(x.api, await tags(), { name: 'garden', color: 4, recolour: true }); assert.equal(await color(id), 4);
  assert.equal(await color((await saveTag(x.api, await tags(), { name: 'Plain' })).id), 7);
  assert.equal(sameTag(await tags(), 'GARDEN ').id, id); assert.equal(sameTag(await tags(), 'gard'), undefined);
});
test('choosing a folder: one window at a time, cancel, and only from this page', async (t) => {
  const open = [], x = await setup(t, { picker: (signal) => new Promise((resolve, reject) => { open.push({ resolve, reject, signal }); signal.addEventListener('abort', () => resolve(null)); }) });
  const pick = () => x.api('POST', '/pick-folder', {}), shown = (n) => until(() => open.length === n, 5000, 'the folder window');
  const first = pick(); await shown(1);
  await assert.rejects(pick(), { status: 409 }); assert.equal(open.length, 1);
  assert.ok((await x.lib()).folders, 'the helper still answers');
  open[0].resolve('D:\\Manuals\\Küche 台所'); assert.deepEqual(await first, { path: 'D:\\Manuals\\Küche 台所' });
  const second = pick(); await shown(2); open[1].resolve(null); assert.deepEqual(await second, { path: null });
  const third = pick(); await shown(3); open[2].reject(new Error('no window')); await assert.rejects(third, { status: 500 });
  const stop = new AbortController(), J = { 'Content-Type': 'application/json' }, url = x.url + '/api/pick-folder';
  const left = fetch(url, { method: 'POST', headers: J, body: '{}', signal: stop.signal }).catch(() => {}); await shown(4); stop.abort(); await left;
  await until(() => open[3].signal.aborted, 5000, 'the window to close with the page');
  assert.equal((await fetch(url, { method: 'POST', headers: { ...J, Origin: 'https://evil.example' }, body: '{}' })).status, 403);
  assert.equal((await fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: '{}' })).status, 415);
  assert.equal((await fetch(url)).status, 404); assert.equal(open.length, 4);
  assert.deepEqual((await x.lib()).folders, [], 'choosing adds nothing by itself');
});
test('icons are found by name or by other words', () => {
  const names = (q) => findIcons(q).map((i) => i.name);
  assert.equal(names('engine')[0], 'Engine'); assert.equal(names('Engines')[0], 'Engine'); assert.ok(names('motor').includes('Engine'));
  assert.deepEqual(names('tire'), ['Tyre']); assert.equal(names('car')[0], 'Car'); assert.ok(!names('car').includes('Clothes'));
  assert.ok(names('kitchen app').includes('Microwave')); assert.deepEqual(names('zzz'), []); assert.equal(names(' ').length, ICON_SET.length); assert.equal(names('')[0], 'None');
  assert.equal(new Set(ICON_SET.map((i) => i.name)).size, ICON_SET.length);
  for (const i of ICON_SET) assert.match(i.d, /^M[\d\sMLHVCSQAZmlhvcsqaz.-]+$/, i.name);
});
test('searching the list finds saved pages by a chosen name or a note', () => {
  const m = { name: 'Car', saved: [{ page: 4, label: 'Page 4', note: '' }, { page: 9, label: 'Torque specs', note: 'Sump plug 25 Nm' }] }, hit = (q, how = PLAIN) => matcher(q, how)(m, []);
  assert.deepEqual([hit('torque'), hit('sump car'), hit('page'), hit('SUMP', { ...PLAIN, case: true }), hit('nm$', { ...PLAIN, regex: true })], [true, true, false, false, true]);
});
test('tiles: tags that fit on one line, and the second line', () => {
  const tags = (...n) => n.map((name) => ({ name }));
  assert.equal(fitting(tags('Baby')), 1); assert.equal(fitting(tags('Engine', 'Terios', 'Vehicle')), 2); assert.equal(fitting(tags('A very long tag name that goes on and on', 'B')), 1); assert.equal(fitting([]), 0);
  const m = { brand: '', model: '', device: '', folder: 'Manuals', pages: 1 };
  assert.equal(about(m), 'Manuals · 1 page'); assert.equal(about({ ...m, brand: 'Bosch', model: 'X1', pages: 20 }), 'Bosch X1 · 20 pages'); assert.equal(about({ ...m, device: 'Washer', pages: null }), 'Washer');
});
test('Default stays out of All PDFs unless asked for, and can be hidden', () => {
  const only = { folderIds: [1], favourite: true, openedAt: 5 }, both = { folderIds: [1, 2], favourite: false, openedAt: 0 }, own = { folderIds: [2], favourite: false, openedAt: 0 };
  const see = (s) => ['all', 'fav', 'recent', 1, 2].map((k) => [only, both, own].map((m) => (shows(m, k, 1, s) ? 1 : 0)).join(''));
  assert.deepEqual(see({}), ['011', '100', '100', '110', '011'], 'left out to begin with');
  assert.deepEqual(see({ withDefault: true }), ['111', '100', '100', '110', '011']);
  assert.deepEqual(see({ withDefault: true, hideDefault: true }), ['011', '000', '000', '010', '011']);
  assert.equal(shows(own, 'all', undefined, {}), true);
});

test('Ctrl and the wheel: a notch is one press of the zoom button, a touchpad goes in small steps', () => {
  near(growth({ deltaY: -100, wheelDeltaY: 120 }), 1.2); near(growth({ deltaY: 100, wheelDeltaY: -120 }), 1 / 1.2);
  near(growth({ deltaY: -3, deltaMode: 1 }), 1.2); near(growth({ deltaY: 3, deltaMode: 1 }), 1 / 1.2); // Firefox
  near(growth({ deltaY: -2, wheelDeltaY: 6 }), Math.exp(0.02)); near(growth({ deltaY: 0, wheelDeltaY: 0 }), 1);
  assert.ok(growth({ deltaY: -9000, wheelDeltaY: 12000 }) < 1.8);
});
