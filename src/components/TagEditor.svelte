<script>
  import { api, app, plural } from '../lib/state.svelte.js';
  import { findIcons, tint } from '../lib/icons.js';
  import { uploadPicture } from '../lib/upload.js';
  import Swatches from './Swatches.svelte';
  import Field from './Field.svelte';
  import TagIcon from './TagIcon.svelte';
  let cur = $state(null), name = $state(''), find = $state('');
  const icons = $derived(findIcons(find));
  const tag = $derived(app.tagById.get(cur) ?? app.tags[0]);
  const uses = $derived(tag ? app.manuals.filter((m) => app.allTags(m).includes(tag) && !(app.choice.hideDefault && !app.shows(m, 'all'))).length : 0); // Also those that get it from their folder.
  const save = (patch, id = tag.id) => app.try(async () => { app.tags = (await api('PATCH', '/tags/' + id, patch)).tags; });
  async function add(e) { e.preventDefault(); await app.try(async () => { const r = await api('POST', '/tags', { name }); app.tags = r.tags; cur = r.id; name = ''; }); }
  async function del() {
    await app.try(async () => { const snap = await api('DELETE', '/tags/' + tag.id); await app.load(); app.say(`Deleted “${snap.tag.name}”`, () => app.try(async () => { const r = await api('POST', '/tags/restore', snap); await app.load(); cur = r.id; })); });
  }
  async function icon(e) { const f = e.target.files[0]; e.target.value = ''; if (f) await app.try(async () => save({ asset: await uploadPicture(f, 128) })); }
</script>
<h1>Tags and icons</h1>
<div class="row">{#each app.tags as t (t.id)}<button class="chip" style={tint(t)} aria-pressed={t === tag} onclick={() => (cur = t.id)}><TagIcon tag={t} />{t.name}</button>{/each}</div>
<form class="row" onsubmit={add}><input aria-label="New tag name" placeholder="New tag name" maxlength="60" bind:value={name}><button disabled={!name.trim()}>+ New tag</button></form>
{#if tag}
  {#key tag.id}<div class="row" style="align-items:end;gap:16px"><Field label="Name" value={tag.name} maxlength="60" onsave={(v) => { const id = tag.id; if (v.trim()) save({ name: v }, id); }} /><span class="chip" style="{tint(tag)};padding:0 14px"><TagIcon {tag} size={16} />{tag.name}</span><span class="muted">On {plural(uses, 'PDF')}</span></div>{/key}
  {#key tag.id}<Swatches value={tag.color} onpick={(color) => save({ color })} />{/key}
  <span class="muted">The text and icon take a readable shade of the colour you choose.</span>
  <div class="row"><span class="cap">Icon</span><input type="search" bind:value={find} aria-label="Search icons" placeholder="Search icons, such as engine or kitchen" style="flex:0 1 320px"><span class="muted" role="status">{find.trim() ? plural(icons.length, 'icon') : ''}</span></div>
  <div class="icons">{#each icons as { name: n, d } (n)}<button class="big" aria-pressed={!tag.asset && tag.icon === n} onclick={() => save({ icon: n })}><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path {d} /></svg>{n}</button>{:else}<span class="muted" style="grid-column:1/-1">No icon matches “{find.trim()}”. Try another word, or upload your own below.</span>{/each}</div>
  <label>Upload a custom icon (SVG or PNG) <input type="file" accept=".svg,.png,image/svg+xml,image/png" onchange={icon}></label>
  <div><button onclick={del}>Delete tag</button></div>
{/if}
<style>
  .icons { display: grid; grid-template-columns: repeat(auto-fill, minmax(76px, 1fr)); gap: 8px; }
  .icons button { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; height: 62px; padding: 2px; font-size: 11px; } .icons button[aria-pressed=true] { background: var(--active); }
</style>
