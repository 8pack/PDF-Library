// Copies of whole folders inside the browser, for browsers that can't remember a folder (Safari and Firefox).
// files: write(name, file), read(name), remove(name), list() and free(), the bytes there is room for. Names are random, so any file name works.
export function createCopies({ store, files, emit }) {
  store.db.exec(`CREATE TABLE IF NOT EXISTS copies (folder_id INTEGER PRIMARY KEY, done INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS copied (name TEXT PRIMARY KEY, folder_id INTEGER NOT NULL, path TEXT NOT NULL, size INTEGER NOT NULL, mtime INTEGER NOT NULL, UNIQUE (folder_id, path))`);
  const runs = new Map(); // The latest run for each folder. Starting another, or turning the copy off, ends the one before.
  let queue = Promise.resolve(), seq = 0;
  const rows = (id) => store.all('SELECT * FROM copied WHERE folder_id = ?', id), kept = (id) => store.get('SELECT * FROM copies WHERE folder_id = ?', id);
  const erase = async (r) => { store.run('DELETE FROM copied WHERE name = ?', r.name); await files.remove(r.name).catch(() => {}); };

  async function drop(id) {
    runs.delete(id);
    store.run('DELETE FROM copies WHERE folder_id = ?', id);
    for (const r of rows(id)) await erase(r);
  }
  /** Copies what is new or changed in a folder and drops what has gone from it. Carries on where it stopped if it was cut off. */
  function run(id, from) {
    const had = !!kept(id)?.done, mine = ++seq, live = () => runs.get(id) === mine;
    runs.set(id, mine);
    store.run('INSERT INTO copies (folder_id, done) VALUES (?, 0) ON CONFLICT(folder_id) DO UPDATE SET done = 0', id);
    return (queue = queue.then(async () => {
      if (!live()) return;
      const name = store.get('SELECT name FROM folders WHERE id = ?', id)?.name ?? '', have = new Map(rows(id).map((r) => [r.path, r])), list = await from.list(), todo = [];
      let need = 0, failed = 0;
      const full = async () => { // Without room for all of it, an older copy is kept as it was and a new one isn't started.
        if (had) store.run('UPDATE copies SET done = 1 WHERE folder_id = ?', id); else await drop(id);
        emit('copied', { name, full: true, had });
      };
      try {
        for (const path of list) {
          const file = await from.file(path), r = have.get(path);
          if (r && r.size === file.size && r.mtime === Math.trunc(file.lastModified)) continue;
          todo.push([path, file]); need += file.size;
        }
        if (need > await files.free()) return await full();
        for (const [i, [path, file]] of todo.entries()) {
          emit('copying', { id, name, done: i, total: todo.length });
          const as = crypto.randomUUID();
          try { await files.write(as, file); } catch (e) {
            await files.remove(as).catch(() => {});
            if (!live()) return;
            if (e.name === 'QuotaExceededError') return await full();
            failed++; continue;
          }
          if (!live()) { await files.remove(as).catch(() => {}); return; }
          if (have.has(path)) await erase(have.get(path));
          store.run('INSERT INTO copied (name, folder_id, path, size, mtime) VALUES (?, ?, ?, ?, ?)', as, id, path, file.size, Math.trunc(file.lastModified));
        }
        const now = new Set(list);
        for (const [path, r] of have) if (!now.has(path)) await erase(r);
        if (!live()) return;
        store.run('UPDATE copies SET done = 1 WHERE folder_id = ?', id);
        emit('copied', { name, n: list.length - failed, failed });
      } finally { emit('copying', null); emit('library'); }
    }).catch((e) => { console.error('Copying failed:', e); }));
  }
  return {
    run, drop,
    /** { bytes, done } of a folder that has a copy, or null. */
    info(id) { const k = kept(id); return k ? { done: !!k.done, bytes: store.get('SELECT coalesce(sum(size), 0) n FROM copied WHERE folder_id = ?', id).n } : null; },
    /** Reads a folder from its copy, with the sizes and dates of the originals. */
    source(id) {
      const row = (path) => store.get('SELECT * FROM copied WHERE folder_id = ? AND path = ?', id, path) ?? (() => { throw Object.assign(new Error('Not found'), { name: 'NotFoundError' }); })();
      return { copied: true, reachable: async () => true, list: async () => rows(id).map((r) => r.path), stat: async (p) => { const r = row(p); return { size: r.size, mtimeMs: r.mtime }; }, file: async (p) => files.read(row(p).name) };
    },
    /** Gives a copy to a folder that was removed and put back under a new id. */
    move(from, to) { runs.delete(from); store.run('UPDATE copies SET folder_id = ? WHERE folder_id = ?', to, from); store.run('UPDATE copied SET folder_id = ? WHERE folder_id = ?', to, from); },
    /** Frees what belongs to no folder any more. strays: also files that a cut-off copy left behind. Only safe before anything is being copied. */
    async clean(strays) {
      for (const { folder_id: id } of store.all('SELECT folder_id FROM copies UNION SELECT folder_id FROM copied')) if (!store.get('SELECT 1 FROM folders WHERE id = ?', id)) await drop(id);
      if (strays) for (const name of await files.list()) if (!store.get('SELECT 1 FROM copied WHERE name = ?', name)) await files.remove(name).catch(() => {});
    },
  };
}
