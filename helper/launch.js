// What the desktop shortcut runs: starts the helper if needed, then opens the app window.
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const port = Number(process.env.ML_PORT) || 4817, home = `http://127.0.0.1:${port}/`, root = path.join(import.meta.dirname, '..'), data = process.env.ML_DATA || path.join(root, 'data');
const running = async () => { try { return (await (await fetch(home + 'api/health', { signal: AbortSignal.timeout(1000) })).json()).app === 'manual-library'; } catch { return false; } };

if (!(await running())) {
  fs.mkdirSync(data, { recursive: true });
  const log = fs.openSync(path.join(data, 'helper.log'), 'w');
  spawn(process.execPath, [path.join(import.meta.dirname, 'main.js')], { cwd: root, detached: true, windowsHide: true, stdio: ['ignore', log, log] }).unref();
  for (let i = 0; i < 60 && !(await running()); i++) await new Promise((r) => setTimeout(r, 250));
}
if (!(await running())) { console.error('The helper did not start. See data\\helper.log.'); process.exit(1); }
if (!process.env.ML_NO_WINDOW) openWindow();

function openWindow() {
  // Chrome or Edge can show the page in its own window. Use the default browser when it is one of them.
  const env = process.env, at = (...p) => p.filter((x) => x && fs.existsSync(x))[0];
  const chrome = at(`${env.ProgramFiles}\\Google\\Chrome\\Application\\chrome.exe`, `${env['ProgramFiles(x86)']}\\Google\\Chrome\\Application\\chrome.exe`, `${env.LOCALAPPDATA}\\Google\\Chrome\\Application\\chrome.exe`);
  const edge = at(`${env['ProgramFiles(x86)']}\\Microsoft\\Edge\\Application\\msedge.exe`, `${env.ProgramFiles}\\Microsoft\\Edge\\Application\\msedge.exe`);
  let usual = '';
  try { usual = execFileSync('reg', ['query', 'HKCU\\Software\\Microsoft\\Windows\\Shell\\Associations\\UrlAssociations\\http\\UserChoice', '/v', 'ProgId'], { encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }); } catch {}
  const exe = /Chrome/i.test(usual) ? chrome ?? edge : edge ?? chrome;
  const child = exe ? spawn(exe, [`--app=${home}`], { detached: true, stdio: 'ignore' }) : spawn('explorer.exe', [home], { detached: true, stdio: 'ignore' });
  child.unref();
}
