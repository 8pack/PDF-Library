const PAD = 32, EDGE = 2; // The space around a page, and how close to an edge counts as being there.
/** How large to draw a page. box: the area's width without its scrollbar, its full height, and the scrollbar's thickness. */
export function fitScale(zoom, page, box) {
  if (typeof zoom === 'number') return zoom;
  const hold = (s) => Math.min(3, Math.max(0.1, s));
  if (zoom === 'fit') return hold((box.width - PAD) / page.width);
  // A page wider than the area gets a sideways scrollbar, which takes some of the height.
  const s = hold((box.height - PAD) / page.height);
  return page.width * s > box.width - PAD ? hold((box.height - PAD - box.bar) / page.height) : s;
}
export const edges = (b) => ({ top: b.scrollTop <= EDGE, end: b.scrollTop + b.clientHeight >= b.scrollHeight - EDGE });
/** Where one press of an arrow goes: a scroll position, or null for the next or previous page. */
export function nextStop(b, from, d) {
  const last = Math.max(0, b.scrollHeight - b.clientHeight);
  if (d > 0 ? from >= last - EDGE : from <= EDGE) return null;
  return Math.min(last, Math.max(0, from + d * b.clientHeight * 0.85));
}
