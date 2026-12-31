<script>
  import { app, viewing, web } from '../lib/state.svelte.js';
  import { ends } from '../lib/filter.js';
  import { PATH, tint } from '../lib/icons.js';
  import TagIcon from './TagIcon.svelte';
  import Look from './Look.svelte';
  import Jobs from './Jobs.svelte';
  let { onfolder } = $props(); // Called with the event and the folder when one is right-clicked.
  let look = $state(false);
  const places = $derived([...app.folders.filter((f) => f.kind === 'default' && !app.choice.hideDefault).map((f) => [f.id, f.name]), ['all', 'All PDFs'], ['fav', '★ Favourites'], ['recent', 'Recently opened'], ['warranty', 'Warranties'], ...app.folders.filter((f) => f.kind === 'folder' || (f.kind === 'inbox' && f.count)).map((f) => [f.id, f.name + (f.offline ? (web ? ' (not connected)' : ' (unplugged)') : '')])]
    .map(([key, label]) => ({ key, label, n: app.manuals.reduce((n, m) => n + app.shows(m, key), 0) })));
</script>
<svelte:window onkeydown={(e) => { if (e.key === 'Escape') look = false; }} />
<nav>
  <div class="row" style="flex-wrap:nowrap"><strong class="grow" style="font-size:17px">Personal PDF Library</strong>
    <a class="gear" href={viewing ? '#/settings/look' : '#/settings/folders'} aria-label="Settings" title="Settings"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={PATH.gear} /></svg></a></div>
  <hr><span class="cap">Folders</span>
  <div class="places">
    {#each places as p (p.key)}<div class="place"><button class="nav" aria-pressed={app.nav === p.key} onclick={() => (app.nav = p.key)} oncontextmenu={(e) => { const f = app.folders.find((x) => x.id === p.key); if (f) onfolder?.(e, { title: f.name, path: f.path }); }}><span class="grow break">{p.label}</span><span class="muted">{p.n}</span></button>{#if web && p.key === app.defaultId}{@const on = !!app.choice.withDefault}<button class={['with', { on }]} role="switch" aria-checked={on} aria-label="Include Default in All PDFs" title={on ? 'Default is included in All PDFs. Press to leave it out.' : 'Default is left out of All PDFs. Press to include it.'} onclick={() => app.set({ withDefault: !on })}>{on ? '✓' : '×'}</button>{/if}</div>{/each}
    {#if !viewing}<a class="nav" href="#/settings/folders">+ Manage folders</a>{/if}
  </div>
  {#if app.settings.searches?.length}<hr><span class="cap">Saved searches</span>
  <div class="places">{#each app.settings.searches as s (s.id)}<div class="place"><button class="nav" aria-pressed={app.same(s, app.search)} onclick={() => app.useSearch(s)}><span class="grow break">{s.name}</span></button>{#if !viewing}<button class="plain x" aria-label="Remove the saved search {s.name}" title="Remove" onclick={() => app.dropSearch(s)}>×</button>{/if}</div>{/each}</div>{/if}
  <hr><span class="cap">Filter by tag</span>
  <div class="row">{#each app.usable as t (t.id)}<button class="chip" style={tint(t)} aria-pressed={app.tagFilter.includes(t.id)} onclick={() => app.toggleFilter(t.id)}><TagIcon tag={t} />{t.name}</button>{:else}<span class="muted">{viewing ? 'No tags yet.' : 'Tags you add show up here.'}</span>{/each}</div>
  {#if viewing}<span class="muted">View only. Changes are made on the main PC.</span>{:else}<a href="#/settings/tags">Edit tags and icons</a>{/if}
  <hr class="last">
  <div class="foot">
    <hr>
    {#if app.ending.length}<div class="remind"><span class="break">{app.ending.length === 1 ? `The warranty of “${app.ending[0].name}” ends on ` : `${app.ending.length} warranties end soon, the first on `}{ends(app.ending[0]).replace('Ends ', '')}.</span><div class="row"><button onclick={() => { app.q = ''; app.tagFilter = []; app.nav = 'warranty'; }}>Show</button><button class="plain" onclick={() => app.putAway()}>Got it</button></div></div>{/if}
    {#if app.remind}<div class="remind"><span>Your tags and notes are kept only in this browser.</span><div class="row"><button onclick={() => app.exportBackup()}>Export backup</button><button class="plain" onclick={() => app.later(7)}>Later</button></div></div>{/if}
    <Jobs />
    {#if look}<button class="backdrop" aria-label="Close appearance" onclick={() => (look = false)}></button><div class="look rise" role="dialog" aria-label="Appearance"><Look compact /></div>{/if}
    <div class="row" style="flex-wrap:nowrap"><button class="row grow" onclick={() => (look = !look)} aria-expanded={look} style="flex-wrap:nowrap"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d={PATH.look} /></svg>Appearance</button>
      <button class="gear plain" style="margin:0" onclick={() => (app.guide = true)} aria-label="How it works" title="How it works"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={PATH.help} /></svg></button><a class="gear" style="margin:0" href="#/settings/look" aria-label="Appearance settings" title="Appearance settings"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d={PATH.tune} /></svg></a></div>
  </div>
</nav>
<style>
  nav { flex: 0 0 260px; height: 100%; overflow: hidden auto; padding: 20px 20px 0; background: var(--panel); display: flex; flex-direction: column; gap: 14px; }
  .places { display: flex; flex-direction: column; gap: 4px; }
  .place { display: flex; gap: 4px; align-items: center; } .place .nav { flex: 1; min-width: 0; }
  .x { flex: none; width: 30px; padding: 0; color: var(--muted); }
  .with { flex: none; width: 32px; min-height: 32px; padding: 0; font-size: 16px; line-height: 1; color: var(--muted); } .with.on { color: var(--link); border-color: var(--accent); }
  .last { margin-bottom: -15px; } .foot hr { margin-block: 4px 6px; } /* The foot covers it when the panel is full, as the foot has a line of its own. */
  .foot { margin-top: auto; position: sticky; bottom: 0; z-index: 23; display: flex; flex-direction: column; gap: 10px; padding: 10px 0 14px; background: var(--panel); }
  .remind { display: flex; flex-direction: column; gap: 8px; padding: 10px; font-size: 13px; background: var(--card); border: 1px solid var(--line); border-radius: 8px; }
  .look { position: absolute; bottom: calc(100% - 4px); left: 0; right: 0; z-index: 22; display: flex; flex-direction: column; gap: 8px; padding: 10px; background: var(--card); border: 1px solid var(--ctlline); border-radius: 12px; box-shadow: 0 12px 32px rgba(0,0,0,.4); }
  .gear { flex: none; display: flex; align-items: center; justify-content: center; width: 36px; height: 36px; margin: -8px -8px -8px 0; border-radius: 8px; } button.gear { padding: 0; color: var(--link); } button.gear:hover { color: var(--link2); }
  :global([data-shape=pill]) nav { border-radius: 0 28px 28px 0; }
</style>
