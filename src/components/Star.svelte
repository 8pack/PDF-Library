<script>
  import { app, viewing } from '../lib/state.svelte.js';
  import { PATH } from '../lib/icons.js';
  let { manual, size = 18, class: cls = '' } = $props();
  let moved = $state('');
  function flip() { moved = manual.favourite ? 'drop' : 'pop'; app.favourite([manual.id], !manual.favourite); }
</script>
{#if !viewing}<button class={[`${cls} ${moved}`, { on: manual.favourite }]} onclick={flip} aria-label="Favourite {manual.name}" aria-pressed={manual.favourite}>
  <svg width={size} height={size} viewBox="0 0 24 24" fill={manual.favourite ? 'currentColor' : 'none'} stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d={PATH.star} /></svg>
</button>
{:else if manual.favourite}<span class={[cls, 'on']} role="img" aria-label="Favourite"><svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d={PATH.star} /></svg></span>{/if}
<style>
  button, span { width: 32px; height: 32px; min-height: 32px; padding: 0; display: inline-flex; align-items: center; justify-content: center; border: 0; border-radius: 50%; background: none; color: var(--text); }
  .on { color: var(--star); }
  .corner { position: absolute; top: 6px; right: 6px; background: var(--ctl); opacity: 0; transform: scale(.3) rotate(-60deg); transition: opacity .2s ease, transform .3s cubic-bezier(.3,1.6,.5,1); }
  :global(.card:hover) .corner, :global(.card:has(:focus-visible)) .corner, .corner.on { opacity: 1; transform: none; }
  @media (hover: none) { .corner { opacity: 1; transform: none; } }
</style>
