// Plain helpers for the tabs.
const num = (n) => (Number.isInteger(n) && n > 0 ? n : undefined);
/** What was saved, without anything that isn't a tab. */
export function cleanTabs(saved) {
  const seen = new Set();
  return (Array.isArray(saved) ? saved : []).filter((t) => num(t?.id) && !seen.has(t.id) && seen.add(t.id)).map((t) => ({
    id: t.id, page: num(t.page), zoom: ['fit', 'height'].includes(t.zoom) || t.zoom > 0 ? t.zoom : undefined,
    side: typeof t.side === 'boolean' ? t.side : undefined, info: typeof t.info === 'boolean' ? t.info : undefined,
  }));
}
/** The id to go to once the tab of id is gone: the one after it, else the one before. */
export function nextTo(list, id) { const i = list.findIndex((t) => t.id === id); return (list[i + 1] ?? list[i - 1])?.id ?? null; }
