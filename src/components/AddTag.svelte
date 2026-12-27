<script>
  import { app } from '../lib/state.svelte.js';
  import { COLORS, colorOf, tint } from '../lib/icons.js';
  import { sameTag } from '../lib/tags.js';
  import TagIcon from './TagIcon.svelte';
  // onadd gets { name, color, recolour }, for app.makeTag or app.tagNew.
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
    {#if old && !recolour}<div class="row"><span class="chip mini" style={tint(old)}><TagIcon tag={old} size={12} />{old.name}</span><button type="button" class="small" onclick={() => { color = COLORS.indexOf(colorOf(old)); recolour = true; }}>Change colour…</button></div>
    {:else}
      <fieldset><legend class="muted">{old ? 'New colour everywhere' : 'Colour'}: {COLORS[color].name}</legend>
        {#each COLORS as c, i (c.name)}<label title={c.name} style="background:{c.back};color:{c.ink}"><input type="radio" name={list + 'c'} value={i} bind:group={color} aria-label={c.name}><span></span></label>{/each}</fieldset>
    {/if}
    <button class="primary">{old && recolour ? 'Add and recolour' : 'Add tag'}</button>
  {/if}
</form>
<style>
  form { display: flex; flex-direction: column; gap: 8px; width: 100%; max-width: 320px; }
  fieldset { display: flex; flex-wrap: wrap; gap: 6px; min-width: 0; margin: 0; padding: 0; border: 0; } legend { padding: 0 0 6px; font-size: 13px; }
  label { position: relative; display: grid; place-items: center; width: 30px; height: 30px; border: 2px solid transparent; border-radius: 50%; cursor: pointer; }
  label:hover { border-color: currentColor; } label:has(:checked) { border-color: var(--ring); } label:has(:focus-visible) { outline: 2px solid var(--accent); outline-offset: 2px; }
  label input { position: absolute; inset: 0; margin: 0; opacity: 0; cursor: pointer; } label span { width: 14px; height: 14px; border-radius: 50%; background: currentColor; }
  .small { min-height: 28px; padding: 0 8px; font-size: 12px; }
</style>
