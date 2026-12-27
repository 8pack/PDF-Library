// Opens the helper's database file. Everything that reads or writes it is in shared/library.js.
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { Library } from '../shared/library.js';

export * from '../shared/library.js';
export class Store extends Library {
  constructor(dataDir) {
    fs.mkdirSync(dataDir, { recursive: true });
    const db = new DatabaseSync(path.join(dataDir, 'library.db'));
    db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 3000;');
    super(db);
  }
}
