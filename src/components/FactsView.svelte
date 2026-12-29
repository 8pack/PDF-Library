<script>
  // What is known about one PDF, on another PC: everything can be read, nothing changed.
  import { app } from '../lib/state.svelte.js';
  import { tint } from '../lib/icons.js';
  import { INFO, warranty } from '../lib/filter.js';
  let { one, first } = $props();
  const tags = $derived(app.allTags(one));
  const when = (t) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  const info = $derived([...INFO.map(([k, label]) => [label, one[k]]), ['Warranty ends', one.warranty && when(one.warranty + 'T12:00')]].filter(([, v]) => v));
</script>
{#if one.favourite}<span>★ Favourited</span>{/if}
{@render first?.()}
{#if tags.length}<hr><span class="cap">Tags</span><div class="row">{#each tags as t (t.id)}<span class="chip mini" style={tint(t)}>{t.name}</span>{/each}</div>{/if}
{#if info.length || one.notes}<hr>{/if}
{#if info.length}<span class="cap">Product info</span>{#each info as [k, v] (k)}<span class="break"><span class="muted">{k}:</span> {v}</span>{/each}{/if}
{#if warranty(one)}<span class="warn">{warranty(one)}</span>{/if}
{#if one.notes}<span class="cap">Notes</span><span class="break" style="white-space:pre-wrap">{one.notes}</span>{/if}
{#if !tags.length && !info.length && !one.notes}<span class="muted">No tags, product info or notes yet.</span>{/if}
