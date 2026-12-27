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

test('the phone page needs the PIN and can change nothing', async (t) => {
  const x = await setup(t, { dist: path.join(import.meta.dirname, '..', 'src') });
  x.put('A.pdf', makePdf(['Phone words that are long enough to index'])); await x.add();
  const m = await x.find('A');
  await assert.rejects(x.api('PATCH', '/settings', { phoneEnabled: true }), { status: 400 }); await assert.rejects(x.api('PATCH', '/settings', { phonePin: '12' }), { status: 400 });
  assert.equal(x.h.phone.server, null, 'off by default');
  await x.api('PATCH', '/settings', { phonePin: '493817', phoneEnabled: true });
  assert.ok(!JSON.stringify(await x.lib()).includes('493817'));
  const port = x.h.phone.server.address().port, host = '127.0.0.1:' + port, J = { host, 'content-type': 'application/json' };
  for (const p of ['/api/library', '/api/search?q=phone', `/api/manuals/${m.id}/file`, `/api/manuals/${m.id}/thumb`]) assert.equal((await raw(port, 'GET', p, { host })).status, 401, p);
  assert.equal((await raw(port, 'POST', '/api/login', J, '{"pin":"000000"}')).status, 401);
  const ok = await raw(port, 'POST', '/api/login', J, '{"pin":"493817"}'), cookie = ok.headers['set-cookie'][0].split(';')[0];
  assert.match(ok.headers['set-cookie'][0], /HttpOnly; SameSite=Strict/);
  const lib = await raw(port, 'GET', '/api/library', { host, cookie });
  assert.equal(JSON.parse(lib.body).manuals.length, 1); assert.ok(!lib.body.toString().includes(x.dir.split(path.sep).pop()), 'no file paths');
  assert.equal((await raw(port, 'GET', `/api/manuals/${m.id}/file`, { host, cookie })).status, 200);
  const before = JSON.stringify(await x.api('GET', '/backup').then(({ exportedAt, ...b }) => b));
  for (const [me, p] of [['PATCH', '/api/manuals/' + m.id], ['POST', '/api/manuals/bulk'], ['DELETE', '/api/manuals/' + m.id], ['PATCH', '/api/settings'], ['POST', '/api/backup'], ['POST', '/api/inbox?name=a.pdf'], ['POST', '/api/quit'], ['POST', '/api/pick-folder']]) assert.equal((await raw(port, me, p, { ...J, cookie }, '{"favourite":true}')).status, 405, p);
  assert.notEqual((await raw(port, 'GET', '/api/backup', { host, cookie })).status, 200);
  assert.equal(JSON.stringify(await x.api('GET', '/backup').then(({ exportedAt, ...b }) => b)), before);
  for (let i = 0; i < 5; i++) await raw(port, 'POST', '/api/login', J, '{"pin":"111111"}');
  assert.equal((await raw(port, 'POST', '/api/login', J, '{"pin":"493817"}')).status, 429, 'locked after five wrong PINs');
  await x.api('PATCH', '/settings', { phoneEnabled: false });
  await assert.rejects(raw(port, 'GET', '/api/library', { host, cookie }));
});
