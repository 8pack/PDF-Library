<script>
  // The name and note of a saved page, or the colour and note of a highlight. They save themselves.
  import { untrack } from 'svelte';
  import { COLORS } from '../lib/marks.js';
  import Field from './Field.svelte';
  let { saved, sheet = false, style, onsave, onremove, onclose } = $props();
  const { page, id, color } = untrack(() => saved), which = color ? { id } : { page }; // What is still unsaved as this closes belongs to this page, whichever is shown by then.
</script>
<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class={['noting', { rise: sheet, sheet }]} {style} role="group" aria-label={saved.color ? 'Highlight' : 'Saved page'} onkeydown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onclose(); } }}>
  {#if saved.color}<strong>Highlight on page {page}</strong><span class="muted quote">{saved.text}</span>
  <div class="row" role="group" aria-label="Colour">{#each COLORS as c (c)}<button class="color {c}" aria-label={c} title={c} aria-pressed={saved.color === c} onclick={() => onsave({ id, color: c })}></button>{/each}</div>
  {:else}<strong>Page {page} is saved</strong>
  <Field label="Name" maxlength="200" value={saved.label} onsave={(label) => onsave({ ...which, label })} />{/if}
  <Field label="Note" rows={4} maxlength="5000" placeholder="Torque 25 Nm, use the long bolts…" value={saved.note ?? ''} onsave={(note) => onsave({ ...which, note })} />
  <div class="row"><button onclick={onremove}>Remove</button><span class="grow"></span><button class="primary" onclick={onclose}>Done</button></div>
</div>
<style>
  .noting { position: fixed; z-index: 21; display: flex; flex-direction: column; gap: 12px; width: 320px; padding: 14px; background: var(--ctl); border: 1px solid var(--ctlline); border-radius: 8px; box-shadow: 0 10px 30px rgba(0,0,0,.6); }
  .quote { max-height: 5.6em; overflow: auto; font-size: 13px; } .color { width: 32px; min-height: 32px; padding: 0; border-radius: 50%; background: var(--hl); } .color[aria-pressed=true] { outline: 2px solid var(--text); outline-offset: 2px; }
  .sheet { inset: auto 0 0; width: auto; border-width: 1px 0 0; border-radius: 14px 14px 0 0; box-shadow: 0 -10px 30px rgba(0,0,0,.5); } .sheet button { min-height: 44px; }
</style>
