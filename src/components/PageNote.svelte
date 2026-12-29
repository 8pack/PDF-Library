<script>
  // The name and note of a saved page. Both save themselves.
  import { untrack } from 'svelte';
  import Field from './Field.svelte';
  let { saved, sheet = false, style, onsave, onremove, onclose } = $props();
  const page = untrack(() => saved.page); // What is still unsaved as this closes belongs to this page, whichever is shown by then.
</script>
<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class={['noting', { rise: sheet, sheet }]} {style} role="group" aria-label="Saved page" onkeydown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onclose(); } }}>
  <strong>Page {page} is saved</strong>
  <Field label="Name" maxlength="200" value={saved.label} onsave={(label) => onsave({ page, label })} />
  <Field label="Note" rows={4} maxlength="5000" placeholder="Torque 25 Nm, use the long bolts…" value={saved.note ?? ''} onsave={(note) => onsave({ page, note })} />
  <div class="row"><button onclick={onremove}>Remove</button><span class="grow"></span><button class="primary" onclick={onclose}>Done</button></div>
</div>
<style>
  .noting { position: fixed; z-index: 21; display: flex; flex-direction: column; gap: 12px; width: 320px; padding: 14px; background: var(--ctl); border: 1px solid var(--ctlline); border-radius: 8px; box-shadow: 0 10px 30px rgba(0,0,0,.6); }
  .sheet { inset: auto 0 0; width: auto; border-width: 1px 0 0; border-radius: 14px 14px 0 0; box-shadow: 0 -10px 30px rgba(0,0,0,.5); } .sheet button { min-height: 44px; }
</style>
