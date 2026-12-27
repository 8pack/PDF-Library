const PLAIN = 7; // Grey, as every new tag starts.
const fold = (s) => s.trim().slice(0, 60).replace(/[A-Z]/g, (c) => c.toLowerCase()); // The same rule the helper uses for names.
export const sameTag = (tags, name) => tags.find((t) => fold(t.name) === fold(name));
/** Finds or makes a tag. A new one gets the colour; one that exists keeps its own unless `recolour` is set. */
export async function saveTag(api, tags, { name, color = PLAIN, recolour = false }) {
  const had = new Set(tags.map((t) => t.id)), made = await api('POST', '/tags', { name });
  if ((had.has(made.id) && !recolour) || made.tags.find((t) => t.id === made.id)?.color === color) return made;
  return { id: made.id, tags: (await api('PATCH', '/tags/' + made.id, { color })).tags };
}
