// Tells a preview when it is about to come into view, so that nothing is loaded before then.
const watchers = new Map(), waiting = new WeakMap(); // One watcher for each scrolling area.
const AHEAD = '600px 0px'; // Far enough that ordinary scrolling doesn't catch up with it.

function watcher(root) {
  let w = watchers.get(root);
  if (!w) {
    w = new IntersectionObserver((seen) => { for (const e of seen) if (e.isIntersecting) { w.unobserve(e.target); waiting.get(e.target)?.(); } }, { root, rootMargin: AHEAD });
    w.left = 0; watchers.set(root, w);
  }
  return w;
}
/** Svelte action: calls ready once, when the element is within reach of the visible part of the list. */
export function near(el, ready) {
  // A card far away doesn't lay out what is inside it, so the card itself is watched.
  const target = el.closest('.card') ?? el, main = el.closest('main');
  const root = main && getComputedStyle(main).overflowY !== 'visible' ? main : null; // On a phone the whole page scrolls.
  const w = watcher(root);
  waiting.set(target, ready); w.observe(target); w.left++;
  return { destroy() { w.unobserve(target); waiting.delete(target); if (!--w.left) { w.disconnect(); watchers.delete(root); } } };
}
