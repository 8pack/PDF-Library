// The parts of the page that can be checked without a browser: page sizes, arrow steps, tag colours and choosing a folder.
import test from 'node:test';
import assert from 'node:assert/strict';
import { edges, fitScale, nextStop } from '../src/lib/page.js';
import { sameTag, saveTag } from '../src/lib/tags.js';
import { setup, until } from './util.js';

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} is not ${b}`);
test('fit width and fit height fill the area', () => {
  const box = { width: 1032, height: 832, bar: 17 }, tall = { width: 500, height: 800 }, wide = { width: 1600, height: 400 };
  near(fitScale('fit', tall, box), 2); near(fitScale('height', tall, box), 1); near(fitScale(1.25, tall, box), 1.25);
  near(fitScale('height', wide, box) * 400, 783); // Leaves room for the sideways scrollbar.
  near(fitScale('height', { width: 5, height: 5 }, box), 3); near(fitScale('height', tall, { ...box, height: 0 }), 0.1);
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
