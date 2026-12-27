import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { until } from './util.js';

const helper = path.join(import.meta.dirname, '..', 'helper');
const freePort = () => new Promise((resolve) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); }); });

// Real programs, as the desktop shortcut and `npm start` run them, with their own port and data.
for (const [how, file] of [['the desktop shortcut', 'launch.js'], ['npm start', 'main.js']]) test(`restarting swaps the helper for a new one when started by ${how}`, async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-restart-')), port = await freePort(), url = `http://127.0.0.1:${port}/api`;
  const post = (p, method = 'POST', b = {}) => fetch(url + p, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) });
  const health = () => fetch(url + '/health').then((r) => r.json()).catch(() => null);
  const first = spawn(process.execPath, [path.join(helper, file)], { env: { ...process.env, ML_PORT: String(port), ML_DATA: dir, ML_NO_WINDOW: '1' }, stdio: 'ignore', windowsHide: true });
  const ended = new Promise((r) => first.once('exit', r));
  t.after(async () => {
    await post('/quit').catch(() => {});
    await until(async () => !(await health()), 10000, 'the helper to stop');
    await new Promise((r) => setTimeout(r, 300));
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  });
  const old = await until(health, 20000, 'the helper');
  await post('/tags', 'POST', { name: 'kept' }); await post('/settings', 'PATCH', { theme: 'paper' });
  const [a, b] = await Promise.all([post('/restart'), post('/restart')]);
  assert.deepEqual([a.status, b.status].sort(), [200, 409], 'a second press does nothing');
  assert.equal((await (a.ok ? a : b).json()).id, old.id);
  const now = await until(async () => { const h = await health(); return h && h.id !== old.id && h; }, 20000, 'the new helper');
  assert.equal(now.app, 'manual-library');
  assert.equal(await ended, 0, 'the first one ended by itself');
  const lib = await fetch(url + '/library').then((r) => r.json());
  assert.deepEqual([lib.tags.map((x) => x.name), lib.settings.theme], [['kept'], 'paper']);
  assert.equal((await post('/restart')).status, 200, 'it can be restarted again');
  await until(async () => { const h = await health(); return h && h.id !== now.id; }, 20000, 'the third helper');
});
