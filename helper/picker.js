// Opens the Windows folder window. A browser's own one never tells the page the full path.
import { execFile } from 'node:child_process';
import path from 'node:path';

/** pdf: choose a PDF instead of a folder. Resolves to the chosen path, or null if it was cancelled. Aborting the signal closes the window. */
export function pickFolder(signal, pdf = false) {
  return new Promise((resolve, reject) => {
    execFile('powershell.exe', ['-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-File', path.join(import.meta.dirname, 'pick-folder.ps1'), ...(pdf ? ['-Pdf'] : [])], { windowsHide: true, signal }, (err, out) => {
      if (signal?.aborted) return resolve(null);
      if (err) return reject(err);
      resolve(out.trim() ? Buffer.from(out.trim(), 'base64').toString('utf8') : null);
    });
  });
}
