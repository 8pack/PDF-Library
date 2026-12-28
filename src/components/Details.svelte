<script>
  import { api, app, openAt, plural, web } from '../lib/state.svelte.js';
  import { tint } from '../lib/icons.js';
  import { warranty } from '../lib/filter.js';
  import { uploadPicture } from '../lib/upload.js';
  import AddTag from './AddTag.svelte';
  import BulkDevice from './BulkDevice.svelte';
  import DefaultButtons from './DefaultButtons.svelte';
  import Field from './Field.svelte';
  import TagIcon from './TagIcon.svelte';
  let { picked, order } = $props();
  const INFO = [['brand', 'Brand', 'Used by Group by brand'], ['model', 'Model number'], ['device', 'Device', 'Used by Group by device']];
  const one = $derived(picked.length > 1 || (app.multi && !picked.length) ? null : picked[0] ?? app.byId.get(app.sel));
  const own = $derived(one ? one.tags.map((t) => app.tagById.get(t)).filter(Boolean) : []), fromFolder = $derived(one ? app.fromFolders(one).map((t) => app.tagById.get(t)).filter(Boolean) : []);
  const fixed = $derived(one ? app.fixedOn(one) : []);
  const ids = $derived(picked.map((m) => m.id)), shared = $derived(app.tags.filter((t) => picked.length && picked.every((m) => m.tags.includes(t.id))));
  const when = (t) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  const home = $derived(one?.state === 'offline' ? app.folders.find((f) => f.id === one.folderId && f.kind === 'folder') : null);
  let file = $state(), asking = $state(null);
  async function picture(e) { const f = e.target.files[0]; e.target.value = ''; const id = one.id; if (f) await app.try(async () => app.update(id, { thumb: { kind: 'image', asset: await uploadPicture(f, 900) } })); }
  async function forget(m) { asking = null; await app.try(async () => { await api('DELETE', '/manuals/' + m.id); app.say(`Removed “${m.name}” from the library.`); app.refresh(); }); }
</script>
<aside>
  {#if picked.length > 1 || app.multi}
    <strong>{picked.length} selected</strong>
    {#if picked.length}
      <span class="cap">Shared tags</span><div class="row">{#each shared as t (t.id)}<button class="chip" style={tint(t)} onclick={() => app.untag(ids, t.id)}>{t.name} ×</button>{:else}<span class="muted">None</span>{/each}</div>
      <span class="cap">Add to all</span><div class="row">{#each app.tags.filter((t) => !shared.includes(t)) as t (t.id)}<button class="chip" style={tint(t)} onclick={() => app.tag(ids, { add: [t.id] })}>+ {t.name}</button>{/each}</div>
      <AddTag onadd={(t) => app.tagNew(ids, t)} placeholder="New tag + Enter" />
      <span class="cap">Device for all</span><BulkDevice items={picked} />
      <button onclick={() => app.favourite(ids, true)}>★ Favourite all</button>
      <DefaultButtons items={picked} />
    {/if}
    <button onclick={() => (app.picked = new Set(order))}>Select all</button>
    <button onclick={() => { app.picked = new Set(); app.multi = false; }}>Clear selection</button>
  {:else if one}
    {#key one.id}
      <strong class="break">{one.name}</strong><span class="muted">{one.folder}{one.pages ? ' · ' + plural(one.pages, 'page') : ''}</span>
      {#if one.state === 'offline'}<span class="warn">{web ? 'Its folder isn’t connected. Tags and details are kept.' : home?.gone ? 'Its folder can’t be found. Tags and details are kept.' : 'This drive is unplugged. Tags and details are kept.'}</span>{#if home}<button onclick={() => app.relocateFolder(home)}>Relocate folder…</button>{/if}
      {:else if one.state === 'missing'}<span class="warn">This file is missing. Its tags and details are kept, and come back if the file does.</span><span class="break muted">Was at {one.lost ?? one.path}</span>
        <button class="primary" onclick={() => app.relocate(one)}>{web ? 'Choose the folder it’s in…' : 'Relocate…'}</button>
        {#if asking === one.id}<div class="panel col"><span>Remove this record, with its tags, notes and saved pages? This can’t be undone.</span><div class="row"><button onclick={() => forget(one)}>Remove</button><button onclick={() => (asking = null)}>Keep</button></div></div>{:else}<button onclick={() => (asking = one.id)}>Remove from library…</button>{/if}
      {:else}<a href="#/view/{one.id}">Open manual →</a>{#if one.lost}<span class="break muted">Opens from {one.folder}. The original is no longer at {one.lost}</span><button onclick={() => app.relocate(one)}>{web ? 'Choose the folder it’s in…' : 'Relocate original…'}</button>{/if}{/if}
      {#if one.problem}<span class="warn">{one.problem === 'password' ? 'This PDF has a password, so it has no thumbnail and can’t be searched. You can still open it.' : 'This PDF couldn’t be read. It may be damaged.'}</span>{/if}
      <button onclick={() => app.favourite([one.id], !one.favourite)}>{one.favourite ? '★ Favourited' : '☆ Add to favourites'}</button>
      {#if one.saved.length}<span class="cap">Saved pages</span><div class="col" style="gap:4px">{#each one.saved as s (s.id)}<button class="nav" disabled={one.state !== 'ok'} onclick={() => openAt(one.id, s.page)}><span class="grow break">{s.label}</span><span class="muted">p. {s.page}</span></button>{/each}</div>{/if}
      <span class="cap">Tags</span><div class="row">{#each own as t (t.id)}<button class="chip" style={tint(t)} title="Remove {t.name}" onclick={() => app.untag([one.id], t.id)}>{t.name} ×</button>{/each}</div>
      <AddTag onadd={(t) => app.tagNew([one.id], t)} />
      {#if fromFolder.length}<span class="cap">From folder</span><div class="row">{#each fromFolder as t (t.id)}<span class="chip mini" style={tint(t)}>{t.name}</span>{/each}</div>{/if}
      {#if fixed.length}<span class="cap">From this website</span><div class="row">{#each fixed as t (t.id)}<span class="chip mini" style={tint(t)}><TagIcon tag={t} size={12} />{t.name}</span>{/each}</div>{/if}
      <details open><summary>Product info</summary><div class="col">
        {#each INFO as [k, label, placeholder] (k)}{#if one.given?.[k]}<span class="break"><span class="muted">{label}</span><br>{one[k]}</span>{:else}<Field {label} value={one[k]} {placeholder} onsave={(v) => app.update(one.id, { [k]: v })} />{/if}{/each}
        {#if one.given}<span class="muted">Product info that came with this website can’t be changed.</span>{/if}
        <Field label="Warranty ends" type="date" value={one.warranty} onsave={(v) => app.update(one.id, { warranty: v })} />
        {#if warranty(one)}<span class="warn">{warranty(one)}</span>{/if}</div></details>
      <details open><summary>Notes</summary><Field label="" aria-label="Notes" rows={4} placeholder="Filter part number, last descaled…" value={one.notes} onsave={(v) => app.update(one.id, { notes: v })} /></details>
      <details><summary>Thumbnail</summary><div class="col">
        <label><input type="radio" name="thumb" checked={one.thumb.kind === 'page' && one.thumb.page === 1} onchange={() => app.update(one.id, { thumb: { kind: 'page', page: 1 } })}> First page (default)</label>
        <label><input type="radio" name="thumb" checked={one.thumb.kind === 'page' && one.thumb.page > 1} onchange={() => app.update(one.id, { thumb: { kind: 'page', page: Math.min(2, one.pages ?? 2) } })}> Page <input type="number" aria-label="Thumbnail page" min="1" max={one.pages} value={one.thumb.page} style="width:80px" onchange={(e) => app.update(one.id, { thumb: { kind: 'page', page: Math.max(1, Math.trunc(Number(e.target.value)) || 1) } })}></label>
        <label><input type="radio" name="thumb" checked={one.thumb.kind === 'image'} disabled={!one.thumb.asset} onchange={() => app.update(one.id, { thumb: { kind: 'image' } })}> Custom image</label>
        <button onclick={() => file.click()}>Choose image…</button><input type="file" accept="image/*" hidden bind:this={file} onchange={picture}>
        <label><input type="radio" name="thumb" checked={one.thumb.kind === 'icon'} onchange={() => app.update(one.id, { thumb: { kind: 'icon' } })}> Default icon</label></div></details>
      <details><summary>File</summary><div class="col"><span class="break muted">{one.path}</span>{#each one.copies as c}<span class="break muted">Also at {c}</span>{/each}
        <span class="muted">Added {when(one.addedAt)}{one.openedAt ? ` · opened ${when(one.openedAt)}` : ''}</span>{#if !web}<button disabled={one.state !== 'ok'} onclick={() => app.reveal(one)}>Show in Explorer</button>
          {#if app.isPublic(one)}<span class="muted">In Default, which goes public when you press Commit to website.</span>{/if}<DefaultButtons items={[one]} />{/if}</div></details>
    {/key}
  {:else}<span class="muted">Choose a manual to see its details.</span>{/if}
</aside>
<style>
  aside { flex: 0 0 290px; height: 100%; overflow: hidden auto; padding: 20px; border-left: 1px solid var(--line); background: var(--page); display: flex; flex-direction: column; gap: 12px; }
</style>
