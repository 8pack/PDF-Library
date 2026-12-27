<script>
  import { media } from '../lib/media.svelte.js';
  import { ICON } from '../lib/icons.js';
  let { tag, size = 14 } = $props();
</script>
{#if tag.image}<img src={tag.image} width={size} height={size} alt="" style="object-fit:contain">
{:else if tag.asset}<img src={media('/assets/' + tag.asset)} width={size} height={size} alt="" style="object-fit:contain">
{:else if tag.icon !== 'None' && ICON[tag.icon]}<svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={ICON[tag.icon]} /></svg>{/if}
