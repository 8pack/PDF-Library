import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { makePdf } from './pdfs.js';
import { setup, until } from './util.js';

const day = (n, h = 9) => new Date(2027, 0, n, h, 5), names = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir).sort() : []), name = (n, t = '0905') => `Personal PDF Library 2027-01-${String(n).padStart(2, '0')} ${t}.json`;
async function made(t, opts) {
  const x = await setup(t, opts); x.put('Kettle.pdf', makePdf(['Kettle words that are long enough to read'])); await x.add();
  const { id } = await x.find('Kettle');
  return { ...x, id, at: path.join(x.dir, 'data', 'backups'), note: (notes) => x.api('PATCH', '/manuals/' + id, { notes }) };
}

test('one backup a day, only when something changed, and the newest 14 stay', async (t) => {
  const x = await made(t), b = x.h.backups;
  await b.check(day(1)); assert.deepEqual(names(x.at), [name(1)]);
  await x.note('later that day'); await b.check(day(1, 15)); assert.deepEqual(names(x.at), [name(1)], 'one a day');
  await b.check(day(2)); assert.deepEqual(names(x.at), [name(1), name(2)]);
  await b.check(day(3)); assert.equal(names(x.at).length, 2, 'nothing changed');
  const other = path.join(x.at, 'before-import-2020.json'); fs.writeFileSync(other, 'keep me');
  for (let n = 4; n <= 20; n++) { await x.note('day ' + n); await b.check(day(n)); }
  const got = names(x.at).filter((n) => n.startsWith('Personal')); assert.deepEqual([got.length, got[0], got.at(-1)], [14, name(7), name(20)]);
  assert.equal(fs.readFileSync(other, 'utf8'), 'keep me', 'other files are left alone');
  const back = JSON.parse(fs.readFileSync(path.join(x.at, name(9)), 'utf8')), y = await setup(t);
  await y.api('POST', '/backup', back); assert.equal(y.h.store.get('SELECT notes FROM manuals').notes, 'day 9', 'and an old one can be imported');
});

test('backups can be switched off, and made by hand', async (t) => {
  const x = await made(t), b = x.h.backups;
  await x.api('PATCH', '/backups', { on: false }); await b.check(day(1)); assert.deepEqual(names(x.at), []);
  assert.equal((await x.api('POST', '/backups/now', {})).wrote, true); assert.equal(names(x.at).length, 1);
  assert.equal((await x.api('POST', '/backups/now', {})).wrote, false);
  assert.ok((await x.api('GET', '/backups')).last > Date.now() - 60e3);
  await x.api('POST', '/backups/show', {}); assert.equal(x.shown.at(-1), x.at);
});

test('the second folder: gets a copy, may be unplugged, and is never inside the app’s data or Default', async (t) => {
  const x = await made(t, { defaultDir: null }), b = x.h.backups, two = path.join(x.dir, 'other drive'); fs.mkdirSync(two);
  assert.equal((await x.api('PATCH', '/backups', { folder: two })).error, null); assert.deepEqual(names(two), names(x.at)); assert.equal(names(two).length, 1);
  fs.renameSync(two, two + ' away'); await x.note('while unplugged'); await b.check(day(1));
  assert.ok((await x.api('GET', '/backups')).error); assert.ok(names(x.at).includes(name(1)), 'the one on this PC is made'); assert.ok(!fs.existsSync(two), 'nothing is made in its place');
  fs.renameSync(two + ' away', two); await b.check(day(1, 10));
  assert.equal((await x.api('GET', '/backups')).error, null); assert.ok(names(two).includes(names(x.at).at(-1)), 'and the copy follows');
  await assert.rejects(x.api('PATCH', '/backups', { folder: path.join(x.dir, 'data', 'thumbs') }), { status: 400 });
  await assert.rejects(x.api('PATCH', '/backups', { folder: path.join(x.dir, 'nope') }), { status: 400 });
  assert.equal((await x.api('PATCH', '/backups', { folder: '' })).folder, '');
  assert.ok(!JSON.stringify(await x.api('GET', '/backup')).includes('other drive'));
});

test('Default is refused for backups, and the first one comes by itself', async (t) => {
  const seed = await setup(t), def = path.join(seed.dir, 'default'), x = await setup(t, { defaultDir: def, backupWaitMs: 50 });
  await assert.rejects(x.api('PATCH', '/backups', { folder: def }), { status: 400, message: /public/ });
  await until(() => names(path.join(x.dir, 'data', 'backups')).some((n) => n.endsWith('.json')), 10000, 'a backup');
});
