import { PERSONAL } from './mode.js';
import { PLAIN } from '../../shared/find.js';
import { copyText } from './copy.js';
import { shows, sorters, unfinished } from './filter.js';
import { applyLook } from './looks.js';
import { small } from './screen.js';
import { sameTag, saveTag } from './tags.js';

/** True on another PC, which reaches the helper by its network address and may only look. The helper enforces this too. */
export const viewing = PERSONAL && !['127.0.0.1', 'localhost'].includes(location.hostname);
const MINE = 'ml-mine'; // Where another device keeps its own theme, sorting and so on.
const PHONE_VIEW = 'ml-phone-view';
const phoneView = () => { try { return localStorage.getItem(PHONE_VIEW) ?? 'small'; } catch { return 'small'; } };
const mine = () => { try { return JSON.parse(localStorage.getItem(MINE)) ?? {}; } catch { return {}; } };

/** The website's library, which lives in this browser. Null when there is a helper. */
const WINDOWS = typeof navigator !== 'undefined' && /Windows/.test(navigator.userAgent);
export const web = PERSONAL ? null : await import('../web/client.js');
const CLOSED = 'ml-closed'; // Which groups in the list are folded away. Each browser keeps its own.
const closedAt = () => { try { return new Set(JSON.parse(localStorage.getItem(CLOSED)) ?? []); } catch { return new Set(); } };
const DAY = 864e5, SAVED = 'pdf-backup'; // When a backup was last saved or put off, on the website.
const savedAt = () => { try { return Number(localStorage.getItem(SAVED)) || 0; } catch { return 0; } };

export async function api(method, path, body) {
  if (web) return web.request(method, path, body);
  let r;
  try { r = await fetch('/api' + path, { method, headers: body === undefined ? {} : { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) }); } catch { throw new Error(viewing ? 'The main PC isn’t answering.' : 'The helper isn’t answering. Open Personal PDF Library from its desktop shortcut.'); }
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 && path !== '/login') app.locked = true;
  if (!r.ok) throw Object.assign(new Error(j.error ?? 'Something went wrong.'), { status: r.status });
  return j;
}
/** What the button that shows a file's place is called. On the website that is a window of the browser's, wherever it runs. */
export const SHOW = !web || WINDOWS ? 'Show in Explorer' : 'Show in folder';
export const RESTART = 'This needs a restart first: Settings → Performance and backup → Restart the helper.';
/** For requests that a helper started before an update doesn't know yet. */
const helper = (path, body) => api('POST', path, body).catch((e) => { throw e.message === 'Not found.' ? new Error(RESTART) : e; });
export const plural = (n, one, many = one + 's') => `${n.toLocaleString()} ${n === 1 ? one : many}`;
export const go = (hash) => { location.hash = hash; };
export const openAt = (id, page) => go(`#/view/${id}${page ? '/' + page : ''}`);

class App {
  ready = $state(false); down = $state(false); restarting = $state(false); locked = $state(false);
  folders = $state.raw([]); tags = $state.raw([]); manuals = $state.raw([]);
  settings = $state.raw({}); status = $state.raw(null); phone = $state.raw({});
  route = $state.raw({ page: 'library' });
  waiting = $state(false); failed = $state(false); backupDue = $state(savedAt()); // Website only.
  offer = $state.raw(null); copying = $state.raw(null); // Website without remembered folders: { folder } or { dropped } for CopyDialog, and the copy being made.
  toast = $state.raw(null); dropped = $state.raw(null); asking = $state.raw(null); confirm = $state.raw(null); // confirm: { title, text, path, label, go } for ConfirmDialog. asking: PDFs about to go into Default or out of it.
  // Kept here so they are still in place after closing the viewer.
  q = $state(''); nav = $state('all'); tagFilter = $state.raw([]); picked = $state.raw(new Set()); sel = $state(null); anchor = null; hint = null; peek = false; multi = $state(false);
  how = $state.raw(PLAIN); tried = $state.raw({ q: '', how: PLAIN }); wrong = $state(''); // The search options, the last search that is known to work, and what is wrong with a regular expression.
  sought = $derived(this.how.regex && this.q.trim() ? this.tried : { q: this.q, how: this.how });
  findHow = PLAIN; // The options last used in an open PDF.
  list = []; inside = { key: '', list: [] }; // The ids in the library list as it was last shown, and what was found inside PDFs.
  place = null; trip = []; strayed = null; leaving = null; // Where the list was, the PDFs opened since, the one the arrows beside a PDF led to, and what notes the place down as the list closes.

  /** Website only: tags and product info that came with the Default PDFs. Read-only, and kept apart from the visitor's own. */
  fixed = $state.raw({ tags: [], manuals: {} });
  /** Those the visitor has no tag of the same name for. Where they do, that one stands in, so filtering finds both. */
  siteTags = $derived(this.fixed.tags.map((t, i) => ({ ...t, id: -1 - i })).filter((t) => !sameTag(this.tags, t.name)));
  allKnown = $derived(this.siteTags.length ? [...this.tags, ...this.siteTags].sort((a, b) => a.name.localeCompare(b.name)) : this.tags);
  tagById = $derived(new Map(this.allKnown.map((t) => [t.id, t])));
  /** Shows the website's product info in place of the visitor's. given: the fields it fills, which can't be changed here. */
  dress(m) { const given = this.fixed.info?.[m.id]; return given ? { ...m, ...given, given } : m; }
  fixedOn(m) { return (this.fixed.manuals[m.id] ?? []).map((n) => sameTag(this.allKnown, n)).filter(Boolean); }
  byId = $derived(new Map(this.manuals.map((m) => [m.id, m])));
  folderTags = $derived(new Map(this.folders.map((f) => [f.id, f.tags])));
  /** Folders the browser has to be given again before their PDFs can be opened. */
  cut = $derived(web ? this.folders.filter((f) => f.offline && f.kind === 'folder') : []);
  /** Tags and notes exist only in this browser, so ask for a backup now and then. */
  remind = $derived(!!web && Date.now() > this.backupDue && this.manuals.some((m) => m.tags.length || m.notes || ['brand', 'model', 'device'].some((k) => m[k] && !m.given?.[k]) || m.warranty || m.saved.length));
  /** The public Default folder, on the PC where it can be changed. */
  pub = $derived(web || viewing ? null : this.folders.find((f) => f.kind === 'default') ?? null);
  defaultId = $derived(this.folders.find((f) => f.kind === 'default')?.id);
  /** What was chosen for Default: { withDefault, hideDefault }. Only the website asks; elsewhere its PDFs are like any other. */
  choice = $derived(web ? this.settings : { withDefault: true, hideDefault: false });
  shows(m, key) { return shows(m, key, this.defaultId, this.choice); }
  /** Tags to filter by. Those that came with the website are only there while a PDF that has one can show up. */
  usable = $derived.by(() => {
    if (!this.siteTags.length) return this.allKnown;
    const key = this.nav === 'all' ? 'all' : this.defaultId, used = new Set(this.manuals.filter((m) => this.shows(m, key)).flatMap((m) => this.allTags(m).map((t) => t.id)));
    return this.allKnown.filter((t) => t.id > 0 || used.has(t.id) || this.tagFilter.includes(t.id));
  });
  isPublic(m) { return !!this.pub && m.folderIds.includes(this.pub.id); }
  fromFolders(m) { return [...new Set(m.folderIds.flatMap((f) => this.folderTags.get(f) ?? []))]; }
  allTags(m) { return [...new Set([...m.tags, ...this.fromFolders(m), ...this.fixedOn(m).map((t) => t.id)])].map((t) => this.tagById.get(t)).filter(Boolean); }

  say(msg, undo) { clearTimeout(this.timer); this.toast = { msg, undo }; this.timer = setTimeout(() => { this.toast = null; }, undo ? 10000 : 6000); }
  /** Runs something and shows what went wrong, if anything did. */
  async try(fn) { try { return await fn(); } catch (e) { this.say(e.message); } }

  async load() {
    const l = await api('GET', '/library');
    this.fixed = l.fixed ?? { tags: [], manuals: {} }; this.folders = l.folders; this.tags = l.tags; this.manuals = l.manuals.map((m) => this.dress(m)); this.status = l.status ?? null; this.phone = l.phone ?? {};
    if (viewing) Object.assign(l.settings, mine());
    if (!this.saving) { this.settings = l.settings; applyLook(l.settings.theme, l.settings.border); }
    this.ready = true; this.down = false;
    if (this.sel && !this.byId.has(this.sel)) this.sel = null;
  }
  refresh() { // Several changes in a row need only one reload, and a hidden page can wait.
    this.stale = true;
    if (document.hidden || this.refreshing) return;
    this.refreshing = setTimeout(async () => { this.stale = false; try { await this.load(); } catch { this.down = true; } finally { this.refreshing = null; if (this.stale) this.refresh(); } }, 120);
  }
  patch(got) { const m = got && this.dress(got); if (m) this.manuals = this.manuals.map((x) => (x.id === m.id ? m : x)); }
  /** Another device gets no live updates, so it looks again every minute and whenever its window is shown. */
  watch() {
    let timer;
    const look = async () => {
      clearTimeout(timer);
      if (!document.hidden && !this.locked) try { await this.load(); } catch (e) { this.down = !e.status; }
      timer = setTimeout(look, this.down ? 5000 : 60000);
    };
    look();
    document.addEventListener('visibilitychange', () => { if (!document.hidden) look(); });
  }
  async login(pin) { await api('POST', '/login', { pin }); await this.load(); this.locked = false; }
  connect() {
    if (viewing) return this.watch();
    if (web) return this.connectWeb();
    const client = Math.random().toString(36).slice(2);
    let es, retry = 1000;
    const start = () => {
      es = new EventSource(`/api/events?client=${client}&visible=${document.hidden ? 0 : 1}`);
      es.onopen = () => { retry = 1000; if (this.down || !this.ready) this.refresh(); };
      es.onerror = () => { es.close(); this.down = true; setTimeout(start, retry); retry = Math.min(retry * 2, 15000); };
      es.addEventListener('library', () => this.refresh());
      es.addEventListener('manual', (e) => { const m = JSON.parse(e.data); if (document.hidden) this.stale = true; else this.patch(m); });
      es.addEventListener('found', (e) => { const { n, folders } = JSON.parse(e.data); this.say(`Found ${plural(n, 'new PDF')} in ${folders.length === 1 ? `“${folders[0]}”` : plural(folders.length, 'folder')}.`); });
      es.addEventListener('status', (e) => { this.status = JSON.parse(e.data); });
    };
    start();
    document.addEventListener('visibilitychange', () => {
      api('POST', '/visible', { client, visible: !document.hidden }).catch(() => {});
      if (!document.hidden && this.stale) this.refresh();
    });
  }

  /** Swaps the helper for a new one, then reloads so that changes to the page show too. */
  async restart() {
    if (this.restarting) return;
    this.restarting = true;
    try {
      const { id } = await api('POST', '/restart', {}).catch((e) => { throw e.status === 404 ? new Error('This needs one last restart by hand: press Stop the helper, then open Personal PDF Library from its desktop shortcut.') : e; });
      for (const end = Date.now() + 20000; Date.now() < end;) {
        await new Promise((r) => setTimeout(r, 400));
        const now = await fetch('/api/health', { cache: 'no-store', signal: AbortSignal.timeout(2000) }).then((r) => r.json()).catch(() => null);
        if (now?.id && now.id !== id) return location.reload();
      }
      throw new Error('The helper didn’t come back. Open Personal PDF Library from its desktop shortcut.');
    } catch (e) { this.restarting = false; this.say(e.message); }
  }

  connectWeb() {
    web.listen((event, data) => {
      if (event === 'waiting') this.waiting = true;
      else if (event === 'failed') { this.waiting = false; this.failed = true; }
      else if (event === 'status') this.status = data;
      else if (event === 'manual') this.patch(data);
      else if (event === 'unread') this.say(data.n ? `${plural(data.n, 'file')} in “${data.folder}” couldn’t be read. If the folder is in iCloud, download it in Finder first, then add it again.` : `“${data.folder}” couldn’t be read. Remove it, then add it again.`);
      else if (event === 'copying') this.copying = data && 'id' in data ? data : null;
      else if (event === 'copied') {
        if (data.full) this.say(`There isn’t enough room in this browser to keep ${data.had ? 'the new PDFs of' : 'a copy of'} “${data.name}”. ${data.had ? 'Its earlier copy is still here.' : 'It works until you close this page.'}`);
        else this.say(`“${data.name}” is kept in this browser.${data.failed ? ` ${plural(data.failed, 'file')} couldn’t be copied. If the folder is in iCloud, download it in Finder first, then press Update from folder.` : ''}`);
      }
      else if (event === 'library' && this.ready) this.refresh();
    });
    this.load().then(() => { this.waiting = false; }, () => { this.failed = true; });
    const seen = () => { api('POST', '/visible', { visible: !document.hidden }).catch(() => {}); if (!document.hidden && this.stale) this.refresh(); };
    document.addEventListener('visibilitychange', seen);
    if (document.hidden) seen();
  }
  /** Website only: has the browser ask for a folder, then adds it. */
  async chooseFolder() { if (!web.remembers) { this.offer = {}; return true; } return this.try(async () => { const got = await web.pickFolder(); if (got) return this.addFolder(got); }); }
  /** What was picked last time in CopyDialog. */
  get keepCopy() { try { return localStorage.getItem('keep-copy') !== 'no'; } catch { return true; } }
  /** Goes on after CopyDialog. Must be called from its click, because it may open the browser's window. */
  takeOffer({ folder, dropped, keep }) {
    try { localStorage.setItem('keep-copy', keep ? 'yes' : 'no'); } catch {}
    return this.try(async () => {
      if (folder) return await this.joined(folder, web.reconnect(folder, keep), keep);
      for (const got of dropped ?? [await web.pickFolder()]) if (got) await this.addFolder({ ...got, keep });
    });
  }
  /** With a copy, only the copy speaks. It can be done before this is, and it may have to say that there was no room. */
  async joined(f, asked, copy) { if (await asked) { if (copy) web.persist(); else this.say(`“${f.name}” is connected again.`); await this.load(); } }
  /** Chooses a folder that has a copy once more, so that the copy gets what is new. Must be called from a click. */
  updateCopy(f) { return this.try(() => this.joined(f, web.reconnect(f), true)); }
  async setCopy(f, on) { return this.try(async () => { if ((await api('POST', `/folders/${f.id}/copy`, { on }))?.choose) this.offer = { folder: f }; else { if (on) web.persist(); await this.load(); } }); }
  async reconnect(folders = this.cut) {
    return this.try(async () => {
      if (!web.remembers) { // Only one window can open for each click.
        if (folders[0].copy) return await this.joined(folders[0], web.reconnect(folders[0]), true); // Its copy was cut off and carries on.
        this.offer = { folder: folders[0] };
        return;
      }
      let n = 0;
      for (const f of folders) if (await web.reconnect(f)) n++;
      await this.load();
      if (n < folders.length) this.say('Some folders are still not connected, so their PDFs can’t be opened yet. If one was moved, press Relocate next to it in Settings → Folders.');
    });
  }
  later(days) { this.backupDue = Date.now() + days * DAY; try { localStorage.setItem(SAVED, String(this.backupDue)); } catch {} }
  async exportBackup() {
    return this.try(async () => {
      web.saveFile(`Personal PDF Library backup ${new Date().toISOString().slice(0, 10)}.json`, new Blob([JSON.stringify(await api('GET', '/backup'))], { type: 'application/json' }));
      this.later(30);
    });
  }

  closed = $state.raw(closedAt());
  fold(key) {
    const s = new Set(this.closed);
    if (!s.delete(key)) s.add(key);
    this.closed = s;
    try { localStorage.setItem(CLOSED, JSON.stringify([...s])); } catch {}
  }
  /** A phone has little room, so it keeps a view of its own, apart from the one for a full-size window. */
  phoneView = $state(phoneView());
  ownView = $derived(small.current && (!!web || viewing));
  view = $derived(this.ownView ? this.phoneView : this.settings.view);
  setView(key) {
    if (!this.ownView) return this.set({ view: key });
    this.phoneView = key;
    try { localStorage.setItem(PHONE_VIEW, key); } catch {}
  }
  async set(patch) {
    this.settings = { ...this.settings, ...patch };
    if ('theme' in patch || 'border' in patch) applyLook(this.settings.theme, this.settings.border);
    if (viewing) { try { localStorage.setItem(MINE, JSON.stringify({ ...mine(), ...patch })); } catch {} return true; }
    this.saving = (this.saving ?? 0) + 1;
    try { const r = await api('PATCH', '/settings', patch); this.phone = r.phone ?? {}; if (this.saving === 1) this.settings = r.settings; return true; } catch (e) { this.say(e.message); this.refresh(); return false; } finally { this.saving--; }
  }
  update(id, patch) { return this.try(async () => this.patch(await api('PATCH', '/manuals/' + id, patch))); }
  favourite(ids, on) { this.manuals = this.manuals.map((m) => (ids.includes(m.id) ? { ...m, favourite: on } : m)); return this.try(() => api('POST', '/manuals/bulk', { ids, favourite: on })); }
  async tag(ids, change) { return this.try(async () => { const r = await api('POST', '/manuals/bulk', { ids, ...change }); this.tags = r.tags; const by = new Map(r.manuals.map((m) => [m.id, this.dress(m)])); this.manuals = this.manuals.map((m) => by.get(m.id) ?? m); return r; }); }
  /** Sets the device or brand on several PDFs. Undo gives each its own back. */
  async setField(all, field, to) {
    const ids = all.filter((i) => !this.byId.get(i)?.given?.[field]), what = field === 'brand' ? 'Brand' : 'Device';
    if (!ids.length) return this.say(`The ${field} of these PDFs comes with this website and can’t be changed.`);
    const old = Map.groupBy(ids.map((i) => this.byId.get(i)).filter((m) => m && m[field] !== to), (m) => m[field]), list = [...old.values()].flat().map((m) => m.id), n = list.length;
    if (!n || !(await this.tag(list, { [field]: to }))) return;
    if (this.byId.get(list[0])?.[field] !== to) return this.say(RESTART); // A helper from before this could set the brand.
    this.say(to ? `${what} set to “${to}” on ${plural(n, 'PDF')}` : `${what} cleared on ${plural(n, 'PDF')}`, async () => { for (const [was, some] of old) await this.tag(some.map((m) => m.id), { [field]: was }); });
  }
  /** Finds or makes a tag from { name, color, recolour } and returns its id. */
  makeTag(t) { return this.try(async () => { const like = sameTag(this.siteTags, t.name), r = await saveTag(api, this.tags, like && (t.color ?? 7) === 7 ? { ...t, color: like.color } : t); this.tags = r.tags; return r.id; }); }
  async tagNew(ids, t) { const id = await this.makeTag(t); if (id) return this.tag(ids, { add: [id] }); }
  async untag(ids, tagId) {
    const had = ids.filter((i) => this.byId.get(i)?.tags.includes(tagId)), name = this.tagById.get(tagId)?.name;
    if (await this.tag(had, { remove: [tagId] })) this.say(`Removed “${name}”`, () => this.tag(had, { add: [tagId] }));
  }
  // ---- saved searches
  /** The search as it stands, without a name. */
  get search() { const f = this.folders.find((x) => x.id === this.nav); return { q: this.q.trim(), how: this.how, place: f ? { folder: f.path } : Number.isInteger(this.nav) ? 'all' : this.nav, tags: this.tagFilter.map((t) => this.tagById.get(t)?.name).filter(Boolean) }; }
  same(a, b) { const key = (s) => JSON.stringify([s.q, s.q ? [s.how.case, s.how.word, s.how.regex] : 0, s.place.folder ?? s.place, [...s.tags].sort()]); return key(a) === key(b); }
  async saveSearch(name) {
    name = name.trim();
    const all = this.settings.searches ?? [], old = all.find((s) => s.name.toLowerCase() === name.toLowerCase()), s = { ...this.search, name, id: old?.id ?? Math.random().toString(36).slice(2) };
    if (!(await this.set({ searches: old ? all.map((x) => (x === old ? s : x)) : [...all, s] }))) return;
    if (!this.settings.searches?.length) return this.say(RESTART);
    this.say(old ? `“${name}” updated.` : `“${name}” is in the sidebar under Saved searches.`);
  }
  async dropSearch(s) { const all = this.settings.searches; if (await this.set({ searches: all.filter((x) => x.id !== s.id) })) this.say(`Removed “${s.name}”`, () => this.set({ searches: all })); }
  useSearch(s) {
    const f = s.place.folder && this.folders.find((x) => x.path.toLowerCase() === s.place.folder.toLowerCase()), tags = s.tags.map((n) => sameTag(this.allKnown, n)?.id);
    this.q = s.q; this.how = s.how; this.nav = f ? f.id : s.place.folder || s.place === 'gone' ? 'all' : s.place; this.tagFilter = tags.filter(Boolean);
    if ((s.place.folder && !f) || s.place === 'gone') this.say('Its folder is no longer in the library, so this looks everywhere.'); else if (tags.includes(undefined)) this.say('One of its tags no longer exists, so it was left out.');
  }
  // ---- warranties that end within a month, until they are put away
  put = $state.raw((() => { try { return JSON.parse(localStorage.getItem('ml-warranty')) ?? []; } catch { return []; } })());
  ending = $derived.by(() => { const now = Date.now(); return this.manuals.filter((m) => { const d = m.warranty && (Date.parse(m.warranty + 'T23:59:59') - now) / DAY; return d && d >= 0 && d <= 30 && !this.put.includes(m.id + ':' + m.warranty); }).sort((a, b) => (a.warranty < b.warranty ? -1 : 1)); });
  putAway() { this.put = [...this.put, ...this.ending.map((m) => m.id + ':' + m.warranty)].slice(-200); try { localStorage.setItem('ml-warranty', JSON.stringify(this.put)); } catch {} }
  // ---- PDFs that were started, until they are finished or taken out of the row
  finished = $state.raw((() => { try { return JSON.parse(localStorage.getItem('ml-finished')) ?? []; } catch { return []; } })());
  reading = $derived(this.manuals.filter((m) => unfinished(m) && m.state === 'ok' && this.shows(m, 'recent') && !this.finished.includes(m.id + ':' + m.openedAt)).sort(sorters.recent).slice(0, 12));
  doneReading(m) { this.finished = [...this.finished, m.id + ':' + m.openedAt].slice(-300); try { localStorage.setItem('ml-finished', JSON.stringify(this.finished)); } catch {} }
  // ---- links to the PDFs that came with the website. Each visitor's library has numbers of its own, so they go by the place in Default.
  inDefault(m) { const root = this.folders.find((f) => f.kind === 'default')?.path + '/'; return web ? [m.path, ...(m.copies ?? [])].find((p) => p.startsWith(root))?.slice(root.length) : undefined; }
  copyLink(m, page) {
    return this.try(async () => {
      await copyText(`${location.origin}${location.pathname}#/default/${this.inDefault(m).split('/').map(encodeURIComponent).join('/')}${page > 1 ? '/' + page : ''}`);
      this.say(`Link copied. It opens this PDF${page > 1 ? ` at page ${page}` : ''} for anyone.`);
    });
  }
  openShared({ path, at }) {
    const same = (fn) => this.manuals.find((m) => { const p = this.inDefault(m); return p !== undefined && fn(p) === fn(path); }), m = same((p) => p) ?? same((p) => p.toLowerCase());
    if (!m) this.say('The PDF this link was for is no longer on this website.');
    location.replace(m ? `#/view/${m.id}${at ? '/' + at : ''}` : '#/');
  }
  // ---- the guide, which opens by itself on someone's first visit to the website
  guide = $state(false);
  greet() { let seen = true; try { seen = !!localStorage.getItem('ml-guide'); } catch {} if (web && !seen && !this.folders.some((f) => f.kind === 'folder')) this.guide = true; }
  closeGuide() { this.guide = false; try { localStorage.setItem('ml-guide', '1'); } catch {} }
  toggleFilter(id) { this.tagFilter = this.tagFilter.includes(id) ? this.tagFilter.filter((t) => t !== id) : [...this.tagFilter, id]; }
  /** Why a PDF can't be opened right now, if it can't. */
  stuck(m) {
    if (m.state === 'offline') return (web ? `Connect the folder “${m.folder}” again to open this PDF.` : `“${m.folder}” can’t be reached. Plug its drive in, or if the folder was moved, relocate it in Settings → Folders.`);
    if (m.state === 'missing') return 'This file is missing. If you moved it, right-click it and choose Relocate.';
  }
  open(m, page) {
    const why = this.stuck(m);
    if (why) return this.say(why);
    openAt(m.id, page);
  }
  /** The website's way to show where something is, as far as a browser goes. */
  async whereIs(from, what, path) {
    const { handle, why } = await api('GET', from);
    if (handle) { this.say(`This window shows where “${what}” is. Websites can’t open ${WINDOWS ? 'Explorer' : 'your file manager'} itself. Close the window when you’re done.`); return web.showPlace(handle); }
    this.say(why === 'default' ? `“${what}” came with this website, so it isn’t in a folder on this device.` : why === 'inbox' ? `“${what}” is kept inside this browser, so it isn’t in a folder yet. Add the folder it came from to see it there.`
      : why === 'browser' ? `This browser doesn’t let websites show a folder. It is at “${path}”. Chrome and Edge on a computer can show it.` : `“${what}” can’t be found. Connect its folder again, or press Rescan in Settings → Folders.`);
  }
  revealFolder(path) { if (web) return this.try(() => this.whereIs('/place?path=' + encodeURIComponent(path), path.split('/').at(-1), path)); return this.try(() => helper('/reveal-folder', { path })); }
  reveal(m) { if (web) return this.try(() => this.whereIs(`/manuals/${m.id}/place`, m.name, m.path)); return this.try(() => api('POST', `/manuals/${m.id}/reveal`)); }
  async rescan(folder) {
    return this.try(async () => {
      this.say(folder ? `Checking “${folder.name}”…` : 'Checking your folders…');
      const r = [await api('POST', folder ? `/folders/${folder.id}/rescan` : '/rescan')].flat().filter(Boolean), sum = (k) => r.reduce((n, x) => n + x[k], 0);
      const bits = [[sum('added'), 'new'], [sum('updated'), 'changed'], [sum('missing'), 'missing'], [sum('unreadable'), 'couldn’t be read']].filter(([n]) => n).map(([n, w]) => `${n} ${w}`);
      const off = r.filter((x) => x.offline).map((x) => x.folder);
      this.say((bits.length ? bits.join(', ') : 'Nothing has changed') + (off.length ? `. Can’t reach ${off.join(', ')}, so its details are kept as they were` : '') + '.');
    });
  }
  /** what: a path for the helper, or what the browser's folder window returned. */
  async addFolder(what) { return this.try(async () => { web?.persist(); const r = await api('POST', '/folders', web ? what : { path: what }); this.say('Folder added. Its PDFs appear as they are found.'); this.refresh(); return r; }); }
  /** Asks where a folder is now. Must be called from a click. */
  relocateFolder(f) {
    return this.try(async () => {
      const done = async (name) => { await this.load(); this.say(`“${name}” is connected again. Its PDFs are being checked.`); };
      if (web) { if (await web.relocate(f)) await done(f.name); return; }
      const { path } = await helper('/pick-folder', {});
      if (!path) return;
      const r = await helper(`/folders/${f.id}/relocate`, { path });
      if (!r.unsure) return done(r.name);
      this.confirm = { title: `Use this folder for “${f.name}”?`, path: r.path, text: 'None of its PDFs are in the same place there. Any that were renamed or moved around are still recognised, and the rest show as missing.', label: 'Use this folder', go: async () => done((await helper(`/folders/${f.id}/relocate`, { path, sure: true })).name) };
    });
  }
  /** Asks where a missing PDF is now. Must be called from a click. */
  relocate(m) {
    if (web) return this.chooseFolder(); // A browser only gives folders. The PDF is recognised in it.
    return this.try(async () => {
      const { path } = await helper('/pick-pdf', {});
      if (!path) return;
      const r = await helper(`/manuals/${m.id}/relocate`, { path });
      if (r.outside) { this.confirm = { title: `Add the folder “${m.name}” is in?`, path: r.outside, text: 'It isn’t in your library yet. Adding it brings this PDF back with its tags and notes, and adds any other PDFs in that folder and its subfolders.', label: 'Add folder', go: () => this.addFolder(r.outside) }; return; }
      await this.load();
      this.say(r.copied ? `“${m.name}” is back in Default.` : `“${m.name}” found in ${r.folder}.`);
    });
  }
  /** PC only: puts manuals in the public Default folder, or takes them out. */
  setDefault(ids, on) {
    return this.try(async () => {
      const r = await api('POST', '/manuals/default', { ids, on }), n = r.done.length, name = n === 1 && this.byId.get(r.done[0])?.name, what = name ? `“${name}”` : plural(n, 'PDF');
      await this.load();
      if (!on) this.picked = new Set();
      if (r.failed.length) return this.say(`${n ? `${what} done. ` : ''}“${r.failed[0].name}”${r.failed.length > 1 ? ` and ${r.failed.length - 1} more` : ''} couldn’t be ${on ? 'added' : 'removed'}: ${r.failed[0].error}`);
      this.say(on ? `${what} added to Default. To make ${n === 1 ? 'it' : 'them'} public, open Default and press Commit to website.` : `${what} removed from Default.${r.kept.length < n ? (n === 1 ? ' No original could be found, so your library has no copy to open.' : ` ${n - r.kept.length} of them had no original that could be found.`) : ''}`, !on && r.kept.length === n ? () => this.setDefault(r.kept, true) : undefined);
    });
  }
  /** PC only: uploads PDFs into the Default folder. */
  async addToDefault(files) {
    let n = 0, wrong;
    for (const f of files) try { this.say(`Adding “${f.name}”…`); await this.send('/default', f); n++; } catch (e) { wrong = e.message; }
    await this.try(() => this.load());
    this.say(wrong ?? `${plural(n, 'PDF')} added to Default. Press Commit to website to make ${n === 1 ? 'it' : 'them'} public.`);
  }
  async send(to, file) {
    if (web) return api('POST', to, { file });
    const r = await fetch(`/api${to}?name=` + encodeURIComponent(file.name), { method: 'POST', headers: { 'Content-Type': 'application/pdf' }, body: file }), j = await r.json();
    if (!r.ok) throw new Error(j.error);
    return j;
  }
  async drop(files) {
    const pdfs = [...files].filter((f) => /\.pdf$/i.test(f.name));
    if (!pdfs.length) return this.say('Only PDF files can be dropped here.');
    const added = [];
    let had = 0, last, wrong;
    for (const f of pdfs) {
      this.say(`Adding “${f.name}”…`);
      try {
        const j = await this.send('/inbox', f);
        last = j.id; if (j.existing) had++; else added.push(f.name.replace(/\.pdf$/i, ''));
      } catch (e) { wrong = e.message; }
    }
    await this.try(() => this.load());
    if (last) { this.q = ''; this.nav = 'all'; this.tagFilter = []; this.sel = last; this.picked = new Set([last]); go('#/'); }
    this.toast = null;
    if (added.length) { web?.persist(); this.dropped = added; }
    if (wrong) this.say(wrong); else if (had) this.say(had === 1 && !added.length ? 'That PDF is already in your library.' : `${had} already in your library.`);
  }
}
export const app = new App();
