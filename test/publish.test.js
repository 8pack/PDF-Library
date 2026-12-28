// The Commit to website button, tried against a practice repository on this disk. Nothing here reaches GitHub.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { findGit, message } from '../helper/publish.js';
import { makePdf } from './pdfs.js';
import { setup } from './util.js';

async function project(t) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-pub-')), repo = path.join(tmp, 'project'), hub = path.join(tmp, 'hub.git'), def = path.join(repo, 'default');
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const git = (args, cwd = repo) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  fs.mkdirSync(def, { recursive: true });
  git(['init', '-q', '--bare', '-b', 'main', hub], tmp); git(['init', '-q', '-b', 'main']);
  for (const [k, v] of [['user.name', 'Test'], ['user.email', 'test@example.com'], ['commit.gpgsign', 'false'], ['core.autocrlf', 'true']]) git(['config', k, v]);
  fs.writeFileSync(path.join(repo, '.gitignore'), '*.pdf\n!/default/**/*.pdf\n'); fs.writeFileSync(path.join(repo, '.gitattributes'), '*.pdf binary\n'); fs.writeFileSync(path.join(repo, 'app.js'), 'one\n');
  git(['add', '-A']); git(['commit', '-qm', 'start']); git(['remote', 'add', 'origin', hub]); git(['push', '-q', '-u', 'origin', 'main']);
  const x = await setup(t, { defaultDir: def });
  const live = () => git(['ls-tree', '-r', '-z', '--name-only', 'main', 'default'], hub).split('\0').filter(Boolean);
  return { ...x, git, hub, repo, def, tmp, live, put: (n, b = makePdf([n])) => { const f = path.join(def, n); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, b); }, changes: () => x.api('GET', '/default/changes'), publish: () => x.api('POST', '/default/publish', {}) };
}

test('Commit to website sends only the Default PDFs that changed', async (t) => {
  const x = await project(t);
  assert.deepEqual(await x.changes(), { added: [], changed: [], removed: [], tags: false, unsent: false, blocked: null });
  await assert.rejects(x.publish(), { status: 409, message: /already has/ });
  // Unfinished work elsewhere, staged or not, stays out of the commit and is left as it was.
  fs.writeFileSync(path.join(x.repo, 'app.js'), 'two\n'); fs.writeFileSync(path.join(x.repo, 'new.js'), 'x\n'); x.git(['add', 'new.js']); fs.writeFileSync(path.join(x.def, 'notes.txt'), 'private\n');
  const text = Buffer.from('%PDF-1.4\r\nplain\r\ntext\n'); // Without the binary rule Git would change these line endings.
  x.put('Küche 台所.pdf'); x.put('Car/Golf.PDF', text);
  assert.deepEqual((await x.changes()).added.sort(), ['Car/Golf.PDF', 'Küche 台所.pdf']);
  assert.deepEqual(await x.publish(), { added: 2, changed: 0, removed: 0, tags: false });
  assert.deepEqual(x.live().sort(), ['default/Car/Golf.PDF', 'default/Küche 台所.pdf']);
  assert.deepEqual(execFileSync('git', ['show', 'main:default/Car/Golf.PDF'], { cwd: x.hub }), text);
  assert.equal(x.git(['show', 'main:app.js'], x.hub), 'one'); assert.match(x.git(['status', '--porcelain']), /^ ?M app\.js\nA {2}new\.js\n\?\? default\/notes\.txt$/);
  assert.match(x.git(['log', '-1', '--format=%B', 'main'], x.hub), /^Update the Default PDFs: add 2\n\nAdd /);
  assert.equal((await x.changes()).added.length, 0);
  x.put('Küche 台所.pdf', makePdf(['newer'])); fs.rmSync(path.join(x.def, 'Car/Golf.PDF'));
  assert.deepEqual(await x.changes(), { added: [], changed: ['Küche 台所.pdf'], removed: ['Car/Golf.PDF'], tags: false, unsent: false, blocked: null });
  await x.publish(); assert.deepEqual(x.live(), ['default/Küche 台所.pdf']);
});
test('Commit to website sends the tags of the Default PDFs, and no others', async (t) => {
  const x = await project(t), tag = async (name, patch) => { const { id } = await x.api('POST', '/tags', { name }); if (patch) await x.api('PATCH', '/tags/' + id, patch); return id; };
  const car = await tag('car', { color: 2, icon: 'Home' }), folder = await tag('engine'), secret = await tag('secret');
  fs.writeFileSync(path.join(x.books, 'Golf.pdf'), makePdf(['Golf'])); fs.writeFileSync(path.join(x.books, 'Bank.pdf'), makePdf(['Bank']));
  const books = await x.add(), golf = await x.find('Golf'), bank = await x.find('Bank');
  await x.api('PATCH', '/folders/' + books, { add: [folder] }); await x.api('POST', '/manuals/bulk', { ids: [golf.id], add: [car] }); await x.api('POST', '/manuals/bulk', { ids: [bank.id], add: [secret] });
  assert.equal((await x.changes()).tags, false, 'nothing in Default yet');
  await x.api('POST', '/manuals/default', { ids: [golf.id], on: true }); assert.deepEqual(await x.publish(), { added: 1, changed: 0, removed: 0, tags: true });
  const sent = () => JSON.parse(x.git(['show', 'main:default/tags.json'], x.hub));
  assert.deepEqual([sent().files, sent().tags], [{ 'Golf.pdf': ['car', 'engine'] }, [{ name: 'car', color: 2, icon: 'Home' }, { name: 'engine', color: 7, icon: 'None' }]]);
  assert.equal((await x.changes()).tags, false);
  await x.api('PATCH', '/tags/' + car, { color: 4 }); assert.equal((await x.changes()).tags, true); await x.publish(); assert.equal(sent().tags[0].color, 4);
  assert.equal(x.git(['log', '-1', '--format=%s', 'main'], x.hub), 'Update the tags and product info of the Default PDFs');
  // Product info goes along, but not the warranty date, the notes or anything about other PDFs.
  await x.api('PATCH', '/manuals/' + golf.id, { warranty: '2030-01-02', notes: 'private' }); await x.api('PATCH', '/manuals/' + bank.id, { brand: 'Bank' }); assert.equal((await x.changes()).tags, false);
  await x.api('PATCH', '/manuals/' + golf.id, { brand: 'VW ', device: 'Golf 4' }); assert.equal((await x.changes()).tags, true); await x.publish();
  assert.deepEqual(sent().info, { 'Golf.pdf': { brand: 'VW', device: 'Golf 4' } }); assert.doesNotMatch(JSON.stringify(sent()), /2030|private|Bank/); assert.equal((await x.changes()).tags, false);
  await x.api('POST', '/manuals/default', { ids: [golf.id], on: false }); await x.publish(); assert.deepEqual([sent().files, sent().tags, x.live()], [{}, [], ['default/tags.json']]);
});
test('Commit to website can be pressed again when GitHub couldn’t be reached', async (t) => {
  const x = await project(t); x.put('A.pdf');
  fs.renameSync(x.hub, x.hub + '-off'); await assert.rejects(x.publish(), { status: 502 });
  assert.equal(x.git(['rev-list', '--count', 'HEAD']), '1', 'nothing committed while offline'); fs.renameSync(x.hub + '-off', x.hub);
  // Refused by GitHub after the commit was made.
  const hook = path.join(x.hub, 'hooks', 'pre-receive'); fs.writeFileSync(hook, '#!/bin/sh\nexit 1\n', { mode: 0o755 });
  await assert.rejects(x.publish(), { status: 502, message: /saved on this PC/ }); assert.equal((await x.changes()).unsent, true);
  fs.rmSync(hook); await x.publish(); assert.deepEqual(x.live(), ['default/A.pdf']); assert.equal((await x.changes()).unsent, false);
});
test('Commit to website stops for another branch, other commits and newer changes on GitHub', async (t) => {
  const x = await project(t), head = () => x.git(['rev-parse', 'HEAD']); x.put('A.pdf');
  x.git(['switch', '-qc', 'trial']); let was = head();
  assert.match((await x.changes()).blocked, /“trial”/); await assert.rejects(x.publish(), { status: 409 }); assert.equal(head(), was);
  x.git(['switch', '-q', 'main']); fs.writeFileSync(path.join(x.repo, 'app.js'), 'two\n'); x.git(['commit', '-qam', 'work']); was = head();
  assert.match((await x.changes()).blocked, /other commits/); await assert.rejects(x.publish(), { status: 409 }); assert.equal(head(), was);
  x.git(['push', '-q']); const other = path.join(x.tmp, 'other'); x.git(['clone', '-q', x.hub, other], x.tmp);
  x.git(['-c', 'user.name=O', '-c', 'user.email=o@example.com', 'commit', '-q', '--allow-empty', '-m', 'newer'], other); x.git(['push', '-q'], other);
  await assert.rejects(x.publish(), { status: 409, message: /newer changes/ }); assert.equal(head(), was); assert.deepEqual(x.live(), []);
});
test('Git is found even when Windows doesn’t list it', { skip: process.platform !== 'win32' }, () => {
  const { ProgramFiles, LOCALAPPDATA } = process.env;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-git-')), exe = path.join(tmp, 'Git', 'cmd', 'git.exe');
  fs.mkdirSync(path.dirname(exe), { recursive: true }); fs.writeFileSync(exe, '');
  try { assert.equal(findGit({ PATH: 'C:\\Windows', ProgramFiles: tmp }), exe); assert.equal(findGit({ PATH: 'C:\\Windows' }), null); assert.ok(findGit({ PATH: process.env.PATH, ProgramFiles, LOCALAPPDATA })); } finally { fs.rmSync(tmp, { recursive: true }); }
});
test('Commit to website: no repository, other websites and the message', async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-nogit-')); t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const x = await setup(t, { defaultDir: path.join(tmp, 'default') });
  assert.match((await x.api('GET', '/default/changes')).blocked, /isn’t connected/);
  const r = await fetch(x.url + '/api/default/publish', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example' }, body: '{}' }); assert.equal(r.status, 403);
  assert.equal(message({ added: ['A.pdf'], changed: [], removed: [] }), 'Add A.pdf in the Default PDFs'.replace(' in ', ' to '));
  assert.equal(message({ added: [], changed: [], removed: ['A.pdf'] }), 'Remove A.pdf from the Default PDFs');
});
