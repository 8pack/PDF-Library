// Starts the helper. Normally run by launch.js through the desktop shortcut.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { isPersonal } from '../shared/mode.js';
import { createHelper, lowPriority } from './server.js';

lowPriority();
const port = Number(process.env.ML_PORT) || 4817, root = path.join(import.meta.dirname, '..'), dataDir = process.env.ML_DATA || path.join(root, 'data');
// By now the old helper has let go of the port and the database. The new one runs in the background, with the same settings.
function startAgain() {
  const log = fs.openSync(path.join(dataDir, 'helper.log'), 'a');
  spawn(process.execPath, [import.meta.filename], { cwd: root, detached: true, windowsHide: true, stdio: ['ignore', log, log] }).unref();
  console.log('Restarting in the background.');
}
try {
  if (!isPersonal()) throw new Error('IS_PERSONAL=false is the website, which has no helper. Remove it, or set it to true, to run on this PC.');
  const helper = await createHelper({ port, phonePort: port + 1, dataDir, onQuit: (again) => { if (again) startAgain(); process.exit(0); } });
  console.log(`Personal PDF Library is running at http://127.0.0.1:${helper.port}`);
  for (const s of ['SIGINT', 'SIGTERM', 'SIGBREAK']) process.on(s, async () => { await helper.close(); process.exit(0); });
} catch (e) {
  console.error(e.code === 'EADDRINUSE' ? `Port ${port} is already in use. Personal PDF Library may already be running.` : e);
  process.exit(1);
}
