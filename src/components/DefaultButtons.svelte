<script>
  // Add to and Remove from Default, for the chosen PDFs. PC app only. Both ask first, in DefaultDialog.
  import { app } from '../lib/state.svelte.js';
  let { items, role = undefined, onask = () => {} } = $props();
  const add = $derived(app.pub ? items.filter((m) => m.state === 'ok' && !app.isPublic(m)) : []), remove = $derived(app.pub ? items.filter((m) => app.isPublic(m)) : []);
  const label = (list) => (items.length > 1 ? ` (${list.length})` : '');
  function ask(on, list) { onask(); app.asking = { on, items: list }; }
</script>
{#if add.length}<button {role} onclick={() => ask(true, add)}>Add to Default{label(add)}…</button>{/if}
{#if remove.length}<button {role} onclick={() => ask(false, remove)}>Remove from Default{label(remove)}…</button>{/if}
<style>[role=menuitem] { text-align: left; border: 0; background: none; } [role=menuitem]:hover { background: var(--active); }</style>
