// Saved searches: what was typed, and which folder and tags were chosen. Folders go by path and tags by name, so that a backup still fits elsewhere.
const PLACES = ['all', 'fav', 'recent', 'warranty'], str = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
/** Leaves only what a saved search may hold. */
export function cleanSearches(list) {
  const seen = new Set();
  return (Array.isArray(list) ? list : []).slice(0, 100).flatMap((s) => {
    const id = str(s?.id, 40), name = str(s?.name, 80).trim();
    if (!id || !name || seen.has(id)) return [];
    seen.add(id);
    const place = PLACES.includes(s.place) ? s.place : str(s.place?.folder, 2000) ? { folder: str(s.place.folder, 2000) } : 'all';
    return [{ id, name, q: str(s.q, 500), how: { case: !!s.how?.case, word: !!s.how?.word, regex: !!s.how?.regex }, place, tags: (Array.isArray(s.tags) ? s.tags : []).map((t) => str(t, 60)).filter(Boolean).slice(0, 30) }];
  });
}
