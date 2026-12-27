<script>
  import { media } from '../lib/media.svelte.js';
  import { PATH } from '../lib/icons.js';
  let { manual } = $props();
  let failed = $state(null);
  const src = $derived(media(manual.thumb.kind === 'image' ? '/assets/' + manual.thumb.asset : manual.thumb.kind === 'page' && manual.thumb.ready ? `/manuals/${manual.id}/thumb?v=${manual.thumb.v}` : null));
</script>
{#if src && failed !== src}<img {src} alt="" loading="lazy" decoding="async" draggable="false" onerror={() => (failed = src)}>
{:else}<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d={PATH.file} /></svg>{/if}
<style>
  img { width: 100%; height: 100%; object-fit: cover; object-position: top; display: block; background: #fff; }
  svg { width: 50%; height: 50%; }
</style>
