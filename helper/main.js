// Starts the helper. Normally run by launch.js through the desktop shortcut.
import { createHelper, lowPriority } from './server.js';

lowPriority();
const port = Number(process.env.ML_PORT) || 4817;
try {
  const helper = await createHelper({ port, phonePort: port + 1, dataDir: process.env.ML_DATA || undefined, onQuit: () => process.exit(0) });
  console.log(`Personal PDF Library is running at http://127.0.0.1:${helper.port}`);
  for (const s of ['SIGINT', 'SIGTERM', 'SIGBREAK']) process.on(s, async () => { await helper.close(); process.exit(0); });
} catch (e) {
  console.error(e.code === 'EADDRINUSE' ? `Port ${port} is already in use. Personal PDF Library may already be running.` : e);
  process.exit(1);
}
