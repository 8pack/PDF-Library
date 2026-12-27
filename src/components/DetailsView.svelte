<script>
  // The details panel on another PC: everything can be read, nothing changed.
  import { app, openAt, plural, web } from '../lib/state.svelte.js';
  import { tint } from '../lib/icons.js';
  import { warranty } from '../lib/filter.js';
  let { picked } = $props();
  const one = $derived(picked[0] ?? app.byId.get(app.sel)), tags = $derived(one ? app.allTags(one) : []);
  const when = (t) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  const info = $derived(one ? [['Brand', one.brand], ['Model number', one.model], ['Device', one.device], ['Warranty ends', one.warranty && when(one.warranty + 'T12:00')]].filter(([, v]) => v) : []);
</script>
<aside>
  {#if one}
    <strong class="break">{one.name}</strong><span class="muted">{one.folder}{one.pages ? ' · ' + plural(one.pages, 'page') : ''}</span>
    {#if one.state === 'offline'}<span class="warn">{web ? 'Its folder isn’t connected.' : 'The drive that holds this manual is unplugged.'}</span>
    {:else if one.state === 'missing'}<span class="warn">This file is missing.</span>
    {:else}<a href="#/view/{one.id}">Open manual →</a>{/if}
    {#if one.problem}<span class="warn">{one.problem === 'password' ? 'This PDF has a password, so it can’t be searched. You can still open it.' : 'This PDF couldn’t be read. It may be damaged.'}</span>{/if}
    {#if one.favourite}<span>★ Favourited</span>{/if}
    {#if one.saved.length}<span class="cap">Saved pages</span><div class="col" style="gap:4px">{#each one.saved as s (s.id)}<button class="nav" disabled={one.state !== 'ok'} onclick={() => openAt(one.id, s.page)}><span class="grow break">{s.label}</span><span class="muted">p. {s.page}</span></button>{/each}</div>{/if}
    {#if tags.length}<span class="cap">Tags</span><div class="row">{#each tags as t (t.id)}<span class="chip mini" style={tint(t)}>{t.name}</span>{/each}</div>{/if}
    {#if info.length}<span class="cap">Product info</span>{#each info as [k, v] (k)}<span class="break"><span class="muted">{k}:</span> {v}</span>{/each}{/if}
    {#if warranty(one)}<span class="warn">{warranty(one)}</span>{/if}
    {#if one.notes}<span class="cap">Notes</span><span class="break" style="white-space:pre-wrap">{one.notes}</span>{/if}
    <span class="muted">Added {when(one.addedAt)}</span>
  {:else}<span class="muted">Choose a manual to see its details.</span>{/if}
</aside>
<style>
  aside { flex: 0 0 290px; height: 100%; overflow: hidden auto; padding: 20px; border-left: 1px solid var(--line); background: var(--page); display: flex; flex-direction: column; gap: 12px; }
</style>
