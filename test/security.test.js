import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { makePdf } from './pdfs.js';
import { setup } from './util.js';

const raw = (port, method, p, headers = {}, body) => new Promise((resolve, reject) => {
  const r = http.request({ port, host: '127.0.0.1', method, path: p, headers: body ? { ...headers, 'content-length': Buffer.byteLength(body) } : headers }, (res) => { const c = []; res.on('data', (d) => c.push(d)); res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(c) })); });
  r.on('error', reject); r.end(body);
});

test('refuses other websites, other names and files outside the folders', async (t) => {
  const dist = path.join(import.meta.dirname, '..', 'src'), x = await setup(t, { dist }), port = x.h.port, host = '127.0.0.1:' + port, J = { host, 'content-type': 'application/json' };
  const f = x.put('A.pdf', makePdf(['Some words that are long enough to index'])); await x.add();
  const m = await x.find('A');
  assert.equal(x.h.server.address().address, '127.0.0.1');
  assert.equal((await raw(port, 'GET', '/api/library', { host })).status, 200);
  assert.equal((await raw(port, 'GET', '/api/library', { host: 'evil.example:' + port })).status, 403, 'DNS rebinding');
  assert.equal((await raw(port, 'GET', '/api/library', { host, 'sec-fetch-site': 'cross-site' })).status, 403);
  assert.equal((await raw(port, 'PATCH', '/api/settings', { ...J, origin: 'https://evil.example' }, '{"theme":"x"}')).status, 403);
  assert.equal((await raw(port, 'POST', '/api/restart', { ...J, origin: 'https://evil.example' }, '{}')).status, 403);
  assert.equal((await raw(port, 'POST', '/api/restart', { host, 'content-type': 'text/plain' }, '{}')).status, 415);
  assert.equal((await raw(port, 'POST', '/api/tags', { host, 'content-type': 'text/plain' }, '{"name":"x"}')).status, 415);
  for (const p of ['/..%2fpackage.json', '/..%5cpackage.json', '/%2e%2e/package.json', '/../package.json', '/C:%5cWindows%5cwin.ini']) assert.notEqual((await raw(port, 'GET', p, { host })).status, 200, p);
  const file = `/api/manuals/${m.id}/file`, all = fs.readFileSync(f);
  assert.ok((await raw(port, 'GET', file, { host })).body.equals(all));
  const part = await raw(port, 'GET', file, { host, range: 'bytes=5-9' });
  assert.deepEqual([part.status, part.body.toString(), part.headers['content-range']], [206, all.subarray(5, 10).toString(), `bytes 5-9/${all.length}`]);
  assert.equal((await raw(port, 'GET', file, { host, range: 'bytes=99999999-' })).status, 416);
  const secret = path.join(x.dir, 'secret.pdf'); fs.writeFileSync(secret, 'secret');
  x.h.store.run('UPDATE locations SET path = ? WHERE manual_id = ?', secret, m.id);
  assert.equal((await raw(port, 'GET', file, { host })).status, 404);
  await assert.rejects(x.add(path.join(x.dir, 'data')), { status: 400 }); await assert.rejects(x.add('relative\\folder'), { status: 400 });
});

test('someone who had allowed only other PCs keeps their access', async (t) => {
  const x = await setup(t);
  await x.api('PATCH', '/settings', { phonePin: '493817' }); x.h.store.run("INSERT INTO settings (key, value) VALUES ('pcEnabled', 'true')");
  await x.restart();
  const l = await x.lib(); assert.ok(l.phone.on && l.settings.phoneEnabled && !l.settings.pcEnabled);
  await x.api('PATCH', '/settings', { phoneEnabled: false }); await x.restart();
  assert.ok(!(await x.lib()).phone.on, 'and can switch it off for good');
});

test('phones and other PCs need the PIN and can change nothing', async (t) => {
  const x = await setup(t, { dist: path.join(import.meta.dirname, '..', 'src') });
  x.put('A.pdf', makePdf(['Network words that are long enough to index'])); await x.add();
  const m = await x.find('A');
  await assert.rejects(x.api('PATCH', '/settings', { phoneEnabled: true }), { status: 400 }); await assert.rejects(x.api('PATCH', '/settings', { phonePin: '12' }), { status: 400 });
  assert.equal(x.h.phone.server, null, 'off by default');
  await x.api('PATCH', '/settings', { phonePin: '493817' }); assert.equal(x.h.phone.server, null, 'a PIN alone leaves it off');
  const r = await x.api('PATCH', '/settings', { phoneEnabled: true }); assert.ok(r.phone.on);
  assert.ok(!JSON.stringify(await x.lib()).includes('493817'));
  assert.equal(x.h.server.address().address, '127.0.0.1', 'the full helper stays on this laptop');
  const port = x.h.phone.server.address().port, host = '127.0.0.1:' + port, J = { host, 'content-type': 'application/json' };
  const reads = ['/api/library', '/api/search?q=network', `/api/manuals/${m.id}/find?q=network`, `/api/manuals/${m.id}/file`, `/api/manuals/${m.id}/thumb`];
  for (const p of [...reads, '/api/events', '/api/backup', '/api/backups']) assert.equal((await raw(port, 'GET', p, { host })).status, 401, p);
  assert.equal((await raw(port, 'GET', '/api/library', { host: 'evil.example:' + port })).status, 403, 'DNS rebinding');
  assert.equal((await raw(port, 'POST', '/api/login', J, '{"pin":"000000"}')).status, 401);
  const ok = await raw(port, 'POST', '/api/login', J, '{"pin":"493817"}'), cookie = ok.headers['set-cookie'][0].split(';')[0];
  assert.match(ok.headers['set-cookie'][0], /HttpOnly; SameSite=Strict/);
  for (const p of reads) assert.equal((await raw(port, 'GET', p, { host, cookie })).status, 200, p);
  const lib = await raw(port, 'GET', '/api/library', { host, cookie }), l = JSON.parse(lib.body);
  assert.equal(l.folders.find((f) => f.id === l.manuals[0].folderId).path + '/A.pdf', l.manuals[0].path, 'paths start at the library folder, for Group by folder');
  assert.equal(l.manuals.length, 1); assert.ok(!lib.body.toString().includes(path.basename(x.dir)), 'no file paths');
  assert.ok(!('games' in l.settings) && !('phonePinSet' in l.settings));
  assert.deepEqual(JSON.parse((await raw(port, 'GET', `/api/manuals/${m.id}/find?q=network`, { host, cookie })).body), { ready: true, pages: [{ page: 1, hits: 1 }] });
  const before = JSON.stringify(await x.api('GET', '/backup').then(({ exportedAt, ...b }) => b));
  for (const [me, p] of [['PATCH', '/api/manuals/' + m.id], ['POST', '/api/manuals/bulk'], ['POST', `/api/manuals/${m.id}/saved`], ['POST', `/api/manuals/${m.id}/highlights`], ['POST', '/api/suggestions'], ['POST', `/api/manuals/${m.id}/reveal`], ['DELETE', '/api/manuals/' + m.id], ['POST', '/api/tags'], ['POST', '/api/folders'], ['PATCH', '/api/settings'], ['POST', '/api/backup'], ['POST', '/api/inbox?name=a.pdf'], ['POST', '/api/quit'], ['POST', '/api/restart'], ['POST', '/api/pick-folder'], ['POST', '/api/reveal-folder']]) assert.equal((await raw(port, me, p, { ...J, cookie }, '{"favourite":true}')).status, 405, p);
  for (const p of ['/api/backup', '/api/programs', '/api/events']) assert.equal((await raw(port, 'GET', p, { host, cookie })).status, 404, p);
  assert.equal(JSON.stringify(await x.api('GET', '/backup').then(({ exportedAt, ...b }) => b)), before);
  await x.api('PATCH', '/settings', { phonePin: '271828' });
  assert.equal((await raw(port, 'GET', '/api/library', { host, cookie })).status, 401, 'a new PIN signs everyone out');
  // The address other PCs had before leads to this one, and nowhere else.
  const oldPort = x.h.phone.old.address().port, was = '127.0.0.1:' + oldPort, moved = await raw(oldPort, 'GET', '/', { host: was });
  assert.deepEqual([moved.status, moved.headers.location], [302, `http://${host}/`]);
  assert.equal((await raw(oldPort, 'GET', '/', { host: 'evil.example:' + oldPort })).status, 403);
  assert.equal((await raw(oldPort, 'GET', '/api/library', { host: was, cookie })).status, 401); assert.equal((await raw(oldPort, 'POST', '/api/login', { ...J, host: was }, '{"pin":"271828"}')).status, 410);
  for (let i = 0; i < 5; i++) await raw(port, 'POST', '/api/login', J, '{"pin":"111111"}');
  assert.equal((await raw(port, 'POST', '/api/login', J, '{"pin":"271828"}')).status, 429, 'locked after five wrong PINs');
  await x.api('PATCH', '/settings', { phoneEnabled: false });
  await assert.rejects(raw(port, 'GET', '/api/library', { host })); await assert.rejects(raw(oldPort, 'GET', '/', { host: was }));
});
