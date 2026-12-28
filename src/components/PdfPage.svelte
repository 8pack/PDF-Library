<script>
  // Draws one page, and nothing else. Leaving the page cancels whatever is still being drawn.
  import { tick } from 'svelte';
  import { edges, fitScale, linkBox, nextStop } from '../lib/page.js';
  import { pageOf, pdfjs } from '../lib/pdf.js';
  let { pdf, page, zoom = 'fit', angle = 0, find = '', onpage, onscale, onedges } = $props();
  let box, sheet = $state(), canvas = $state(), layer = $state(), width = $state(0), full = $state(0), links = $state.raw([]), size = $state.raw({ w: 0, h: 0 }), error = $state(''), drawn = $state(0);

  $effect(() => {
    const n = page, z = zoom, a = angle, w = width, h = zoom === 'height' ? full : 0; // Only Fit height needs drawing again when the height changes.
    if (!w || !canvas) return;
    let old = false, shown = false, task, text;
    const t = setTimeout(async () => {
      try {
        const p = await pdf.getPage(n);
        if (old) return;
        const rotation = (p.rotate + a) % 360, one = p.getViewport({ scale: 1, rotation }), scale = fitScale(z, one, { width: w, height: h, bar: box.offsetWidth - w }), vp = p.getViewport({ scale, rotation });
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
        size = { w: vp.width, h: vp.height }; error = ''; links = []; shown = true;
        layer.replaceChildren(); layer.style.setProperty('--total-scale-factor', scale);
        if (land) { const end = land === 'bottom'; land = null; await tick(); if (old) return; if (end) box.scrollTop = box.scrollHeight; } // The new page may be taller than the last one.
        text = new pdfjs.TextLayer({ textContentSource: p.streamTextContent(), container: layer, viewport: vp });
        await text.render();
        if (old) return;
        drawn++;
        const notes = (await p.getAnnotations()).filter((a) => a.subtype === 'Link' && (a.url || a.dest));
        if (!old) links = notes.map((a) => { return { url: a.url, dest: a.dest, ...linkBox(vp, a.rect) }; });
      } catch (e) { if (!old && e.name !== 'RenderingCancelledException' && e.name !== 'AbortException') { console.error(`Page ${n}:`, e); if (!shown) error = 'This page couldn’t be drawn.'; } } // Once the picture is up, only its text or links can be missing.
    }, 30);
    return () => { old = true; clearTimeout(t); task?.cancel(); text?.cancel(); };
  });

  $effect(() => { // Marks the words that were searched for, without touching the page itself.
    void drawn;
    if (!globalThis.CSS?.highlights) return;
    CSS.highlights.delete('find');
    const q = find.toLowerCase().trim();
    if (!q || !layer) return;
    const nodes = [], walker = document.createTreeWalker(layer, NodeFilter.SHOW_TEXT);
    let all = '';
    while (walker.nextNode()) { nodes.push([all.length, walker.currentNode]); all += walker.currentNode.data; }
    const low = all.toLowerCase(), at = (i, end) => { let k = nodes.findLastIndex(([s]) => (end ? s < i : s <= i)); return [nodes[k][1], i - nodes[k][0]]; }, ranges = [];
    if (low.length !== all.length) return;
    for (const m of low.matchAll(new RegExp(q.split(/\s+/).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s*'), 'g'))) { const r = new Range(); r.setStart(...at(m.index)); r.setEnd(...at(m.index + m[0].length, true)); ranges.push(r); }
    if (!ranges.length) return;
    CSS.highlights.set('find', new Highlight(...ranges));
    ranges[0].startContainer.parentElement?.scrollIntoView({ block: 'center', inline: 'nearest' });
    return () => CSS.highlights.delete('find');
  });
  async function follow(e, l) { if (l.url) return; e.preventDefault(); const n = await pageOf(pdf, l.dest); if (n) onpage?.(n); }

  // Scrolling past the end of a page turns it, after a small extra push.
  let push = 0, goal = null, land = null;
  function wheel(e) {
    if (e.ctrlKey || !e.deltaY) return;
    goal = null;
    const down = e.deltaY > 0, end = down ? box.scrollTop + box.clientHeight >= box.scrollHeight - 2 : box.scrollTop <= 0;
    push = end && Math.sign(push) !== -Math.sign(e.deltaY) ? push + e.deltaY : 0;
    if (Math.abs(push) > 250) { push = 0; onpage?.(page + (down ? 1 : -1), down ? 'top' : 'bottom'); }
  }
  export function scrollTo(where) { goal = null; land = where; if (box) box.scrollTop = where === 'bottom' ? box.scrollHeight : 0; }
  /** One press of an arrow: most of a screen up (-1) or down (1), then on to the next page. */
  export function nudge(d) {
    const to = nextStop(box, goal ?? box.scrollTop, d); // Quick presses add up, even while still scrolling.
    if (to === null) return onpage?.(page + d, d > 0 ? 'top' : 'bottom');
    goal = to; box.scrollTo({ top: to, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }
  /** Lets the wheel work over buttons that lie on top of the page. */
  export function roll(e) { if (e.ctrlKey) return; wheel(e); box.scrollBy(e.deltaX, e.deltaY); }
  const tell = () => onedges?.(edges(box));
  $effect(() => { void size; void width; void full; tell(); });
</script>
<div class="scroll" bind:this={box} bind:clientWidth={width} bind:offsetHeight={full} onwheel={wheel} onscroll={tell} onscrollend={() => (goal = null)}>
  {#if error}<p>{error}</p>{/if}
  <div class="sheet" bind:this={sheet} style="width:{size.w}px;height:{size.h}px">
    <canvas bind:this={canvas} style="width:{size.w}px;height:{size.h}px"></canvas>
    <div class="textLayer" bind:this={layer}></div>
    {#each links as l}<a href={l.url ?? '#'} target={l.url ? '_blank' : undefined} rel="noopener noreferrer" aria-label={l.url ?? 'Go to page'} title={l.url} onclick={(e) => follow(e, l)} style="left:{l.x}px;top:{l.y}px;width:{l.w}px;height:{l.h}px"></a>{/each}
  </div>
</div>
<style>
  .scroll { flex: 1; min-width: 0; height: 100%; overflow: auto; padding: 16px; background: var(--thumb); scrollbar-gutter: stable; }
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
