<script>
  import { media } from '../lib/media.svelte.js';
  import { PATH } from '../lib/icons.js';
  import { angleOf } from '../../shared/turn.js';
  let { manual } = $props();
  let failed = $state(null);
  const angle = $derived(manual.thumb.kind === 'page' ? angleOf(manual.turned, manual.thumb.page) : 0); // The picture itself is always as the PDF has it.
  const src = $derived(media(manual.thumb.kind === 'image' ? '/assets/' + manual.thumb.asset : manual.thumb.kind === 'page' && manual.thumb.ready ? `/manuals/${manual.id}/thumb?v=${manual.thumb.v}` : null));
</script>
{#snippet picture()}<img {src} class="t{angle}" alt="" loading="lazy" decoding="async" draggable="false" onerror={() => (failed = src)}>{/snippet}
{#if src && failed !== src}{#if angle % 180}<span>{@render picture()}</span>{:else}{@render picture()}{/if}
{:else}<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d={PATH.file} /></svg>{/if}
<style>
  img { width: 100%; height: 100%; object-fit: cover; object-position: top; display: block; background: #fff; }
  /* Turned with its new top edge kept in view. On its side, the picture's width is the frame's height. */
  .t180 { transform: rotate(180deg); object-position: bottom; }
  span { position: relative; display: block; width: 100%; height: 100%; overflow: hidden; container-type: size; }
  span img { position: absolute; left: 50%; top: 50%; width: 100cqh; height: 100cqw; transform: translate(-50%, -50%) rotate(90deg); object-position: left; } span .t270 { transform: translate(-50%, -50%) rotate(270deg); object-position: right; }
  svg { width: 50%; height: 50%; }
</style>
