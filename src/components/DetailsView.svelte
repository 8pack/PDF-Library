<script>
  // The details panel on another PC: everything can be read, nothing changed.
  import { app, plural, web } from '../lib/state.svelte.js';
  import FactsView from './FactsView.svelte';
  import SavedPages from './SavedPages.svelte';
  let { picked } = $props();
  const one = $derived(picked[0] ?? app.byId.get(app.sel));
  const when = (t) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
</script>
<aside>
  {#if one}
    <strong class="break">{one.name}</strong><span class="muted">{one.folder}{one.pages ? ' · ' + plural(one.pages, 'page') : ''}</span>
    {#if one.state === 'offline'}<span class="warn">{web ? 'Its folder isn’t connected.' : 'Its folder can’t be reached.'}</span>
    {:else if one.state === 'missing'}<span class="warn">This file is missing.</span>
    {:else}<a href="#/view/{one.id}">Open PDF →</a>{/if}
    {#if one.problem}<span class="warn">{one.problem === 'password' ? 'This PDF has a password, so it can’t be searched. You can still open it.' : 'This PDF couldn’t be read. It may be damaged.'}</span>{/if}
    <FactsView {one}>{#snippet first()}<SavedPages manual={one} />{/snippet}</FactsView>
    <span class="muted">Added {when(one.addedAt)}</span>
  {:else}<span class="muted">Choose a PDF to see its details.</span>{/if}
</aside>
<style>
  aside { flex: 0 0 290px; height: 100%; overflow: hidden auto; padding: 20px; border-left: 1px solid var(--line); background: var(--page); display: flex; flex-direction: column; gap: 12px; }
</style>
