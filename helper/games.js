// Looks for running programs by name. Only called while a job is waiting or running.
import { execFile } from 'node:child_process';

export function runningPrograms() {
  return new Promise((resolve) => {
    if (process.platform !== 'win32') return resolve([]);
    execFile('tasklist.exe', ['/fo', 'csv', '/nh'], { windowsHide: true, maxBuffer: 8 << 20 }, (err, out) => {
      if (err) return resolve([]);
      resolve([...new Set(out.split(/\r?\n/).map((l) => l.match(/^"([^"]+)"/)?.[1]).filter(Boolean))].sort((a, b) => a.localeCompare(b)));
    });
  });
}
export async function findGame(names) {
  if (!names.length) return null;
  const want = new Set(names.map((n) => n.trim().toLowerCase()).filter(Boolean).map((n) => (n.endsWith('.exe') ? n : n + '.exe')));
  return (await runningPrograms()).find((p) => want.has(p.toLowerCase())) ?? null;
}
