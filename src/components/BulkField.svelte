<script>
  // Sets the device or the brand on every chosen PDF at once. Unlike the single field it waits for the button, as it can replace several values.
  import { app } from '../lib/state.svelte.js';
  let { items, field = 'device', ondone = () => {} } = $props();
  const list = field + 's-' + Math.random().toString(36).slice(2), collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
  const known = $derived([...new Set(app.manuals.map((m) => m[field].trim()).filter(Boolean))].sort(collator.compare));
  const now = $derived([...new Set(items.map((m) => m[field].trim()))]), same = $derived(now.length === 1 ? now[0] : '');
  let draft = $state(null); // Null until something is typed.
  const value = $derived((draft ?? same).trim()), changes = $derived(items.some((m) => m[field] !== value));
  async function set(to) { const chosen = items.map((m) => m.id); draft = null; ondone(); await app.setField(chosen, field, to); }
</script>
<form onsubmit={(e) => { e.preventDefault(); if (value && changes) set(value); }}>
  <input class="wide" {list} value={draft ?? same} oninput={(e) => (draft = e.target.value)} aria-label="{field === 'brand' ? 'Brand' : 'Device'} for all selected" placeholder={now.length > 1 ? `Different ${field}s` : field === 'brand' ? 'Brand, such as Bosch' : 'Device, such as Terrace heater'} maxlength="200" autocomplete="off">
  <datalist id={list}>{#each known as d (d)}<option value={d}></option>{/each}</datalist>
  <div class="row"><button class="primary" disabled={!value || !changes}>Set {field}{items.length > 1 ? ` on ${items.length}` : ''}</button>
    {#if now.some(Boolean)}<button type="button" onclick={() => set('')}>Clear {field}</button>{/if}</div>
</form>
<style>form { display: flex; flex-direction: column; gap: 8px; width: 100%; max-width: 320px; }</style>
