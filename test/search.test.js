import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { makePdf, scanPage } from './pdfs.js';
import { asQuery } from '../shared/find.js';
import { setup, until } from './util.js';

const filler = (n) => Array.from({ length: n }, (_, i) => `Page ${i + 1} explains daily use and general care of the machine`);

test('finds an error code on the right page', async (t) => {
  const x = await setup(t);
  const pages = filler(25); pages[17] = 'Error code E24 means the drain hose is blocked\nModel DW-400 and "quoted" (words) C++'; pages[4] = 'Fault E 31: door open. Café crème setting';
  x.put('Dishwasher.pdf', makePdf(pages)); x.put('Other.pdf', makePdf(filler(3)));
  await x.add();
  const q = (s) => x.api('GET', '/search?q=' + encodeURIComponent(s));
  const [hit] = await q('E24');
  assert.equal(hit.page, 18); assert.ok(hit.snippet.includes('\x01E24\x02'));
  for (const s of ['e24 drain', 'DW-400', 'dw400', '"quoted"', 'hose blo', 'C++ E24', 'drain OR NOT AND(']) assert.ok(s.includes('OR') || (await q(s))[0]?.page === 18, s);
  assert.equal((await q('E31'))[0].page, 5); assert.equal((await q('cafe creme'))[0].page, 5);
  for (const s of ['drain OR NOT AND(', '"', '*', 'a:b^', '-', '()', "'; DROP TABLE tags"]) assert.ok(Array.isArray(await q(s)), s);
  assert.equal((await q('machine')).filter((r) => r.id === hit.id).length, 5, 'one manual can’t fill the list');
  assert.deepEqual((await x.api('GET', `/manuals/${hit.id}/find?q=${encodeURIComponent('DRAIN  hose')}`)).pages, [{ page: 18, hits: 1 }]);
});

test('finds Japanese words', async (t) => {
  const x = await setup(t);
  x.put('炊飯器.pdf', makePdf(['この取扱説明書をよくお読みください。安全のために必ず守ってください。', '内ぶたの掃除方法について説明します。水で洗って乾かしてください。'], { cjk: true }));
  await x.add();
  const q = (s) => x.api('GET', '/search?q=' + encodeURIComponent(s));
  assert.equal((await q('掃除方法'))[0]?.page, 2); assert.equal((await q('掃除'))[0]?.page, 2, 'two characters'); assert.equal((await q('説明書'))[0]?.page, 1); assert.equal((await q('冷蔵庫')).length, 0);
});

test('reads a scanned manual without changing it', async (t) => {
  const x = await setup(t);
  const f = x.put('Scan.pdf', makePdf([scanPage(['Boiler service manual', 'Error F28 means ignition failure', 'Check the gas supply valve'])])), before = fs.readFileSync(f);
  await x.add();
  const [hit] = await x.api('GET', '/search?q=F28');
  assert.deepEqual([hit?.page, hit?.source], [1, 'ocr']); assert.equal((await x.api('GET', '/search?q=ignition')).length, 1);
  assert.ok(before.equals(fs.readFileSync(f)));
});

test('indexing stops when a game starts, and carries on after it closes', async (t) => {
  const x = await setup(t), PAGES = 8000; // Enough that a fast PC is still busy when the game is noticed.
  const exe = path.join(x.dir, 'ml-fake-game.exe');
  fs.copyFileSync(process.execPath, exe);
  await x.api('PATCH', '/settings', { games: ['ML-Fake-Game'] });
  x.put('Long.pdf', makePdf(filler(PAGES)));
  await x.api('POST', '/folders', { path: x.books });
  const count = () => x.h.store.get('SELECT count(*) n FROM page_text').n;
  await until(() => count() > 50, 30000, 'indexing to begin');
  const game = spawn(exe, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
  try { // Always closed, even when a step fails: one left running would pause every later run.
    await until(() => x.h.jobs.status().paused === 'game', 10000, 'the pause');
    assert.equal(x.h.jobs.proc, null, 'the PDF reader is stopped');
    const at = count(); assert.ok(at < PAGES);
    await new Promise((r) => setTimeout(r, 1500));
    assert.equal(count(), at);
  } finally { game.kill(); }
  await x.idle();
  assert.equal(count(), PAGES); assert.equal((await x.find('Long')).textState, 'done');
});

test('pauses by hand and while the window is hidden, and picks up after a restart', async (t) => {
  const x = await setup(t);
  await x.api('PATCH', '/settings', { paused: true });
  x.put('A.pdf', makePdf(filler(30)));
  await x.api('POST', '/folders', { path: x.books });
  await until(() => x.h.jobs.status().paused === 'manual', 5000, 'manual pause');
  await new Promise((r) => setTimeout(r, 300));
  assert.equal(x.h.store.get('SELECT count(*) n FROM page_text').n, 0);
  await x.api('POST', '/visible', { client: 'test', visible: false });
  await x.api('PATCH', '/settings', { paused: false });
  assert.equal(x.h.jobs.blocked(), 'hidden');
  await x.restart(); // The first scan had not finished, so it carries on by itself.
  await x.idle();
  assert.equal((await x.find('A')).textState, 'done');
});

test('match case, whole word and regular expression', async (t) => {
  const x = await setup(t);
  x.put('Washer.pdf', makePdf(['Drain the hose. The DRAIN pump', 'Raindrops and drainage\nError E24\nError E31', 'Write C++ and café (new) DW-400'])); x.put('Slow.pdf', makePdf(['a'.repeat(60)]));
  await x.add();
  const ask = async (p, q, how) => x.api('GET', p + '?' + asQuery(q, how)), id = (await ask('/search', 'hose'))[0].id;
  const pages = async (q, how) => { const a = await ask('/search', q, how), b = await ask(`/manuals/${id}/find`, q, how); assert.ok(a.exact && b.exact); assert.deepEqual(a.results.map((r) => r.page), b.pages.map((r) => r.page), q); return b.pages.map((r) => [r.page, r.hits]); };
  assert.deepEqual(await pages('drain', { case: true }), [[2, 1]]); assert.deepEqual(await pages('drain', { word: true }), [[1, 2]]);
  assert.deepEqual(await pages('DRAIN', { case: true, word: true }), [[1, 1]]); assert.deepEqual(await pages('drain', { regex: true }), [[1, 2], [2, 1]]);
  assert.deepEqual(await pages('^Error E\\d{2}$', { regex: true }), [[2, 2]]); assert.deepEqual(await pages('error e24 error', { word: true }), [[2, 1]], 'over the end of a line');
  assert.deepEqual(await pages('C++', { word: true }), [[3, 1]]); assert.deepEqual(await pages('caf', { word: true }), []); assert.deepEqual(await pages('(new)', { case: true }), [[3, 1]]);
  assert.deepEqual(await pages('DW\\-\\d+', { regex: true, word: true }), [[3, 1]]); assert.deepEqual(await pages('x*', { regex: true }), []);
  assert.ok((await ask('/search', 'pump', { case: true })).results[0].snippet.includes('\x01pump\x02'));
  for (const p of ['/search', `/manuals/${id}/find`]) await assert.rejects(ask(p, 'E(', { regex: true }), /Not a valid regular expression/);
  const store = x.h.store, busy = store.searchExact('pump', { case: true }), row = store.get("SELECT * FROM page_text WHERE text LIKE '%DRAIN pump%'");
  store.run('DELETE FROM page_text WHERE id = ?', row.id); store.run('INSERT INTO page_text (id, manual_id, page, text) VALUES (?, ?, ?, ?)', row.id + 900, row.manual_id, row.page, row.text);
  assert.equal((await busy).results.length, 1, 'a page read again during a search counts once');
  const start = Date.now();
  await assert.rejects(ask('/search', '(a+)+b', { regex: true }), /takes too long/); assert.ok(Date.now() - start < 6000);
  assert.equal((await ask('/search', 'hose')).length, 1, 'and carries on');
});
