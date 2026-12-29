// Automatic backups: one for each day the helper runs, in data\backups, and a copy in a folder of your choice.
import fsp from 'node:fs/promises';
import path from 'node:path';

const KEEP = 14, OURS = /^Personal PDF Library \d{4}-\d\d-\d\d \d{4}\.json$/; // Nothing with another name is ever touched.
const two = (n) => String(n).padStart(2, '0');
const dayOf = (d) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
const nameFor = (d) => `Personal PDF Library ${dayOf(d)} ${two(d.getHours())}${two(d.getMinutes())}.json`;
const plain = ({ exportedAt, ...b }) => JSON.stringify(b);

export class Backups {
  constructor({ store, dir }) { Object.assign(this, { store, dir, doing: Promise.resolve(), done: '', error: null }); }
  /** Looks a moment after the start, and then every hour whether there is one for today. */
  start(wait = 20e3) {
    const look = () => { this.timer = setTimeout(look, 3600e3); this.timer.unref(); this.check().catch((e) => console.error('Backup failed:', e)); };
    this.timer = setTimeout(look, wait); this.timer.unref();
  }
  async stop() { clearTimeout(this.timer); this.closed = true; await this.doing.catch(() => {}); }

  async list(dir) { return (await fsp.readdir(dir).catch(() => [])).filter((n) => OURS.test(n)).sort(); }
  async info() {
    const s = this.store.settings(), last = (await this.list(this.dir)).at(-1), st = last && await fsp.stat(path.join(this.dir, last)).catch(() => null);
    return { on: s.autoBackup, folder: s.backupFolder, dir: this.dir, keep: KEEP, last: st ? Math.trunc(st.mtimeMs) : null, error: this.error };
  }
  check(at = new Date()) { return this.store.settings().autoBackup && this.done !== dayOf(at) ? this.run(at) : this.doing; }
  /** now: also when there is one for today. Nothing is written while nothing has changed. */
  run(at = new Date(), now = false) { return (this.doing = this.doing.catch(() => {}).then(() => this.closed ? undefined : this.make(at, now))); }

  async make(at, now) {
    let all = await this.list(this.dir), wrote = false;
    if (now || !all.some((n) => n.includes(dayOf(at)))) {
      const b = this.store.exportBackup(), old = all.length ? await fsp.readFile(path.join(this.dir, all.at(-1)), 'utf8').then((t) => plain(JSON.parse(t))).catch(() => '') : '';
      if (plain(b) !== old) { await this.put(this.dir, nameFor(at), JSON.stringify(b)); all = await this.list(this.dir); wrote = true; }
    }
    const folder = this.store.settings().backupFolder;
    this.error = null;
    if (folder && all.length) {
      const name = all.at(-1), text = await fsp.readFile(path.join(this.dir, name), 'utf8');
      try { if (await fsp.readFile(path.join(folder, name), 'utf8').catch(() => null) !== text) await this.put(folder, name, text); } catch (e) { this.error = e.code ?? 'failed'; }
    }
    if (!this.error) this.done = dayOf(at); // Otherwise it is tried again in an hour.
    return { wrote };
  }
  /** Under another name first, so that a copy that is cut off never looks like a whole one. The oldest go only once the new one is there. */
  async put(dir, name, text) {
    if (dir === this.dir) await fsp.mkdir(dir, { recursive: true }); // The other folder may be on a drive that is unplugged, so it is never made.
    const tmp = path.join(dir, name + '.part');
    try { await fsp.writeFile(tmp, text, { flush: true }); await fsp.rename(tmp, path.join(dir, name)); } catch (e) { await fsp.rm(tmp, { force: true }).catch(() => {}); throw e; }
    for (const old of (await this.list(dir)).slice(0, -KEEP)) await fsp.rm(path.join(dir, old), { force: true }).catch(() => {});
  }
}
