<script>
  // Sets the device on every chosen PDF at once. Unlike the single field it waits for the button, as it can replace several values.
  import { app } from '../lib/state.svelte.js';
  let { items, ondone = () => {} } = $props();
  const list = 'devices-' + Math.random().toString(36).slice(2), collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
  const known = $derived([...new Set(app.manuals.map((m) => m.device.trim()).filter(Boolean))].sort(collator.compare));
  const now = $derived([...new Set(items.map((m) => m.device.trim()))]), same = $derived(now.length === 1 ? now[0] : '');
  let draft = $state(null); // Null until something is typed.
  const value = $derived((draft ?? same).trim()), changes = $derived(items.some((m) => m.device !== value));
  async function set(device) { const chosen = items.map((m) => m.id); draft = null; ondone(); await app.setDevice(chosen, device); }
</script>
<form onsubmit={(e) => { e.preventDefault(); if (value && changes) set(value); }}>
  <input class="wide" {list} value={draft ?? same} oninput={(e) => (draft = e.target.value)} aria-label="Device for all selected" placeholder={now.length > 1 ? 'Different devices' : 'Device, such as Terrace heater'} maxlength="200" autocomplete="off">
  <datalist id={list}>{#each known as d (d)}<option value={d}></option>{/each}</datalist>
  <div class="row"><button class="primary" disabled={!value || !changes}>Set device{items.length > 1 ? ` on ${items.length}` : ''}</button>
    {#if now.some(Boolean)}<button type="button" onclick={() => set('')}>Clear device</button>{/if}</div>
</form>
<style>form { display: flex; flex-direction: column; gap: 8px; width: 100%; max-width: 320px; }</style>
