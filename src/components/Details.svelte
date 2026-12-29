<script>
  import { api, app, plural, web } from '../lib/state.svelte.js';
  import { tint } from '../lib/icons.js';
  import SavedPages from './SavedPages.svelte';
  import AddTag from './AddTag.svelte';
  import BulkField from './BulkField.svelte';
  import DefaultButtons from './DefaultButtons.svelte';
  import Facts from './Facts.svelte';
  let { picked, order } = $props();
  const one = $derived(picked.length > 1 || (app.multi && !picked.length) ? null : picked[0] ?? app.byId.get(app.sel));
  const ids = $derived(picked.map((m) => m.id)), shared = $derived(app.tags.filter((t) => picked.length && picked.every((m) => m.tags.includes(t.id))));
  const home = $derived(one?.state === 'offline' ? app.folders.find((f) => f.id === one.folderId && f.kind === 'folder') : null);
  let asking = $state(null);
  async function forget(m) { asking = null; await app.try(async () => { await api('DELETE', '/manuals/' + m.id); app.say(`Removed “${m.name}” from the library.`); app.refresh(); }); }
</script>
<aside>
  {#if picked.length > 1 || app.multi}
    <strong>{picked.length} selected</strong>
    {#if picked.length}
      <span class="cap">Shared tags</span><div class="row">{#each shared as t (t.id)}<button class="chip" style={tint(t)} onclick={() => app.untag(ids, t.id)}>{t.name} ×</button>{:else}<span class="muted">None</span>{/each}</div>
      <span class="cap">Add to all</span><div class="row">{#each app.tags.filter((t) => !shared.includes(t)) as t (t.id)}<button class="chip" style={tint(t)} onclick={() => app.tag(ids, { add: [t.id] })}>+ {t.name}</button>{/each}</div>
      <AddTag onadd={(t) => app.tagNew(ids, t)} placeholder="New tag + Enter" />
      <hr><span class="cap">Device for all</span><BulkField items={picked} />
      <span class="cap">Brand for all</span><BulkField items={picked} field="brand" />
      <hr><button onclick={() => app.favourite(ids, true)}>★ Favourite all</button>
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
      {:else}<a href="#/view/{one.id}">Open PDF →</a>{#if one.lost}<span class="break muted">Opens from {one.folder}. The original is no longer at {one.lost}</span><button onclick={() => app.relocate(one)}>{web ? 'Choose the folder it’s in…' : 'Relocate original…'}</button>{/if}{/if}
      {#if one.problem}<span class="warn">{one.problem === 'password' ? 'This PDF has a password, so it has no thumbnail and can’t be searched. You can still open it.' : 'This PDF couldn’t be read. It may be damaged.'}</span>{/if}
      <Facts {one}>{#snippet first()}<SavedPages manual={one} />{/snippet}</Facts>
    {/key}
  {:else}<span class="muted">Choose a PDF to see its details.</span>{/if}
</aside>
<style>
  aside { flex: 0 0 290px; height: 100%; overflow: hidden auto; padding: 20px; border-left: 1px solid var(--line); background: var(--page); display: flex; flex-direction: column; gap: 12px; }
</style>
