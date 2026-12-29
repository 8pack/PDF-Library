// Suggested product info, highlights, saved searches and warranties.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanSearches } from '../shared/searches.js';
import { isModel, suggest } from '../shared/suggest.js';
import { byWarranty } from '../src/lib/filter.js';
import { joinRects } from '../src/lib/marks.js';
import { beyond, spread } from '../src/lib/page.js';
import { makePdf } from './pdfs.js';
import { setup } from './util.js';

const one = (o) => ({ id: 1, name: '', brand: '', model: '', device: '', dir: 'a/', folders: ['Books'], text: '', ...o });
const guess = (o, ...others) => { const s = suggest([one(o), ...others]).find((x) => x.id === 1); return s && [s.brand, s.model, s.device]; };
test('suggests a brand, model and device from the name, the folder and the first pages', () => {
  assert.deepEqual(guess({ name: 'Whirlpool - WRF560SEHZ00-owners-manual-w11363632-reva' }), ['Whirlpool', 'WRF560SEHZ00', 'Whirlpool WRF560SEHZ00']);
  assert.deepEqual(guess({ name: 'Graco Turn2Me 3-in-1 Car Seat - Instruction Manual' }), ['Graco', 'Turn2Me', 'Graco Turn2Me 3-in-1 Car Seat']);
  assert.deepEqual(guess({ name: 'toyota-corolla-2004-workshop-manual' }), ['Toyota', undefined, 'Toyota Corolla 2004']);
  assert.deepEqual(guess({ name: 'User guide', text: 'BOSCH Series 4\nModel: WAT28400GB\nwww.bosch.com' }), ['Bosch', 'WAT28400GB', undefined]);
  assert.equal(guess({ name: 'CIB01001', folders: ['Cars', 'Toyota'], text: 'repair manual' })[1], undefined, 'a code in a set of files is not a model number');
});
test('suggests nothing for ordinary papers, and never what is filled in', () => {
  assert.equal(guess({ name: 'Samsung invoice 2024', text: 'Samsung Samsung Samsung' }), undefined);
  assert.equal(guess({ name: 'Essay', text: 'I drove a Toyota to the shop.' }), undefined);
  assert.equal(guess({ name: 'Notes on a brother and an apple' }), undefined);
  assert.deepEqual(guess({ name: 'Bosch WAT28400GB manual', brand: 'BOSCH', device: 'Washer' }), [undefined, 'WAT28400GB', undefined]);
  for (const w of ['v2.6', 'MP3', '2004', '3-in-1', '12V', 'w11363632', '2024-01', 'pg12']) assert.equal(isModel(w), false, w);
});
test('what the rest of a folder agrees on is suggested, in its spelling', () => {
  const near = (id, brand, dir = 'a/') => one({ id, brand, device: 'Terios', dir });
  assert.deepEqual(guess({ name: 'Section 4' }, near(2, 'Daihatsu'), near(3, 'Daihatsu')), ['Daihatsu', undefined, 'Terios']);
  assert.equal(guess({ name: 'Section 4' }, near(2, 'Daihatsu'), near(3, 'Daihatsu', 'b/')), undefined);
});

const pdf = (s) => makePdf([`${s} page one with enough words to read`, `${s} page two`]);
test('suggestions are saved only once accepted, and can be put away', async (t) => {
  const x = await setup(t);
  x.put('Bosch WAT28400 user manual.pdf', pdf('Washer')); x.put('Miele W1 guide.pdf', pdf('Dryer')); await x.add();
  const a = await x.find('Bosch WAT28400 user manual'), b = await x.find('Miele W1 guide'), list = () => x.api('GET', '/suggestions');
  assert.deepEqual((await list()).map((s) => s.brand).sort(), ['Bosch', 'Miele']); assert.equal(a.brand, '');
  await x.api('POST', '/suggestions', { items: [{ id: a.id, brand: 'Bosch', model: 'WAT28400' }], off: [b.id] });
  const now = await x.find(a.name); assert.deepEqual([now.brand, now.model, now.device], ['Bosch', 'WAT28400', '']);
  assert.ok(!(await list()).some((s) => s.id === b.id)); await x.api('POST', '/suggestions', { on: [b.id] }); assert.ok((await list()).some((s) => s.id === b.id));
});
test('the brand can be set on several PDFs at once', async (t) => {
  const x = await setup(t); x.put('A.pdf', pdf('A')); x.put('B.pdf', pdf('B')); await x.add();
  const ids = (await x.lib()).manuals.map((m) => m.id);
  await x.api('POST', '/manuals/bulk', { ids, brand: ' Acme ' });
  assert.deepEqual((await x.lib()).manuals.map((m) => m.brand), ['Acme', 'Acme']);
});
test('highlights are kept, changed, removed and backed up', async (t) => {
  const x = await setup(t); x.put('A.pdf', pdf('A')); await x.add();
  const { id } = await x.find('A'), at = `/manuals/${id}/highlights`, rects = [[60, 700, 200.123, 718]];
  await assert.rejects(x.api('POST', at, { page: 1, color: 'green', text: 'x', rects: [] }), { status: 400 });
  await x.api('POST', at, { page: 2, color: 'nonsense', text: 'Page\n two', rects });
  let [h] = (await x.find('A')).highlights; assert.deepEqual({ ...h, id: 0 }, { id: 0, page: 2, color: 'yellow', text: 'Page two', note: '', rects: [[60, 700, 200.12, 718]] });
  await x.api('PATCH', `${at}/${h.id}`, { color: 'pink', note: 'Mind this' });
  const backup = await x.api('GET', '/backup');
  await x.api('DELETE', `${at}/${h.id}`); assert.equal((await x.find('A')).highlights.length, 0);
  await x.api('POST', '/backup', backup); await x.api('POST', '/backup', backup);
  const all = (await x.find('A')).highlights; assert.deepEqual([all.length, all[0].color, all[0].note, all[0].text], [1, 'pink', 'Mind this', 'Page two']);
});
test('saved searches follow a renamed tag, and hold only what they should', async (t) => {
  const x = await setup(t); x.put('A.pdf', pdf('A')); await x.add();
  const m = await x.find('A'); await x.api('POST', '/manuals/bulk', { ids: [m.id], add: ['Car'] });
  await x.api('PATCH', '/settings', { searches: [{ id: 'a', name: ' Oil ', q: 'oil', how: { case: 1 }, place: { folder: x.books }, tags: ['Car', 5], junk: 1 }, { id: 'a', name: 'twice' }, { name: 'no id' }] });
  const got = async () => (await x.lib()).settings.searches;
  assert.deepEqual(await got(), [{ id: 'a', name: 'Oil', q: 'oil', how: { case: true, word: false, regex: false }, place: { folder: x.books }, tags: ['Car'] }]);
  await x.api('PATCH', '/tags/' + (await x.lib()).tags.find((g) => g.name === 'Car').id, { name: 'Auto' }); assert.deepEqual((await got())[0].tags, ['Auto']);
  assert.deepEqual(cleanSearches('no'), []); assert.equal(cleanSearches([{ id: 1 }, { id: 'b', name: 'B', place: 'elsewhere' }])[0].place, 'all');
});
test('warranties are grouped by what is left of them', () => {
  const day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10), m = (name, n) => ({ name, warranty: day(n) });
  assert.deepEqual(byWarranty([m('old', -400), m('gone', -3), m('soon', 20), m('year', 200), m('far', 900)]).map((g) => [g.title, g.items.map((i) => i.name).join()]),
    [['Ends within 60 days', 'soon'], ['Ends within a year', 'year'], ['Ends later', 'far'], ['Expired', 'gone,old']]);
});
test('two pages lie beside each other as in a book', () => {
  assert.deepEqual([spread(1, 9), spread(2, 9), spread(3, 9), spread(8, 8)], [[1], [2, 3], [2, 3], [8]]);
  assert.deepEqual([beyond(true, 1, 9, 1), beyond(true, 3, 9, 1), beyond(true, 5, 9, -1), beyond(true, 2, 9, -1), beyond(true, 9, 9, 1), beyond(false, 3, 9, 1)], [2, 4, 2, 1, 9, 4]);
});
test('the pieces of a line become one highlight, on upright and turned pages', () => {
  assert.deepEqual(joinRects([[0, 0, 10, 10], [12, 1, 30, 10], [0, 20, 10, 30], [90, 20, 99, 30]]), [[0, 0, 30, 10], [0, 20, 10, 30], [90, 20, 99, 30]]);
  assert.deepEqual(joinRects([[0, 0, 10, 40], [1, 42, 10, 60], [20, 0, 30, 40]], true), [[0, 0, 10, 60], [20, 0, 30, 40]]);
});
