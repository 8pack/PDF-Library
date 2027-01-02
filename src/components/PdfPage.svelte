<script>
  // Shows one page, or two beside each other as in an open book.
  import { onDestroy, tick, untrack } from 'svelte';
  import { beyond, calm, edges, growth, nextStop, spread, swipe } from '../lib/page.js';
  import { small } from '../lib/screen.js';
  import Sheet from './Sheet.svelte';
  let { pdf, page, two = false, zoom = 'fit', angle = () => 0, marks = () => [], dark = false, find = null, aim = null, start = null, onwhere, onpage, onsee, onzoom, onscale, onedges, onmark, onaimed } = $props();
  let box, sheet = $state(), width = $state(0), full = $state(0), sizes = $state(0);
  const pages = $derived(two ? spread(page, pdf.numPages) : [page]), key = $derived(pages.join());
  const past = (d) => beyond(two, page, pdf.numPages, d);
  const room = $derived.by(() => { // Only Fit height needs drawing again when the height changes.
    const pad = small.current ? 16 : 32, n = pages.length;
    return { zoom, pad, whole: n > 1, width: width && (n > 1 ? (width - pad - 4) / 2 + pad : width), height: zoom === 'height' ? full : 0, bar: untrack(() => box?.offsetWidth ?? 0) - width };
  });
  let waiting = new Set();
  $effect(() => { void room; for (const n of key.split(',')) { void angle(+n); waiting.add(+n); } return () => waiting.clear(); });
  /** Once all that is in view has been drawn at its new size. */
  async function ondraw(scale, n) {
    waiting.delete(n); sizes++;
    if (waiting.size) return;
    drawnAt = scale;
    if (pinched) await settle(scale);
    if (land) { const to = land; land = null; await tick(); if (to === 'bottom') box.scrollTop = box.scrollHeight; else if (to.y !== undefined) { box.scrollTop = to.y * box.scrollHeight; box.scrollLeft = to.x * box.scrollWidth; } } // The new page may be taller than the last one.
  }

  // Two fingers stretch the page as it is, and it is drawn again at its new size once they let go. One finger swept sideways turns the page.
  let pinch = null, pinched = null, touch = null, drawnAt = 1;
  const middle = (t) => ({ x: (t[0].clientX + t[1].clientX) / 2, y: (t[0].clientY + t[1].clientY) / 2, d: Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY) });
  function unpinch() { pinched = null; sheet.style.transform = sheet.style.transformOrigin = ''; }
  function down(e) {
    if (e.touches.length === 2 && sizes) {
      const m = middle(e.touches), r = sheet.getBoundingClientRect();
      touch = null; goal = null; pinched = null; pinch = { ...m, k: 1, at: m, px: m.x - r.left, py: m.y - r.top };
    } else if (e.touches.length === 1) { const t = e.touches[0]; touch = { x: t.clientX, y: t.clientY, time: e.timeStamp, left: box.scrollLeft <= 2, right: box.scrollLeft + box.clientWidth >= box.scrollWidth - 2 }; } else touch = null;
  }
  function moved(e) {
    if (!pinch || e.touches.length !== 2) return;
    if (e.cancelable) e.preventDefault();
    const m = middle(e.touches);
    stretch(m.d / pinch.d, m);
  }
  function stretch(k, m) {
    pinch.k = Math.min(5, Math.max(0.25, drawnAt * k)) / drawnAt; pinch.at = m;
    sheet.style.transformOrigin = `${pinch.px}px ${pinch.py}px`; sheet.style.transform = `translate(${m.x - pinch.x}px, ${m.y - pinch.y}px) scale(${pinch.k})`;
  }
  function up(e) {
    if (pinch) {
      const p = pinch; pinch = null; touch = null;
      if (Math.abs(p.k - 1) < 0.02) return unpinch();
      pinched = { ...p, from: drawnAt }; onzoom?.(drawnAt * p.k);
    } else if (touch && !e.touches.length && e.type === 'touchend') {
      const t = e.changedTouches[0], d = swipe({ ...touch, dx: t.clientX - touch.x, dy: t.clientY - touch.y, ms: e.timeStamp - touch.time, width: innerWidth });
      touch = null;
      if (d && getSelection().isCollapsed) onpage?.(past(d));
    }
  }
  // Ctrl and the wheel do the same around the pointer. What is turned while the page is still being drawn is added after.
  let rest, owed = 1;
  export function grow(e) {
    const f = growth(e), at = pinch?.at ?? { x: e.clientX, y: e.clientY };
    goal = null;
    if (pinched) { owed *= f; return; }
    if (!sizes) return;
    if (!pinch) { const r = sheet.getBoundingClientRect(); pinch = { ...at, k: 1, at, px: at.x - r.left, py: at.y - r.top }; }
    stretch(pinch.k * f, at);
    clearTimeout(rest); rest = setTimeout(() => pinch && up(), 140);
  }
  onDestroy(() => clearTimeout(rest));
  /** Keeps what was between the fingers where they left it. */
  async function settle(scale) {
    const { px, py, at, from } = pinched, k = scale / from;
    await tick(); unpinch();
    const r = sheet.getBoundingClientRect();
    box.scrollLeft += r.left + px * k - at.x; box.scrollTop += r.top + py * k - at.y;
    if (owed !== 1) { const f = owed; owed = 1; const now = sheet.getBoundingClientRect(); pinch = { ...at, k: 1, at, px: at.x - now.left, py: at.y - now.top }; stretch(f, at); up(); }
  }
  /** Touches have to be listened to this way to be able to hold back the browser's own zoom. */
  function fingers(el) { el.addEventListener('touchmove', moved, { passive: false }); return { destroy: () => el.removeEventListener('touchmove', moved) }; }

  const over = (side) => box['scroll' + side] - box['client' + side] > 2; // Whether the page is larger than the area, in Width or Height.
  // With the whole page in view, each notch of a mouse wheel turns it. A touchpad sends a stream instead: one page as it starts, then one more now and again.
  let last = -1e4, smooth = -1e4, sum = 0, first = true;
  function flip(e) {
    const dy = e.deltaY * [1, 33, 600][e.deltaMode], even = !!e.wheelDeltaY && e.wheelDeltaY % 120 === 0;
    if (!even) smooth = e.timeStamp;
    if (e.timeStamp - last > 150 || sum * dy < 0) { sum = 0; first = true; }
    last = e.timeStamp; sum += dy;
    if (e.timeStamp - smooth <= 500 && Math.abs(sum) < (first ? 8 : 400)) return;
    first = false; sum = 0;
    onpage?.(past(Math.sign(dy)));
  }
  // Otherwise, scrolling past the end of a page turns it, after a small extra push.
  let push = 0, goal = null, land = untrack(() => start); // start: where the page was scrolled to when its tab was left.
  function wheel(e) {
    if (e.ctrlKey || !e.deltaY) return;
    goal = null;
    if (!over('Height')) { push = 0; return flip(e); }
    const down = e.deltaY > 0, end = down ? box.scrollTop + box.clientHeight >= box.scrollHeight - 2 : box.scrollTop <= 0;
    push = end && Math.sign(push) !== -Math.sign(e.deltaY) ? push + e.deltaY : 0;
    if (Math.abs(push) > 250) { push = 0; onpage?.(past(down ? 1 : -1), down ? 'top' : 'bottom'); }
  }
  let known = $state.raw(untrack(() => (start ? find : null))); // Words that were already found when the tab was left: the place counts then, not the first of them.
  export function scrollTo(where) { goal = known = null; land = where; if (box) box.scrollTop = where === 'bottom' ? box.scrollHeight : 0; }
  /** One press of an arrow: most of a screen up (-1) or down (1), then on to the next page. */
  export function nudge(d) {
    const to = nextStop(box, goal ?? box.scrollTop, d); // Quick presses add up, even while still scrolling.
    if (to === null) return onpage?.(past(d), d > 0 ? 'top' : 'bottom');
    goal = to; box.scrollTo({ top: to, behavior: calm() });
  }
  /** Moves sideways over a page wider than the area. False when all of its width is in view. */
  export function pan(d) { if (!over('Width')) return false; box.scrollBy({ left: d * box.clientWidth * 0.3, behavior: calm() }); return true; }
  /** The up and down keys: a little further, or the next page once there is no more. Holding a key stops at the end of a page. */
  export function line(d, held) {
    if (over('Height') && nextStop(box, box.scrollTop, d) !== null) return box.scrollBy({ top: d * 60 });
    if (!held) onpage?.(past(d), d > 0 ? 'top' : 'bottom');
  }
  /** Lets the wheel work over buttons that lie on top of the page. */
  export function roll(e) { if (e.ctrlKey) return; wheel(e); box.scrollBy(e.deltaX, e.deltaY); }
  const tell = () => onedges?.(edges(box));
  $effect(() => { void sizes; void width; void full; tell(); });
</script>
<div class={['scroll', { phone: small.current }]} bind:this={box} use:fingers ontouchstart={down} ontouchend={up} ontouchcancel={up} bind:clientWidth={width} bind:offsetHeight={full} onwheel={wheel} onscroll={() => { tell(); if (!land) onwhere?.({ y: box.scrollTop / box.scrollHeight, x: box.scrollLeft / box.scrollWidth }); }} onscrollend={() => (goal = null)}>
  <div class="pages" bind:this={sheet}>{#each pages as n, i (i)}<!-- svelte-ignore a11y_no_static_element_interactions --><div class="one" onpointerdown={() => onsee?.(n)}><Sheet {pdf} page={n} {room} angle={angle(n)} {dark} {find} seek={n === page && (!find || find !== known)} marks={marks(n)} {aim} onscale={i ? undefined : onscale} {ondraw} onfail={() => { waiting.delete(n); unpinch(); }} {onpage} {onmark} {onaimed} /></div>{/each}</div>
</div>
<style>
  .scroll { flex: 1; min-width: 0; height: 100%; overflow: auto; padding: 16px; background: var(--thumb); scrollbar-gutter: stable; touch-action: pan-x pan-y; } .phone { padding: 8px; }
  .pages { display: flex; gap: 4px; width: max-content; margin: 0 auto; } .one { min-width: 0; }
</style>
