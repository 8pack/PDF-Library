// Gives the browser's SQLite the few calls that shared/library.js expects from Node's.
import sqlite3InitModule from '@sqlite.org/sqlite-wasm';

const KEEP = 150; // Compiled statements. The least recently used one is let go.
export async function openDb(name = '/library.db') {
  const sqlite3 = await sqlite3InitModule({ print() {}, printErr: console.error });
  const pool = await sqlite3.installOpfsSAHPoolVfs({ name: 'pdf-library' });
  return wrap(new pool.OpfsSAHPoolDb(name), sqlite3);
}
export function wrap(db, sqlite3) {
  const kept = new Map();
  function statement(sql) {
    let s = kept.get(sql);
    if (s) kept.delete(sql); else s = db.prepare(sql);
    kept.set(sql, s);
    if (kept.size > KEEP) { const [old, st] = kept.entries().next().value; kept.delete(old); st.finalize(); }
    return s;
  }
  const use = (sql, args, fn) => { const s = statement(sql); try { if (args.length) s.bind(args); return fn(s); } finally { s.reset(true); } };
  const prepare = (sql) => ({
    all: (...a) => use(sql, a, (s) => { const out = []; while (s.step()) out.push(s.get({})); return out; }),
    get: (...a) => use(sql, a, (s) => (s.step() ? s.get({}) : undefined)),
    run: (...a) => use(sql, a, (s) => { s.step(); return { changes: db.changes(), lastInsertRowid: Number(sqlite3.capi.sqlite3_last_insert_rowid(db.pointer)) }; }),
    iterate: (...a) => prepare(sql).all(...a)[Symbol.iterator](),
  });
  db.exec('PRAGMA foreign_keys = ON');
  return { exec: (sql) => { db.exec(sql); }, prepare, close: () => { for (const s of kept.values()) s.finalize(); kept.clear(); db.close(); } };
}
