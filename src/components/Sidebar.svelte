<script>
  import { app, viewing, web } from '../lib/state.svelte.js';
  import { PATH, tint } from '../lib/icons.js';
  import { inNav } from '../lib/filter.js';
  import TagIcon from './TagIcon.svelte';
  import Look from './Look.svelte';
  import Jobs from './Jobs.svelte';
  let look = $state(false);
  const places = $derived([...app.folders.filter((f) => f.kind === 'default').map((f) => [f.id, f.name]), ['all', 'All PDFs'], ['fav', '★ Favourites'], ['recent', 'Recently opened'], ...app.folders.filter((f) => f.kind === 'folder' || (f.kind === 'inbox' && f.count)).map((f) => [f.id, f.name + (f.offline ? (web ? ' (not connected)' : ' (unplugged)') : '')])]
    .map(([key, label]) => ({ key, label, n: app.manuals.reduce((n, m) => n + inNav(m, key), 0) })));
</script>
<svelte:window onkeydown={(e) => { if (e.key === 'Escape') look = false; }} />
<nav>
  <div class="row" style="flex-wrap:nowrap"><strong class="grow" style="font-size:17px">Personal PDF Library</strong>
    <a class="gear" href={viewing ? '#/settings/look' : '#/settings/folders'} aria-label="Settings" title="Settings"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={PATH.gear} /></svg></a></div>
  <span class="cap">Folders</span>
  <div class="places">
    {#each places as p (p.key)}<button class="nav" aria-pressed={app.nav === p.key} onclick={() => (app.nav = p.key)}><span class="grow break">{p.label}</span><span class="muted">{p.n}</span></button>{/each}
    {#if !viewing}<a class="nav" href="#/settings/folders">+ Manage folders</a>{/if}
  </div>
  <span class="cap">Filter by tag</span>
  <div class="row">{#each app.allKnown as t (t.id)}<button class="chip" style={tint(t)} aria-pressed={app.tagFilter.includes(t.id)} onclick={() => app.toggleFilter(t.id)}><TagIcon tag={t} />{t.name}</button>{:else}<span class="muted">{viewing ? 'No tags yet.' : 'Tags you add show up here.'}</span>{/each}</div>
  {#if viewing}<span class="muted">View only. Changes are made on the main PC.</span>{:else}<a href="#/settings/tags">Edit tags and icons</a>{/if}
  <div class="foot">
    {#if app.remind}<div class="remind"><span>Your tags and notes are kept only in this browser.</span><div class="row"><button onclick={() => app.exportBackup()}>Export backup</button><button class="plain" onclick={() => app.later(7)}>Later</button></div></div>{/if}
    <Jobs />
    {#if look}<button class="backdrop" aria-label="Close appearance" onclick={() => (look = false)}></button><div class="look rise" role="dialog" aria-label="Appearance"><Look compact /></div>{/if}
    <div class="row" style="flex-wrap:nowrap"><button class="row grow" onclick={() => (look = !look)} aria-expanded={look} style="flex-wrap:nowrap"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d={PATH.look} /></svg>Appearance</button>
      <a class="gear" style="margin:0" href="#/settings/look" aria-label="Appearance settings" title="Appearance settings"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d={PATH.tune} /></svg></a></div>
  </div>
</nav>
<style>
  nav { flex: 0 0 260px; height: 100%; overflow: hidden auto; padding: 20px 20px 0; background: var(--panel); display: flex; flex-direction: column; gap: 14px; }
  .places { display: flex; flex-direction: column; gap: 4px; }
  .foot { margin-top: auto; position: sticky; bottom: 0; z-index: 23; display: flex; flex-direction: column; gap: 10px; padding: 10px 0 14px; background: var(--panel); }
  .remind { display: flex; flex-direction: column; gap: 8px; padding: 10px; font-size: 13px; background: var(--card); border: 1px solid var(--line); border-radius: 8px; }
  .look { position: absolute; bottom: calc(100% - 4px); left: 0; right: 0; z-index: 22; display: flex; flex-direction: column; gap: 8px; padding: 10px; background: var(--card); border: 1px solid var(--ctlline); border-radius: 12px; box-shadow: 0 12px 32px rgba(0,0,0,.4); }
  .gear { flex: none; display: flex; align-items: center; justify-content: center; width: 36px; height: 36px; margin: -8px -8px -8px 0; border-radius: 8px; }
  :global([data-shape=pill]) nav { border-radius: 0 28px 28px 0; }
</style>
