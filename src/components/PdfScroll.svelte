<script>
  // All pages below each other. Only those in or near view are drawn, however long the PDF is.
  import { onDestroy, onMount, untrack } from 'svelte';
  import { calm, edges, fitScale, growth, nextStop, swipe } from '../lib/page.js';
  import { small } from '../lib/screen.js';
  import Sheet from './Sheet.svelte';
  let { pdf, page, zoom = 'fit', angle = () => 0, marks = () => [], dark = false, find = null, aim = null, start = null, onwhere, onpage, onsee, onzoom, onscale, onedges, onmark, onaimed } = $props();
  const total = untrack(() => pdf.numPages), GAP = 14;
  let box, sheet = $state(), width = $state(0), full = $state(0), top = $state(0), base = $state.raw(null), own = $state.raw(new Map()), seek = $state(null);
  const pad = $derived(small.current ? 8 : 16);
  onMount(() => { pdf.getPage(page).then((p) => { const v = p.getViewport({ scale: 1 }); base = { width: v.width, height: v.height }; }, () => { base = { width: 612, height: 792 }; }); });
  /** Pages count as being like the first one shown until they turn out to be different. */
  function onsize(n, w, h) { const was = own.get(n) ?? base; if (Math.abs(was.width - w) > 0.5 || Math.abs(was.height - h) > 0.5) own = new Map(own).set(n, { width: w, height: h }); }
  const room = $derived({ zoom, pad: 2 * pad, width, height: zoom === 'height' ? full : 0, bar: untrack(() => box?.offsetWidth ?? 0) - width });
  const plan = $derived.by(() => {
    if (!base || !width) return null;
    const tops = [0], w = [0], h = [0], s = [0];
    let y = pad, wide = 0;
    for (let n = 1; n <= total; n++) {
      let p = own.get(n) ?? base;
      if (angle(n) % 180) p = { width: p.height, height: p.width };
      s[n] = fitScale(zoom, p, room); tops[n] = y; w[n] = p.width * s[n]; h[n] = p.height * s[n];
      y += h[n] + GAP; wide = Math.max(wide, w[n]);
    }
    return { tops, w, h, s, height: y - GAP + pad, wide: wide + 2 * pad };
  });
  const on = (y) => { let a = 1, b = total; while (a < b) { const m = (a + b + 1) >> 1; if (plan.tops[m] <= y) a = m; else b = m - 1; } return a; };
  const near = $derived.by(() => { if (!plan) return []; const a = on(top - full * 0.75), b = on(top + full * 1.75); return Array.from({ length: b - a + 1 }, (_, i) => a + i); });

  // What stays where it is when sizes change: a spot on a page (f of its height, fx of the width) at dy, dx in the area.
  let held = untrack(() => start ?? { n: page, f: 0, fx: 0.5, dy: null, dx: null }), placed = -1;
  const spot = (y, x, dy, dx) => { const n = on(y); return { n, f: Math.min(1, Math.max(0, (y - plan.tops[n]) / plan.h[n])), fx: x / Math.max(plan.wide, width), dy, dx }; };
  function place() {
    const { n, f, fx, dy, dx } = held;
    box.scrollTop = plan.tops[n] + f * plan.h[n] - (dy ?? pad); box.scrollLeft = fx * box.scrollWidth - (dx ?? box.clientWidth / 2);
    placed = top = box.scrollTop;
  }
  let was = '';
  $effect(() => { if (plan && full) untrack(() => { const is = [plan.height, plan.wide, width].join(); if (is === was) return; was = is; unpinch(); place(); tell(); }); }); // Placing it again would stop a smooth scroll.
  $effect(() => { if (plan) onscale?.(plan.s[page]); });
  let known = untrack(() => (start ? find : null)); // Words that were already found when the tab was left: the place counts then, not the first of them.
  $effect(() => { if (find && find !== known) untrack(() => { seek = page; known = null; }); });
  const tell = () => onedges?.(edges(box));
  function scrolled() {
    top = box.scrollTop; tell();
    if (!plan || Math.abs(top - placed) < 1.5) return;
    placed = -1; seek = null;
    const dy = box.clientHeight / 2, dx = box.clientWidth / 2;
    held = spot(top + dy, box.scrollLeft + dx, dy, dx); onwhere?.(held);
    const e = edges(box), n = e.top ? 1 : e.end ? total : held.n;
    if (n !== page) onsee?.(n);
  }
  /** Goes to a page. */
  export function scrollTo(where, n) { goal = null; held = { n, f: 0, fx: 0.5, dy: null, dx: null }; if (find) seek = n; if (plan) place(); }
  let goal = null;
  export function nudge(d) { const to = nextStop(box, goal ?? box.scrollTop, d); if (to === null) return; goal = to; box.scrollTo({ top: to, behavior: calm() }); }
  export function pan(d) { if (box.scrollWidth - box.clientWidth <= 2) return false; box.scrollBy({ left: d * box.clientWidth * 0.3, behavior: calm() }); return true; }
  export function line(d) { box.scrollBy({ top: d * 60 }); }
  export function roll(e) { if (!e.ctrlKey) { goal = null; box.scrollBy(e.deltaX, e.deltaY); } }

  // Two fingers stretch the pages as they are, and they are drawn again at their new size once the fingers let go.
  let pinch = null, touch = null;
  const middle = (t) => ({ x: (t[0].clientX + t[1].clientX) / 2, y: (t[0].clientY + t[1].clientY) / 2, d: Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY) });
  function unpinch() { if (sheet) sheet.style.transform = sheet.style.transformOrigin = ''; }
  function down(e) {
    if (e.touches.length === 2 && plan) { const m = middle(e.touches), r = sheet.getBoundingClientRect(); touch = null; goal = null; pinch = { ...m, k: 1, at: m, px: m.x - r.left, py: m.y - r.top, from: plan.s[page] }; }
    else if (e.touches.length === 1) { const t = e.touches[0]; touch = { x: t.clientX, y: t.clientY, time: e.timeStamp, left: box.scrollLeft <= 2, right: box.scrollLeft + box.clientWidth >= box.scrollWidth - 2 }; } else touch = null;
  }
  function moved(e) {
    if (!pinch || e.touches.length !== 2) return;
    if (e.cancelable) e.preventDefault();
    const m = middle(e.touches);
    stretch(m.d / pinch.d, m);
  }
  function stretch(k, m) {
    pinch.k = Math.min(5, Math.max(0.25, pinch.from * k)) / pinch.from; pinch.at = m;
    sheet.style.transformOrigin = `${pinch.px}px ${pinch.py}px`; sheet.style.transform = `translate(${m.x - pinch.x}px, ${m.y - pinch.y}px) scale(${pinch.k})`;
  }
  function up(e) {
    if (pinch) {
      const p = pinch, r = box.getBoundingClientRect(); pinch = null; touch = null;
      if (Math.abs(p.k - 1) < 0.02) return unpinch();
      held = spot(p.py, p.px, p.at.y - r.top, p.at.x - r.left); onzoom?.(p.from * p.k);
    } else if (touch && !e.touches.length && e.type === 'touchend') {
      const t = e.changedTouches[0], d = swipe({ ...touch, dx: t.clientX - touch.x, dy: t.clientY - touch.y, ms: e.timeStamp - touch.time, width: innerWidth });
      touch = null;
      if (d && getSelection().isCollapsed) onpage?.(page + d);
    }
  }
  // Ctrl and the wheel do the same around the pointer.
  let rest;
  export function grow(e) {
    const at = pinch?.at ?? { x: e.clientX, y: e.clientY };
    goal = null;
    if (!plan) return;
    if (!pinch) { const r = sheet.getBoundingClientRect(); pinch = { ...at, k: 1, at, px: at.x - r.left, py: at.y - r.top, from: plan.s[page] }; }
    stretch(pinch.k * growth(e), at);
    clearTimeout(rest); rest = setTimeout(() => pinch && up(), 140);
  }
  onDestroy(() => clearTimeout(rest));
  function fingers(el) { el.addEventListener('touchmove', moved, { passive: false }); return { destroy: () => el.removeEventListener('touchmove', moved) }; }
</script>
<div class="scroll" bind:this={box} use:fingers ontouchstart={down} ontouchend={up} ontouchcancel={up} bind:clientWidth={width} bind:offsetHeight={full} onwheel={() => (goal = null)} onscroll={scrolled} onscrollend={() => (goal = null)}>
  {#if plan}<div class="pages" bind:this={sheet} style="height:{plan.height}px;width:{plan.wide > width ? plan.wide + 'px' : '100%'}">
    {#each near as n (n)}<!-- svelte-ignore a11y_no_static_element_interactions --><div class="one" style="top:{plan.tops[n]}px;left:calc(50% - {plan.w[n] / 2}px)" onpointerdown={() => { if (n !== page) onsee?.(n); }}><Sheet {pdf} page={n} {room} angle={angle(n)} frame={{ w: plan.w[n], h: plan.h[n] }} {dark} {find} seek={seek === n} onsought={() => (seek = null)} marks={marks(n)} {aim} {onsize} {onpage} {onmark} {onaimed} /></div>{/each}
  </div>{/if}
</div>
<style>
  .scroll { flex: 1; min-width: 0; height: 100%; overflow: auto; background: var(--thumb); scrollbar-gutter: stable; touch-action: pan-x pan-y; overflow-anchor: none; }
  .pages { position: relative; } .one { position: absolute; } .one :global(p) { position: absolute; inset: 40% 0 auto; z-index: 1; text-align: center; color: #888; }
</style>
