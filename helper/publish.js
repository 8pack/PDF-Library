// Puts changes to the Default folder on the website: commits its PDFs, and nothing else, then pushes to GitHub, which makes Vercel update the site.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fail } from '../shared/routes.js';

const PDFS = ':(glob,icase)**/*.pdf', BRANCH = 'main', LIVE = `refs/remotes/origin/${BRANCH}`;
const LIMIT = 100 * 1024 * 1024; // GitHub refuses larger files.
const stop = (message, status = 409) => fail(status, message);

/** Git's installer can leave it off the list of programs that Windows finds by name, so look where it is usually installed too. */
export function findGit(env = process.env) {
  const places = [...(env.PATH ?? env.Path ?? '').split(path.delimiter), ...[env.ProgramFiles, env.ProgramW6432, env['ProgramFiles(x86)'], env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, 'Programs')].filter(Boolean).map((p) => path.join(p, 'Git', 'cmd'))];
  return places.filter(Boolean).map((p) => path.join(p, process.platform === 'win32' ? 'git.exe' : 'git')).find((f) => fs.existsSync(f)) ?? null;
}

export class Publisher {
  constructor(dir) { this.dir = dir; this.busy = false; }

  git(args, timeout = 30000) {
    const exe = findGit();
    if (!exe) return Promise.reject(Object.assign(new Error('Git was not found'), { code: 'ENOENT' }));
    const env = { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_OPTIONAL_LOCKS: '0' };
    for (const k of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE']) delete env[k];
    return new Promise((resolve, reject) => {
      const p = execFile(exe, args, { cwd: this.dir, env, timeout, windowsHide: true, maxBuffer: 32 << 20 }, (e, out, err) => (e ? reject(Object.assign(e, { said: String(err) })) : resolve(out)));
      p.stdin?.end();
    });
  }

  /** What the website doesn't have yet, and why it can't be sent, if it can't. */
  async changes() {
    const none = { added: [], changed: [], removed: [], unsent: false, blocked: null };
    let prefix;
    try { prefix = (await this.git(['rev-parse', '--show-prefix'])).trim(); } catch (e) { return { ...none, blocked: e.code === 'ENOENT' ? 'Git can’t be found on this PC. Install it from git-scm.com, then try again.' : 'This copy of the project isn’t connected to GitHub.' }; }
    if (!prefix) return { ...none, blocked: 'The Default folder isn’t inside the project.' };
    const out = { ...none, added: [], changed: [], removed: [] };
    // Compared with the last commit, whether or not the files have been staged.
    const parts = (await this.git(['status', '--porcelain=v1', '-z', '--no-renames', '--untracked-files=all', '--', PDFS])).split('\0').filter(Boolean);
    for (const p of parts) {
      const code = p.slice(0, 2), name = p.slice(3).slice(prefix.length), here = fs.existsSync(path.join(this.dir, name));
      if (!here && code[0] === 'A') continue; // Staged, then deleted: the website never had it.
      (!here ? out.removed : /[?A]/.test(code) ? out.added : out.changed).push(name);
    }
    const branch = (await this.git(['branch', '--show-current'])).trim();
    if (branch !== BRANCH) return { ...out, blocked: `The website is built from the “${BRANCH}” branch, but this project is on ${branch ? `“${branch}”` : 'no branch'}.` };
    if (!(await this.git(['rev-parse', '--verify', '-q', LIVE]).catch(() => ''))) return { ...out, blocked: 'This copy of the project isn’t connected to GitHub.' };
    // Commits that were made but not sent. Ones made here can be sent again; anything else isn't this button's to publish.
    const waiting = Number(await this.git(['rev-list', '--count', `${LIVE}..HEAD`]));
    if (waiting) {
      const files = (await this.git(['log', '-m', '--format=', '--name-only', '-z', `${LIVE}..HEAD`])).split('\0').map((f) => f.trim()).filter(Boolean);
      if (!files.length || files.some((f) => !f.startsWith(prefix) || !/\.pdf$/i.test(f))) return { ...out, blocked: 'The project has other commits that aren’t on GitHub yet. Push those first, so this button sends only PDFs.' };
      out.unsent = true;
    }
    return out;
  }

  async publish() {
    if (this.busy) throw stop('The website is already being updated.');
    this.busy = true;
    try {
      const { blocked } = await this.changes();
      if (blocked) throw stop(blocked);
      try { await this.git(['fetch', '--quiet', 'origin', `+refs/heads/${BRANCH}:${LIVE}`], 60000); } catch (e) { console.error('Fetch failed:', e.said ?? e); throw stop('GitHub can’t be reached, so nothing was changed. Check your internet connection and GitHub sign-in, then try again.', 502); }
      const c = await this.changes(), n = c.added.length + c.changed.length + c.removed.length;
      if (c.blocked) throw stop(c.blocked);
      if (!n && !c.unsent) throw stop('The website already has these PDFs.');
      if (!(await this.git(['merge-base', '--is-ancestor', LIVE, 'HEAD']).then(() => true, () => false))) throw stop('GitHub has newer changes than this PC. Pull them first, then try again.');
      const big = [...c.added, ...c.changed].find((f) => fs.statSync(path.join(this.dir, f)).size > LIMIT);
      if (big) throw stop(`GitHub doesn’t accept files over 100 MB. Take “${big}” out of the Default folder first.`, 413);
      if (n) {
        try {
          await this.git(['add', '-A', '--', PDFS], 120000);
          await this.git(['commit', '--quiet', '--only', '-m', message(c), '--', PDFS], 120000);
        } catch (e) { console.error('Commit failed:', e.said ?? e); throw stop('Git couldn’t save the change. Nothing was sent to the website.', 500); }
      }
      try { await this.git(['push', '--quiet', 'origin', `HEAD:refs/heads/${BRANCH}`], 15 * 60000); } catch (e) { console.error('Push failed:', e.said ?? e); throw stop('The change is saved on this PC but didn’t reach GitHub. Check your internet connection and GitHub sign-in, then press Commit to website again.', 502); }
      return { added: c.added.length, changed: c.changed.length, removed: c.removed.length };
    } finally { this.busy = false; }
  }
}

/** The first line sums it up and the rest names every PDF. */
export function message({ added, changed, removed }) {
  const all = [['Add', added], ['Update', changed], ['Remove', removed]].filter(([, l]) => l.length);
  const only = all.length === 1 && all[0][1].length === 1;
  const title = only ? `${all[0][0]} ${all[0][1][0]} ${{ Add: 'to', Update: 'in', Remove: 'from' }[all[0][0]]} the Default PDFs` : `Update the Default PDFs: ${all.map(([w, l]) => `${w.toLowerCase()} ${l.length}`).join(', ')}`;
  return only ? title : `${title}\n\n${all.flatMap(([w, l]) => l.map((f) => `${w} ${f}`)).join('\n')}`;
}
