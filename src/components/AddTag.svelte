<script>
  import { app } from '../lib/state.svelte.js';
  import { tint } from '../lib/icons.js';
  import { sameTag } from '../lib/tags.js';
  import Swatches from './Swatches.svelte';
  import TagIcon from './TagIcon.svelte';
  // onadd gets { name, color, recolour } (color as in icons.js), for app.makeTag or app.tagNew.
  let { onadd, placeholder = 'Add tag + Enter', label = 'Add tag' } = $props();
  const list = 'tags-' + Math.random().toString(36).slice(2), GREY = 7;
  let name = $state(''), color = $state(GREY), recolour = $state(false);
  const old = $derived(name.trim() ? sameTag(app.tags, name) : null);
  function add(e) { e.preventDefault(); if (!name.trim()) return; onadd({ name: name.trim(), color, recolour: !!old && recolour }); name = ''; color = GREY; recolour = false; }
</script>
<form onsubmit={add}>
  <input class="wide" bind:value={name} oninput={() => { if (recolour) { recolour = false; color = GREY; } }} aria-label={label} {placeholder} {list} maxlength="60" autocomplete="off">
  <datalist id={list}>{#each app.tags as t (t.id)}<option value={t.name}></option>{/each}</datalist>
  {#if name.trim()}
    {#if old && !recolour}<div class="row"><span class="chip mini" style={tint(old)}><TagIcon tag={old} size={12} />{old.name}</span><button type="button" class="small" onclick={() => { color = old.color; recolour = true; }}>Change colour…</button></div>
    {:else}
      <Swatches value={color} onpick={(c) => (color = c)} label={old ? 'New colour everywhere' : 'Colour'} />
    {/if}
    <button class="primary">{old && recolour ? 'Add and recolour' : 'Add tag'}</button>
  {/if}
</form>
<style>
  form { display: flex; flex-direction: column; gap: 8px; width: 100%; max-width: 320px; }
  .small { min-height: 28px; padding: 0 8px; font-size: 12px; }
</style>
