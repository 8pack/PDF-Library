// The PDFs that are open, each in a tab of its own. Every browser keeps its own tabs, also after it was closed.
import { app, go, plural } from './state.svelte.js';
import { cleanTabs, nextTo } from './tablist.js';

const KEY = 'ml-tabs', READY = 4; // How many PDFs that are not in view stay loaded, so that going back to one is instant.

class Tabs {
  list = $state((() => { try { return cleanTabs(JSON.parse(localStorage.getItem(KEY))); } catch { return []; } })());
  closed = $state.raw([]); // The last ones closed, to open again.
  /** What the viewer leaves behind for when its tab is shown again: { v, task, pdf, outline, spot, find } */
  parked = new Map(); hints = new Map();
  active = $derived(app.route.page === 'view' ? app.route.id : null);
  /** The tabs with their PDFs, as shown. */
  shown = $derived(this.list.map((t) => ({ ...t, m: app.byId.get(t.id) })).filter((t) => t.m).map((t) => ({ ...t, page: t.page ?? t.m.lastPage ?? 1 })));
  constructor() { $effect.root(() => { $effect(() => { const s = JSON.stringify(this.list); try { localStorage.setItem(KEY, s); } catch {} }); }); }
  of(id) { return this.list.find((t) => t.id === id); }
  /** Every way to a PDF ends here, so that it has a tab. */
  ensure(id) { if (!this.of(id)) this.list.push({ id }); }
  note(id, change) { const t = this.of(id); if (t) Object.assign(t, change); }

  show(id) {
    app.strayed = null;
    if (id !== this.active) this.#to('#/view/' + id);
  }
  #to(hash) { if (app.route.page === 'view') location.replace(hash); else go(hash); } // From one PDF to another, Back still leads to the library.
  /** Opens PDFs in tabs of their own without leaving the list. */
  aside(all, page, hint) {
    const ok = all.filter((m) => m.state === 'ok'), fresh = ok.filter((m) => !this.of(m.id));
    for (const m of ok) { this.ensure(m.id); if (page) this.note(m.id, { page }); if (hint) this.hints.set(m.id, hint); }
    if (!ok.length) app.say(app.stuck(all[0]));
    else if (ok.length < all.length) app.say(`${plural(all.length - ok.length, 'PDF')} couldn’t be opened, because the file is missing or its folder can’t be reached.`);
    else if (!fresh.length && !page) app.say(ok.length === 1 ? `“${ok[0].name}” is already open in a tab.` : 'These are already open in tabs.');
  }
  /** The arrows beside a PDF: another one in the same tab, or its own tab if it has one. */
  swap(id, to) {
    const t = this.of(id);
    if (t && !this.of(to)) Object.assign(t, { id: to, page: undefined, zoom: typeof t.zoom === 'string' ? t.zoom : undefined });
    this.#to('#/view/' + to);
  }
  move(id, to) { const from = this.list.findIndex((t) => t.id === id); if (from >= 0 && from !== to) this.list.splice(to, 0, ...this.list.splice(from, 1)); }

  close(ids) {
    const gone = new Set([ids].flat()), here = this.active, left = this.list.filter((t) => !gone.has(t.id));
    let next = here;
    if (gone.has(here)) { const at = this.list.findIndex((t) => t.id === here); next = nextTo(this.list.filter((t, i) => i === at || !gone.has(t.id)), here); }
    this.closed = [...this.closed, ...this.list.flatMap((t, at) => (gone.has(t.id) ? [{ ...$state.snapshot(t), at }] : []))].slice(-30);
    this.list = left;
    for (const id of gone) this.drop(id);
    if (next !== here) { app.strayed = null; this.#to(next ? '#/view/' + next : '#/'); }
  }
  others(id) { this.close(this.list.filter((t) => t.id !== id).map((t) => t.id)); }
  after(id) { return this.list.slice(this.list.findIndex((t) => t.id === id) + 1).map((t) => t.id); }
  canReopen = $derived(this.closed.some((t) => app.byId.has(t.id) && !this.of(t.id)));
  reopen() {
    const t = this.closed.findLast((x) => app.byId.has(x.id) && !this.of(x.id));
    if (!t) return;
    this.closed = this.closed.filter((x) => x !== t);
    const { at, ...tab } = t;
    this.list.splice(Math.min(at, this.list.length), 0, tab);
    this.show(t.id);
  }
  /** Lets go of tabs whose PDF is no longer in the library. */
  prune() { if (this.list.some((t) => !app.byId.has(t.id))) { for (const t of this.list) if (!app.byId.has(t.id)) this.drop(t.id); this.list = this.list.filter((t) => app.byId.has(t.id)); } }

  park(id, was) {
    if (!this.of(id)) return void was.task.destroy();
    this.parked.delete(id); this.parked.set(id, was);
    was.pdf.cleanup().catch(() => {}); // Not while something is still being drawn, which is fine.
    const loaded = [...this.parked].filter(([, p]) => p.task);
    for (const [, p] of loaded.slice(0, -READY)) { p.task.destroy(); p.task = p.pdf = null; }
  }
  /** Gives back what was left, without the PDF itself if the file has changed since. */
  take(id, v) {
    const p = this.parked.get(id);
    this.parked.delete(id);
    if (p?.task && p.v !== v) { p.task.destroy(); p.task = p.pdf = null; }
    return p ?? {};
  }
  drop(id) { this.parked.get(id)?.task?.destroy(); this.parked.delete(id); this.hints.delete(id); }
}
export const tabs = new Tabs();
