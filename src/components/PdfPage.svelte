<script>
  // Draws one page, and nothing else. Leaving the page cancels whatever is still being drawn.
  import { tick } from 'svelte';
  import { exact, hits, pattern } from '../../shared/find.js';
  import { careful } from '../lib/careful.js';
  import { calm, edges, fitScale, linkBox, nextStop, swipe } from '../lib/page.js';
  import { small } from '../lib/screen.js';
  import { pageOf, pdfjs } from '../lib/pdf.js';
  let { pdf, page, zoom = 'fit', angle = 0, find = null, onpage, onzoom, onscale, onedges } = $props();
  let box, sheet = $state(), canvas = $state(), layer = $state(), width = $state(0), full = $state(0), links = $state.raw([]), size = $state.raw({ w: 0, h: 0 }), error = $state(''), drawn = $state(0);

  $effect(() => {
    const n = page, z = zoom, a = angle, w = width, h = zoom === 'height' ? full : 0; // Only Fit height needs drawing again when the height changes.
    if (!w || !canvas) return;
    let old = false, shown = false, task, text;
    const t = setTimeout(async () => {
      try {
        const p = await pdf.getPage(n);
        if (old) return;
        const rotation = (p.rotate + a) % 360, one = p.getViewport({ scale: 1, rotation }), scale = fitScale(z, one, { width: w, height: h, bar: box.offsetWidth - w, pad: small.current ? 16 : 32 }), vp = p.getViewport({ scale, rotation });
        onscale?.(scale);
        // Sharp on high-resolution screens, but never more pixels than a browser can hold.
        const dpr = Math.min(window.devicePixelRatio || 1, Math.sqrt(16e6 / (vp.width * vp.height)));
        // Draw out of sight first, so the last page stays up until the new one is ready.
        const next = document.createElement('canvas');
        next.width = Math.floor(vp.width * dpr); next.height = Math.floor(vp.height * dpr);
        task = p.render({ canvas: next, viewport: vp, transform: dpr === 1 ? null : [dpr, 0, 0, dpr, 0, 0] });
        await task.promise;
        if (old) return;
        canvas.width = next.width; canvas.height = next.height; canvas.getContext('2d').drawImage(next, 0, 0); next.width = 0;
        size = { w: vp.width, h: vp.height }; error = ''; links = []; shown = true; drawnAt = scale;
        layer.replaceChildren(); layer.style.setProperty('--total-scale-factor', scale);
        if (pinched) await settle(scale);
        if (old) return;
        if (land) { const end = land === 'bottom'; land = null; await tick(); if (old) return; if (end) box.scrollTop = box.scrollHeight; } // The new page may be taller than the last one.
        text = new pdfjs.TextLayer({ textContentSource: p.streamTextContent(), container: layer, viewport: vp });
        await text.render();
        if (old) return;
        drawn++;
        const notes = (await p.getAnnotations()).filter((a) => a.subtype === 'Link' && (a.url || a.dest));
        if (!old) links = notes.map((a) => { return { url: a.url, dest: a.dest, ...linkBox(vp, a.rect) }; });
      } catch (e) { if (!old && e.name !== 'RenderingCancelledException' && e.name !== 'AbortException') { console.error(`Page ${n}:`, e); if (!shown) { error = 'This page couldn’t be drawn.'; unpinch(); } } } // Once the picture is up, only its text or links can be missing.
    }, 30);
    return () => { old = true; clearTimeout(t); task?.cancel(); text?.cancel(); };
  });

  $effect(() => { // Marks the words that were searched for, without touching the page itself.
    void drawn;
    if (!globalThis.CSS?.highlights) return;
    CSS.highlights.delete('find');
    if (!find?.q.trim() || !layer) return;
    const nodes = [], walker = document.createTreeWalker(layer, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    let all = '';
    while (walker.nextNode()) if (walker.currentNode.nodeName === 'BR') all += '\n'; else if (walker.currentNode.nodeType === 3) { nodes.push([all.length, walker.currentNode]); all += walker.currentNode.data; }
    const at = (i, end) => { let k = nodes.findLastIndex(([s]) => (end ? s < i : s <= i)); return [nodes[k][1], Math.min(i - nodes[k][0], nodes[k][1].length)]; }, ranges = [];
    let old = false, re;
    try { re = pattern(find.q, find.how, exact(find.how) ? undefined : '\\s*'); } catch { return; }
    const show = () => {
      if (old) return;
      for (const [i, n] of hits(re, all)) { const r = new Range(); r.setStart(...at(i)); r.setEnd(...at(i + n, true)); ranges.push(r); }
      if (!ranges.length) return;
      CSS.highlights.set('find', new Highlight(...ranges));
      ranges[0].startContainer.parentElement?.scrollIntoView({ block: 'center', inline: 'nearest' });
    };
    if (find.how.regex) careful(re, [all]).then(show, () => {}); else show(); // Tried out of the way first, as it could take too long.
    return () => { old = true; CSS.highlights.delete('find'); };
  });
  async function follow(e, l) { if (l.url) return; e.preventDefault(); const n = await pageOf(pdf, l.dest); if (n) onpage?.(n); }

  // Two fingers stretch the page as it is, and it is drawn again at its new size once they let go. One finger swept sideways turns the page.
  let pinch = null, pinched = null, touch = null, drawnAt = 1;
  const middle = (t) => ({ x: (t[0].clientX + t[1].clientX) / 2, y: (t[0].clientY + t[1].clientY) / 2, d: Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY) });
  function unpinch() { pinched = null; sheet.style.transform = sheet.style.transformOrigin = ''; }
  function down(e) {
    if (e.touches.length === 2 && size.w) {
      const m = middle(e.touches), r = sheet.getBoundingClientRect();
      touch = null; goal = null; pinched = null; pinch = { ...m, k: 1, at: m, px: m.x - r.left, py: m.y - r.top };
    } else if (e.touches.length === 1) { const t = e.touches[0]; touch = { x: t.clientX, y: t.clientY, time: e.timeStamp, left: box.scrollLeft <= 2, right: box.scrollLeft + box.clientWidth >= box.scrollWidth - 2 }; } else touch = null;
  }
  function moved(e) {
    if (!pinch || e.touches.length !== 2) return;
    if (e.cancelable) e.preventDefault();
    const m = middle(e.touches);
    pinch.k = Math.min(5, Math.max(0.25, drawnAt * m.d / pinch.d)) / drawnAt; pinch.at = m;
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
      if (d && getSelection().isCollapsed) onpage?.(page + d);
    }
  }
  /** Keeps what was between the fingers where they left it. */
  async function settle(scale) {
    const { px, py, at, from } = pinched, k = scale / from;
    await tick(); unpinch();
    const r = sheet.getBoundingClientRect();
    box.scrollLeft += r.left + px * k - at.x; box.scrollTop += r.top + py * k - at.y;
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
    onpage?.(page + Math.sign(dy));
  }
  // Otherwise, scrolling past the end of a page turns it, after a small extra push.
  let push = 0, goal = null, land = null;
  function wheel(e) {
    if (e.ctrlKey || !e.deltaY) return;
    goal = null;
    if (!over('Height')) { push = 0; return flip(e); }
    const down = e.deltaY > 0, end = down ? box.scrollTop + box.clientHeight >= box.scrollHeight - 2 : box.scrollTop <= 0;
    push = end && Math.sign(push) !== -Math.sign(e.deltaY) ? push + e.deltaY : 0;
    if (Math.abs(push) > 250) { push = 0; onpage?.(page + (down ? 1 : -1), down ? 'top' : 'bottom'); }
  }
  export function scrollTo(where) { goal = null; land = where; if (box) box.scrollTop = where === 'bottom' ? box.scrollHeight : 0; }
  /** One press of an arrow: most of a screen up (-1) or down (1), then on to the next page. */
  export function nudge(d) {
    const to = nextStop(box, goal ?? box.scrollTop, d); // Quick presses add up, even while still scrolling.
    if (to === null) return onpage?.(page + d, d > 0 ? 'top' : 'bottom');
    goal = to; box.scrollTo({ top: to, behavior: calm() });
  }
  /** Moves sideways over a page wider than the area. False when all of its width is in view. */
  export function pan(d) { if (!over('Width')) return false; box.scrollBy({ left: d * box.clientWidth * 0.3, behavior: calm() }); return true; }
  /** The up and down keys: a little further, or the next page once there is no more. Holding a key stops at the end of a page. */
  export function line(d, held) {
    if (over('Height') && nextStop(box, box.scrollTop, d) !== null) return box.scrollBy({ top: d * 60 });
    if (!held) onpage?.(page + d, d > 0 ? 'top' : 'bottom');
  }
  /** Lets the wheel work over buttons that lie on top of the page. */
  export function roll(e) { if (e.ctrlKey) return; wheel(e); box.scrollBy(e.deltaX, e.deltaY); }
  const tell = () => onedges?.(edges(box));
  $effect(() => { void size; void width; void full; tell(); });
</script>
<div class={['scroll', { phone: small.current }]} bind:this={box} use:fingers ontouchstart={down} ontouchend={up} ontouchcancel={up} bind:clientWidth={width} bind:offsetHeight={full} onwheel={wheel} onscroll={tell} onscrollend={() => (goal = null)}>
  {#if error}<p>{error}</p>{/if}
  <div class="sheet" bind:this={sheet} style="width:{size.w}px;height:{size.h}px">
    <canvas bind:this={canvas} style="width:{size.w}px;height:{size.h}px"></canvas>
    <div class="textLayer" bind:this={layer}></div>
    {#each links as l}<a href={l.url ?? '#'} target={l.url ? '_blank' : undefined} rel="noopener noreferrer" aria-label={l.url ?? 'Go to page'} title={l.url} onclick={(e) => follow(e, l)} style="left:{l.x}px;top:{l.y}px;width:{l.w}px;height:{l.h}px"></a>{/each}
  </div>
</div>
<style>
  .scroll { flex: 1; min-width: 0; height: 100%; overflow: auto; padding: 16px; background: var(--thumb); scrollbar-gutter: stable; touch-action: pan-x pan-y; } .phone { padding: 8px; }
  .sheet { position: relative; margin: 0 auto; background: #fff; box-shadow: 0 4px 24px rgba(0,0,0,.35); } canvas { display: block; }
  a { position: absolute; z-index: 2; } a:hover { background: rgba(80,130,255,.18); }
  .textLayer { --scale-round-x: 1px; --scale-round-y: 1px; position: absolute; inset: 0; overflow: clip; line-height: 1; text-align: initial; transform-origin: 0 0; forced-color-adjust: none; text-size-adjust: none; color-scheme: only light;
    --min-font-size: 1; --text-scale-factor: calc(var(--total-scale-factor) * var(--min-font-size)); --min-font-size-inv: calc(1 / var(--min-font-size)); }
  /* PDF.js lays the text out as if the page were upright, then the whole layer is turned. */
  .textLayer:global([data-main-rotation='90']) { transform: rotate(90deg) translateY(-100%); } .textLayer:global([data-main-rotation='180']) { transform: rotate(180deg) translate(-100%, -100%); } .textLayer:global([data-main-rotation='270']) { transform: rotate(270deg) translateX(-100%); }
  .textLayer :global(:is(span, br)) { color: transparent; position: absolute; white-space: pre; cursor: text; transform-origin: 0 0; }
  .textLayer > :global(:not(.markedContent)), .textLayer :global(.markedContent span:not(.markedContent)) { z-index: 1; --font-height: 0; font-size: calc(var(--text-scale-factor) * var(--font-height)); --scale-x: 1; --rotate: 0deg; transform: rotate(var(--rotate)) scaleX(var(--scale-x)) scale(var(--min-font-size-inv)); }
  .textLayer :global(.markedContent) { display: contents; }
  .textLayer :global(::selection) { background: rgba(60,120,255,.35); }
</style>
