const EDGE = 2; // how close to an edge counts as being there.
/** How large to draw a page. box: the area's width without its scrollbar, its full height, the scrollbar's thickness, and the space around the page. */
export function fitScale(zoom, page, { pad: PAD = 32, ...box }) {
  if (typeof zoom === 'number') return zoom;
  const hold = (s) => Math.min(3, Math.max(0.1, s));
  if (zoom === 'fit') return hold((box.width - PAD) / page.width);
  // A page wider than the area gets a sideways scrollbar, which takes some of the height.
  const s = hold((box.height - PAD) / page.height);
  if (box.whole) return Math.min(s, hold((box.width - PAD) / page.width)); // Two pages: both in view.
  return page.width * s > box.width - PAD ? hold((box.height - PAD - box.bar) / page.height) : s;
}
/** The pages that are side by side with page n, as in an open book: the first page is on its own. */
export function spread(n, total) { if (n === 1) return [1]; const a = n - (n % 2); return a + 1 > total ? [a] : [a, a + 1]; }
/** The page to go to from page n, one step on (1) or back (-1). */
export function beyond(two, n, total, d) {
  if (!two) return n + d;
  const now = spread(n, total), to = d > 0 ? now.at(-1) + 1 : now[0] - 1;
  return to < 1 || to > total ? n : spread(to, total)[0];
}
export const edges = (b) => ({ top: b.scrollTop <= EDGE, end: b.scrollTop + b.clientHeight >= b.scrollHeight - EDGE });
/** Where one press of an arrow goes: a scroll position, or null for the next or previous page. */
export function nextStop(b, from, d) {
  const last = Math.max(0, b.scrollHeight - b.clientHeight);
  if (d > 0 ? from >= last - EDGE : from <= EDGE) return null;
  return Math.min(last, Math.max(0, from + d * b.clientHeight * 0.85));
}
/** What a finger's sweep asks for: 1 for the next page, -1 for the one before, 0 for neither. left and right: whether the page was already at that side. */
export function swipe({ x, dx, dy, ms, width, left, right }) {
  if (Math.abs(dx) < 50 || Math.abs(dx) < 2 * Math.abs(dy) || ms > 700 || x < 20 || x > width - 20) return 0; // The very edges belong to the phone's own back gesture.
  return dx < 0 ? (right ? 1 : 0) : left ? -1 : 0;
}
/** Where a link sits on the drawn page. PDFs measure from the bottom left, and the page may be turned. */
export function linkBox(viewport, [x1, y1, x2, y2]) {
  const [a, b] = viewport.convertToViewportPoint(x1, y1), [c, d] = viewport.convertToViewportPoint(x2, y2);
  return { x: Math.min(a, c), y: Math.min(b, d), w: Math.abs(c - a), h: Math.abs(d - b) };
}
/**
 * The place in the contents that a page belongs to: at, the last entry that starts on or before it, and above, the chapters that one is part of.
 * chosen: an entry the person picked. It counts while its own page is shown, as several can start on one page.
 */
export function chapterAt(outline, page, chosen = -1) {
  let at = outline[chosen]?.page === page ? chosen : -1;
  if (at < 0) outline.forEach((o, i) => { if (o.page <= page && (at < 0 || o.page >= outline[at].page)) at = i; });
  const above = new Set();
  for (let i = at - 1, d = outline[at]?.depth ?? 0; i >= 0 && d > 0; i--) if (outline[i].depth < d) { above.add(i); d = outline[i].depth; }
  return { at, above };
}
/** How to scroll: smoothly, unless the person asked their device for less motion. */
export const calm = () => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth');
let stopGlide = null;
/**
 * Scrolls box until el is `gap` below its top, in the time the side panels take to open. Cards get their real height only once
 * they come into view, so the distance is measured again on every frame.
 */
export function glide(box, el, gap = 0, ms = 250) {
  stopGlide?.();
  const left = (t) => (1 - t) ** 3, off = () => el.getBoundingClientRect().top - box.getBoundingClientRect().top - gap;
  const quick = matchMedia('(prefers-reduced-motion: reduce)').matches, start = performance.now(), stops = ['wheel', 'pointerdown', 'keydown'];
  let was = 1, still = 0, frame;
  const stop = stopGlide = () => { cancelAnimationFrame(frame); for (const s of stops) removeEventListener(s, stop, true); if (stopGlide === stop) stopGlide = null; };
  for (const s of stops) addEventListener(s, stop, true); // The person takes over.
  const step = (now) => {
    if (!el.isConnected) return stop();
    const t = quick ? 1 : Math.min(1, Math.max(0, (now - start) / ms)), to = left(t);
    if (was > 0) box.scrollTop += off() * (1 - to / was); else { if (Math.abs(off()) > 1) box.scrollTop += off(); still++; }
    was = to;
    if (still > 8) stop(); else frame = requestAnimationFrame(step);
  };
  frame = requestAnimationFrame(step);
}

/** How much larger one turn of the wheel with Ctrl makes a page: a notch of a mouse is one press of +, a touchpad's pinch comes in small steps. */
export function growth({ deltaY, deltaMode = 0, wheelDeltaY = 0 }) {
  if (!deltaY) return 1;
  const notches = deltaMode ? Math.sign(deltaY) : wheelDeltaY && wheelDeltaY % 120 === 0 ? -wheelDeltaY / 120 : 0;
  return notches ? 1.2 ** -Math.max(-3, Math.min(3, notches)) : Math.exp(-Math.max(-50, Math.min(50, deltaY)) / 100);
}
