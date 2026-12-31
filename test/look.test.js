// Looking for new files by itself, and what was read and marked.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { makePdf } from './pdfs.js';
import { progress, unfinished } from '../src/lib/filter.js';
import { asText } from '../src/lib/copy.js';
import { setup, until } from './util.js';

const open = async (x, name) => { const r = await fetch(`${x.url}/api/events?client=${name}`), body = r.body.getReader(), got = []; (async () => { for (const d = new TextDecoder(); ;) { const { value, done } = await body.read(); if (done) return; got.push(d.decode(value)); } })().catch(() => {}); return { got: () => got.join(''), end: () => body.cancel() }; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test('opening the app finds new files, but not again right away', async (t) => {
  const x = await setup(t, { lookWaitMs: 20, lookGapMs: 1500 });
  x.put('A.pdf', makePdf(['a'])); await x.add(); await wait(1600);
  x.put('B.pdf', makePdf(['b'])); x.put('C.pdf', makePdf(['c'])); fs.rmSync(x.books + '/A.pdf');
  assert.equal(await x.find('B'), undefined);
  const page = await open(x, 'one');
  await until(() => page.got().includes('event: found'), 8000, 'the new files'); assert.match(page.got(), /event: found\ndata: \{"n":2,"folders":\["books"\]\}/);
  assert.ok(await x.find('B')); assert.equal((await x.find('A')).state, 'missing');
  x.put('D.pdf', makePdf(['d'])); const soon = await open(x, 'two'); await wait(400); await x.idle(); assert.equal(await x.find('D'), undefined);
  await x.api('PATCH', '/settings', { autoScan: false }); await wait(1500); const off = await open(x, 'three'); await wait(400); await x.idle(); assert.equal(await x.find('D'), undefined);
  for (const p of [page, soon, off]) await p.end();
});
test('it waits while work is on hold, and leaves a damaged file alone', async (t) => {
  const x = await setup(t, { lookWaitMs: 20, lookGapMs: 300 });
  x.put('A.pdf', makePdf(['a'])); x.put('Bad.pdf', Buffer.from('not a pdf')); await x.add(); await wait(400);
  assert.equal((await x.find('Bad')).problem, 'unreadable');
  await x.api('PATCH', '/settings', { paused: true }); x.put('B.pdf', makePdf(['b']));
  const page = await open(x, 'one'); await wait(500); assert.equal(await x.find('B'), undefined);
  await x.api('PATCH', '/settings', { paused: false }); await until(() => x.find('B'), 8000, 'the new file'); await x.idle();
  assert.equal(x.h.store?.row?.((await x.find('Bad')).id).text_state ?? 'error', 'error');
  await page.end();
});
test('how far a PDF was read', () => {
  const m = (lastPage, pages, openedAt = 5) => ({ lastPage, pages, openedAt });
  assert.equal(progress(m(5, 20)), 0.25); assert.equal(progress(m(1, 20)), 0); assert.equal(progress(m(5, 20, 0)), 0); assert.equal(progress(m(5, null)), 0); assert.equal(progress(m(30, 20)), 1);
  assert.deepEqual([m(5, 20), m(1, 20), m(19, 20), m(20, 20), m(2, 3), m(3, 3)].map(unfinished), [true, false, false, false, true, false]);
});
test('highlights and notes as text, by page', () => {
  assert.equal(asText({ name: 'Washer', notes: ' Under the sink ', saved: [{ page: 9, label: 'Fuses', note: '' }, { page: 2, label: 'Page 2', note: 'See this' }], highlights: [{ page: 9, text: 'Use 10 A', note: '' }, { page: 2, text: 'Drain it', note: 'monthly' }] }),
    'Washer\n\nNotes\nUnder the sink\n\nPage 2\nSaved page\nNote: See this\n“Drain it”\nNote: monthly\n\nPage 9\nSaved page: Fuses\n“Use 10 A”\n');
});
