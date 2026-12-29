<script>
  // Draws one page, and nothing else. Leaving the page cancels whatever is still being drawn.
  import { onDestroy, onMount } from 'svelte';
  import { exact, hits, pattern } from '../../shared/find.js';
  import { careful } from '../lib/careful.js';
  import { markFound, sheets } from '../lib/marks.js';
  import { fitScale, linkBox } from '../lib/page.js';
  import { pageOf, pdfjs } from '../lib/pdf.js';
  /**
   * room: { zoom, width, height, bar, pad, whole } to fit the page in. frame: { w, h } when the page has its place already.
   * seek: whether to scroll to the first word found. aim: the highlight to scroll to. ondraw(scale) is waited for before the text is laid over the page.
   */
  let { pdf, page, room, angle = 0, frame = null, dark = false, find = null, seek = true, marks = [], aim = null, onsize, onscale, ondraw, onfail, onsought, onaimed, onpage, onmark } = $props();
  let el = $state(), canvas = $state(), layer = $state(), links = $state.raw([]), size = $state.raw({ w: 0, h: 0 }), vp = $state.raw(null), error = $state(''), drawn = $state(0), used;

  $effect(() => {
    const n = page, to = room, a = angle;
    if (!to?.width || !canvas) return;
    let old = false, shown = false, task, text;
    const t = setTimeout(async () => {
      try {
        const p = used = await pdf.getPage(n);
        if (old) return;
        const own = p.getViewport({ scale: 1 }), rotation = (p.rotate + a) % 360, one = p.getViewport({ scale: 1, rotation }), scale = fitScale(to.zoom, one, to), view = p.getViewport({ scale, rotation });
        onsize?.(n, own.width, own.height); onscale?.(scale);
        // Sharp on high-resolution screens, but never more pixels than a browser can hold.
        const dpr = Math.min(window.devicePixelRatio || 1, Math.sqrt(16e6 / (view.width * view.height)));
        // Draw out of sight first, so the last page stays up until the new one is ready.
        const next = document.createElement('canvas');
        next.width = Math.floor(view.width * dpr); next.height = Math.floor(view.height * dpr);
        task = p.render({ canvas: next, viewport: view, transform: dpr === 1 ? null : [dpr, 0, 0, dpr, 0, 0] });
        await task.promise;
        if (old) return;
        canvas.width = next.width; canvas.height = next.height; canvas.getContext('2d').drawImage(next, 0, 0); next.width = 0;
        size = { w: view.width, h: view.height }; vp = view; error = ''; links = []; shown = true;
        layer.replaceChildren(); layer.style.setProperty('--total-scale-factor', scale);
        sheets.set(el, { page: n, layer, vp: view, flip: p.rotate % 180 !== 0 });
        await ondraw?.(scale, n);
        if (old) return;
        text = new pdfjs.TextLayer({ textContentSource: p.streamTextContent(), container: layer, viewport: view });
        await text.render();
        if (old) return;
        drawn++;
        const notes = (await p.getAnnotations()).filter((a) => a.subtype === 'Link' && (a.url || a.dest));
        if (!old) links = notes.map((a) => ({ url: a.url, dest: a.dest, ...linkBox(view, a.rect) }));
      } catch (e) { if (!old && e.name !== 'RenderingCancelledException' && e.name !== 'AbortException') { console.error(`Page ${n}:`, e); if (!shown) { error = 'This page couldn’t be drawn.'; onfail?.(n); } } } // Once the picture is up, only its text or links can be missing.
    }, 30);
    return () => { old = true; clearTimeout(t); task?.cancel(); text?.cancel(); };
  });
  onMount(() => { const mine = el; return () => sheets.delete(mine); });
  onDestroy(() => { try { used?.cleanup(); } catch {} }); // Long PDFs would fill the memory otherwise.

  $effect(() => { // Marks the words that were searched for, without touching the page itself.
    void drawn;
    if (!globalThis.CSS?.highlights || !find?.q.trim() || !layer) return;
    const mine = el, go = seek, nodes = [], walker = document.createTreeWalker(layer, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    let all = '';
    while (walker.nextNode()) if (walker.currentNode.nodeName === 'BR') all += '\n'; else if (walker.currentNode.nodeType === 3) { nodes.push([all.length, walker.currentNode]); all += walker.currentNode.data; }
    const at = (i, end) => { let k = nodes.findLastIndex(([s]) => (end ? s < i : s <= i)); return [nodes[k][1], Math.min(i - nodes[k][0], nodes[k][1].length)]; }, ranges = [];
    let old = false, re;
    try { re = pattern(find.q, find.how, exact(find.how) ? undefined : '\\s*'); } catch { return; }
    const show = () => {
      if (old) return;
      for (const [i, n] of hits(re, all)) { const r = new Range(); r.setStart(...at(i)); r.setEnd(...at(i + n, true)); ranges.push(r); }
      if (!ranges.length) return;
      markFound(mine, ranges);
      if (go) { ranges[0].startContainer.parentElement?.scrollIntoView({ block: 'center', inline: 'nearest' }); onsought?.(); }
    };
    if (find.how.regex) careful(re, [all]).then(show, () => {}); else show(); // Tried out of the way first, as it could take too long.
    return () => { old = true; markFound(mine, null); };
  });
  async function follow(e, l) { if (l.url) return; e.preventDefault(); const n = await pageOf(pdf, l.dest); if (n) onpage?.(n); }

  // Places are kept as parts of the page, so they still fit while the page is being drawn at another size.
  const part = (b) => `left:${b.x / vp.width * 100}%;top:${b.y / vp.height * 100}%;width:${b.w / vp.width * 100}%;height:${b.h / vp.height * 100}%`;
  const boxes = $derived(vp ? marks.flatMap((m) => m.rects.map((r) => ({ m, ...linkBox(vp, r) }))) : []);
  $effect(() => { const n = aim; if (!n || !drawn || !boxes.some((b) => b.m.id === n)) return; el.querySelector(`[data-mark="${n}"]`)?.scrollIntoView({ block: 'center', inline: 'nearest' }); onaimed?.(); });
  function click(e) {
    if (!onmark || !vp || !getSelection().isCollapsed || e.target.closest('a')) return;
    const r = el.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * vp.width, y = (e.clientY - r.top) / r.height * vp.height, hit = boxes.findLast((b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h);
    if (hit) onmark(hit.m, e.clientX, e.clientY);
  }
</script>
{#if error}<p>{error}</p>{/if}
<!-- The list beside the page does the same for the keyboard. -->
<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class={['sheet', { dark }]} data-page={page} bind:this={el} onclick={click} style="width:{(frame ?? size).w}px;height:{(frame ?? size).h}px">
  <canvas bind:this={canvas}></canvas>
  {#each boxes as b, i (i)}<div class="mark {b.m.color}" data-mark={b.m.id} style={part(b)}></div>{/each}
  <div class="textLayer" bind:this={layer}></div>
  {#each links as l}<a href={l.url ?? '#'} target={l.url ? '_blank' : undefined} rel="noopener noreferrer" aria-label={l.url ?? 'Go to page'} title={l.url} onclick={(e) => follow(e, l)} style={part(l)}></a>{/each}
</div>
<style>
  .sheet { position: relative; flex: none; background: #fff; box-shadow: 0 4px 24px rgba(0,0,0,.35); } canvas { display: block; width: 100%; height: 100%; }
  /* Light turns dark while colours stay close to what they were. */
  .dark { background: #161616; } .dark canvas { filter: invert(.91) hue-rotate(180deg); }
  .mark { position: absolute; background: var(--hl); mix-blend-mode: multiply; border-radius: 2px; pointer-events: none; } .dark .mark { mix-blend-mode: normal; opacity: .38; }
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
