// Prepares the public PDFs in the default folder for the website: copies them and reads their thumbnails and text once, so visitors don't have to.
import { fork } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { hashFile } from '../helper/scan.js';

export async function buildDefaults(from, out) {
  const files = path.join(out, 'default'), data = path.join(out, 'default-data'), index = [];
  fs.mkdirSync(data, { recursive: true });
  const list = fs.existsSync(from) ? fs.readdirSync(from, { recursive: true, withFileTypes: true }).filter((e) => e.isFile() && /\.pdf$/i.test(e.name)).map((e) => path.join(e.parentPath, e.name)).sort() : [];
  const tagFile = path.join(from, 'tags.json'), tagged = fs.existsSync(tagFile) ? JSON.parse(fs.readFileSync(tagFile, 'utf8')) : { tags: [], files: {} };
  const w = list.length ? fork(path.join(import.meta.dirname, '..', 'helper', 'worker.js'), { stdio: ['ignore', 'ignore', 'inherit', 'ipc'] }) : null;
  let seq = 0;
  const ask = (op, args) => new Promise((resolve, reject) => {
    const id = ++seq, end = () => reject(new Error('The PDF reader stopped.'));
    const got = (m) => { if (m.id !== id) return; w.off('message', got); w.off('exit', end); resolve(m); };
    w.on('message', got); w.once('exit', end); w.send({ id, op, ...args });
  });
  try {
    for (const file of list) {
      const rel = path.relative(from, file).split(path.sep).join('/'), hash = await hashFile(file), entry = { path: rel, size: fs.statSync(file).size, hash, pages: null, tags: tagged.files[rel] ?? [], info: tagged.info?.[rel] ?? {} };
      const to = path.join(files, rel);
      fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(file, to);
      const opened = await ask('open', { file, hash });
      if (opened.ok) {
        entry.pages = opened.pages;
        const shot = await ask('thumb', { file, hash, page: 1, out: path.join(data, hash + '.webp') }), text = await ask('text', { file, hash, from: 1, to: opened.pages });
        if (!shot.ok || !text.ok) throw new Error(`Couldn't prepare default/${rel}: ${shot.error ?? text.error}`);
        fs.writeFileSync(path.join(data, hash + '.json'), JSON.stringify(text.rows));
      } else entry.problem = opened.error === 'password' ? 'password' : 'unreadable';
      index.push(entry);
    }
  } finally { if (w) { w.removeAllListeners(); w.kill(); } }
  fs.writeFileSync(path.join(data, 'tags.json'), JSON.stringify(tagged.tags));
  fs.writeFileSync(path.join(data, 'index.json'), JSON.stringify(index));
  return index;
}
