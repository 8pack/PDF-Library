// What the library list shows, in order. The viewer uses it too, to know which PDF is next.
import { byWarranty, groupBy, matcher, sorters, warning } from './filter.js';
import { groupByFolder, nest, visible } from './folders.js';

export const passes = (app, m, tags) => app.shows(m, app.nav) && app.tagFilter.every((t) => tags.some((x) => x.id === t));
/** The PDFs that pass the chosen folder, tags and search, sorted. */
export function listed(app) {
  const match = matcher(app.sought.q, app.sought.how), out = [];
  for (const m of app.manuals) { const tags = app.allTags(m); if (passes(app, m, tags) && match(m, tags)) out.push({ ...m, all: tags, warn: warning(m) }); }
  return out.sort(sorters[['recent', 'warranty'].includes(app.nav) ? app.nav : app.settings.sort] ?? sorters.name);
}
/** Those PDFs under their headings, as a tree. */
export function grouped(app, items) {
  if (app.nav === 'warranty') return nest(byWarranty(items));
  const s = app.settings, by = s.group ? 'device' : 'brand';
  return nest(s.folders ? groupByFolder(items, app.folders, app.nav) : s.group || s.brands ? groupBy(items, by).map((g) => ({ ...g, key: `${by}:${g.title}` })) : [{ key: '', title: '', items }]);
}
/** The ids in the order they are shown, for when the list itself hasn't been open yet. */
export const inOrder = (app) => visible(grouped(app, listed(app)), app.q.trim() ? new Set() : app.closed).map((m) => m.id);
/** The nearest PDF before (-1) or after (1) id in list that can be opened. */
export function beside(list, id, d, usable) {
  const at = list.indexOf(id);
  if (at < 0) return null;
  for (let i = at + d; i >= 0 && i < list.length; i += d) if (usable(list[i])) return list[i];
  return null;
}
