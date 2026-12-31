<script>
  import { RESTART, api, app, plural, viewing, web } from '../lib/state.svelte.js';
  import { install } from '../lib/install.svelte.js';
  import { tint } from '../lib/icons.js';
  import AddTag from './AddTag.svelte';
  import AutoBackup from './AutoBackup.svelte';
  import Field from './Field.svelte';
  import FolderInput from './FolderInput.svelte';
  import Publish from './Publish.svelte';
  import Suggestions from './Suggestions.svelte';
  import Look from './Look.svelte';
  import TagEditor from './TagEditor.svelte';
  import Jobs from './Jobs.svelte';
  let { section } = $props();
  const SECTIONS = [['folders', 'Folders'], ['tags', 'Tags and icons'], ['suggest', 'Suggested product info'], ['look', 'Appearance'], ['perf', web ? 'Backup' : 'Performance and backup'], ['phone', 'Phones and other PCs'], ['app', 'Install app']].filter(([k]) => (web ? k !== 'phone' : !viewing || k === 'look'));
  const s = $derived(app.settings);
  let path = $state(''), busy = $state(false), adding = $state(null), programs = $state.raw(null), game = $state(''), pin = $state(''), file = $state(), more = $state(), publish = $state(null), quit = $state(false);

  async function add(e) { e.preventDefault(); busy = true; if (await (web ? app.chooseFolder() : app.addFolder(path))) path = ''; busy = false; }
  const change = (f, patch) => app.try(async () => { const r = await api('PATCH', '/folders/' + f.id, patch); app.folders = r.folders; app.tags = r.tags; });
  const addNew = async (f, t) => { const id = await app.makeTag(t); if (id) await change(f, { add: [id] }); };
  async function remove(f) {
    await app.try(async () => {
      await api('DELETE', '/folders/' + f.id); await app.load();
      app.say(`Removed “${f.name}”. Your files, tags and notes are kept.`, () => app.try(async () => { await api('POST', '/folders', { path: f.path, name: f.name, tags: f.tags }); await app.load(); }));
    });
  }
  const size = (n) => (n < 1e6 ? `${Math.max(1, Math.round(n / 1e3))} KB` : n < 1e9 ? `${Math.round(n / 1e6)} MB` : `${(n / 1e9).toFixed(1)} GB`);
  const dropCopy = (f) => { app.confirm = { title: `Remove the copy of “${f.name}”?`, text: 'This frees its space in the browser. The PDFs in the folder itself aren’t touched, and tags and notes are kept. You will need to choose the folder again to open them.', label: 'Remove copy', go: () => app.setCopy(f, false) }; };
  const setGames = (games) => app.set({ games });
  function addGame(e) { e.preventDefault(); if (game.trim()) setGames([...s.games, game.trim()]); game = ''; }
  const loadPrograms = () => app.try(async () => { programs = await api('GET', '/programs'); });
  async function restore(e) {
    const f = e.target.files[0]; e.target.value = '';
    if (!f) return;
    await app.try(async () => { let b; try { b = JSON.parse(await f.text()); } catch { throw new Error('This file isn’t a Personal PDF Library backup.'); } if (web && app.manuals.some((m) => m.tags.length || m.notes)) await app.exportBackup(); const r = await api('POST', '/backup', b); await app.load(); app.say(`Restored ${plural(r.restored, 'PDF')}${r.folders ? ` and ${plural(r.folders, 'folder')}` : ''}.`); });
  }
  async function access(patch) { if (await app.set({ ...(pin ? { phonePin: pin } : {}), ...patch })) pin = ''; }
  const noPin = $derived(!s.phonePinSet && !/^\d{6}$/.test(pin));
  async function ask() { const p = install.prompt; install.prompt = null; await p.prompt(); }
</script>
<div class="wrap">
  <nav><a href="#/">← Library</a><strong style="font-size:17px">Settings</strong>{#each SECTIONS as [k, l] (k)}<button class="nav" aria-pressed={k === section} onclick={() => (location.hash = '#/settings/' + k)}>{l}</button>{/each}<div style="margin-top:auto"><Jobs /></div></nav>
  <main>
    {#if section === 'folders'}
      <h1>Folders</h1>
      <form class="row" onsubmit={add}>{#if web}<button class="primary" disabled={busy && web.remembers}>Choose folder…</button>{:else}<div class="grow" style="min-width:300px"><FolderInput placeholder="Browse, or paste a path, e.g. D:\Manuals\Car" bind:value={path} /></div><button class="primary" disabled={!path.trim() || busy}>Add folder</button>{/if}{#if app.folders.length}<button type="button" onclick={() => app.rescan()}>Rescan all</button>{/if}</form>
      <span class="muted">Subfolders are included. Files stay where they are; tags are saved separately.{web ? (web.remembers ? ' Nothing is uploaded. Your browser may ask for permission again when you come back.' : ' Nothing is uploaded. This browser can’t remember folders, but it can keep a copy of one, so you don’t have to choose it on each visit.') : ''}</span>
      {#each app.folders as f (f.id)}<section class="panel row">
        <div class="grow" style="min-width:240px">{#if f.kind === 'inbox'}<strong>Inbox</strong><br><span class="muted break">{plural(f.count, 'PDF')} you dropped in{web ? ', kept inside this browser' : ''}. Add the folder each one came from and its copy here is removed.</span>
          {:else if f.kind === 'default'}<strong>Default</strong><br><span class="muted break">{plural(f.count, 'PDF')}{web ? ' that came with this website.' : ` in ${f.path}. These are public: once you press Commit to website, they go to GitHub and the website shows them to everyone.`}</span>{#if app.choice.hideDefault}<br><span class="warn">Hidden from your library. Nothing is deleted.</span>{/if}
          {:else}<Field label="" aria-label="Folder name" value={f.name} onsave={(v) => change(f, { name: v })} /><span class="muted break">{web ? '' : f.path + ' · '}{plural(f.count, 'PDF')}</span>{#if f.offline}<br><span class="warn">{web ? (f.copy ? 'The copy wasn’t finished. Choose the folder again to carry on.' : 'Not connected. Tags and details are kept.') : f.gone ? 'This folder can’t be found. It may have been moved, renamed or deleted. Tags and details are kept.' : 'Unplugged. Tags and details are kept until the drive returns.'}</span>{:else if f.copy}<br><span class="muted">{f.copy.done ? `Copy kept in this browser · ${size(f.copy.bytes)}` : app.copying?.id === f.id ? `Copying into this browser: ${app.copying.done} of ${app.copying.total}. Keep this page open.` : 'Copying into this browser…'}</span>{/if}{/if}</div>
        {#each f.tags.map((t) => app.tagById.get(t)).filter(Boolean) as t (t.id)}<button class="chip" style={tint(t)} onclick={() => change(f, { remove: [t.id] })}>{t.name} ×</button>{/each}
        {#if web && f.kind === 'default'}<label title="Whether All PDFs has the PDFs in Default too"><input type="checkbox" checked={app.settings.withDefault} disabled={app.settings.hideDefault} onchange={(e) => app.set({ withDefault: e.target.checked })}> In All PDFs</label><button onclick={() => app.set({ hideDefault: !app.settings.hideDefault })}>{app.settings.hideDefault ? 'Show Default' : 'Hide Default'}</button>{/if}<button onclick={() => (adding = adding === f.id ? null : f.id)} aria-expanded={adding === f.id}>+ Tag</button>{#if web && f.offline && f.kind === 'folder'}<button class="primary" onclick={() => app.reconnect([f])}>{web.remembers ? 'Reconnect' : 'Choose again…'}</button><button onclick={() => app.relocateFolder(f)}>Relocate…</button>{:else if f.copy}{#if f.copy.done}<button onclick={() => app.updateCopy(f)}>Update from folder…</button>{/if}<button onclick={() => dropCopy(f)}>Remove copy</button>{:else if !web || f.kind !== 'default'}<button onclick={() => app.rescan(f)}>Rescan</button>{#if web && !web.remembers && f.kind === 'folder'}<button onclick={() => app.setCopy(f, true)}>Keep a copy</button>{/if}{/if}{#if f.kind === 'default' && !web}<button onclick={() => more.click()}>Add PDFs…</button><input type="file" accept=".pdf,application/pdf" multiple hidden bind:this={more} onchange={(e) => { publish = [...e.target.files]; e.target.value = ''; }}>{/if}{#if !web && f.offline && f.kind === 'folder'}<button class="primary" onclick={() => app.relocateFolder(f)}>Relocate…</button>{/if}{#if f.kind === 'folder'}<button onclick={() => remove(f)}>Remove</button>{/if}
        {#if f.kind === 'default' && publish?.length}<div class="row" style="flex-basis:100%"><span class="grow">Make {publish.length === 1 ? `“${publish[0].name}”` : plural(publish.length, 'PDF')} public? Once you press Commit to website, anyone can see and download {publish.length === 1 ? 'it' : 'them'}, and the project’s history there keeps a copy.</span><button onclick={() => { const p = publish; publish = null; app.addToDefault(p); }}>Add to Default</button><button onclick={() => (publish = null)}>Cancel</button></div>{/if}
        {#if f.kind === 'default' && !web}<Publish />{/if}
        {#if adding === f.id}<div class="row" style="flex-basis:100%"><span class="muted">Every PDF in this folder gets:</span>{#each app.tags.filter((t) => !f.tags.includes(t.id)) as t (t.id)}<button class="chip" style={tint(t)} onclick={() => change(f, { add: [t.id] })}>+ {t.name}</button>{/each}
          <AddTag onadd={(t) => addNew(f, t)} label="New tag for this folder" placeholder="New tag + Enter" /></div>{/if}
      </section>{/each}
    {:else if section === 'tags'}<TagEditor />
    {:else if section === 'suggest'}<Suggestions />
    {:else if section === 'look'}
      <h1>Appearance</h1><Look />
      <span class="cap">Preview</span>
      <div class="preview" inert>
        <div class="card" style="position:relative;width:180px;overflow:hidden"><div style="height:200px;display:grid;place-items:center;background:var(--paper);color:#333">Page 1</div><span class="star">★</span><div style="padding:10px;text-align:center"><span class="name">Dishwasher User Guide</span><br><small class="warn">Warranty ends soon</small><br><span class="chip mini" style="background:var(--b1);color:var(--c1)">kitchen</span> <span class="chip mini" style="background:var(--b2);color:var(--c2)">warranty</span></div></div>
        <div class="col" style="flex:1 1 260px"><input type="search" placeholder="Search PDFs…" aria-label="Preview search"><button class="nav" aria-pressed="true">Appliances · 3</button><button class="nav">Car · 1</button><div class="row"><button>Button</button><button style="background:var(--sel);border-color:var(--accent)">Selected</button></div><a href="#/settings/look">A link</a><label><input type="checkbox" checked> A checkbox</label><div class="note">Removed “kitchen” · Undo</div></div>
      </div>
    {:else if section === 'perf'}
      <h1>{web ? 'Backup' : 'Performance and backup'}</h1>
      {#if !web}<h2>Light on resources</h2>
      <span class="muted">Folders are checked when you open the app, if that is on, and when you press Rescan. They are never watched in between. The viewer draws one page at a time, and each thumbnail is made once and saved.</span>
      <label><input type="checkbox" checked={!!s.autoScan} onchange={async (e) => { await app.set({ autoScan: e.target.checked }); if (app.settings.autoScan === undefined) app.say(RESTART); }}> Look for new PDFs in your folders when the app opens</label>
      <label><input type="checkbox" checked={s.pauseHidden} onchange={(e) => app.set({ pauseHidden: e.target.checked })}> Stop all work while the window is hidden or closed</label>
      <label><input type="checkbox" checked={s.pauseGames} onchange={(e) => app.set({ pauseGames: e.target.checked })}> Pause background work while a game is running</label>
      {#if s.pauseGames}<div class="panel col">
        <span>{s.games.length ? 'Background work pauses while any of these is open:' : 'Add the program name of each game, such as game.exe. Nothing is paused until you do.'}</span>
        {#if s.games.length}<div class="row">{#each s.games as g (g)}<button class="chip" onclick={() => setGames(s.games.filter((x) => x !== g))}>{g} ×</button>{/each}</div>{/if}
        <form class="row" onsubmit={addGame}><input aria-label="Game program name" placeholder="game.exe" list="programs" bind:value={game}><datalist id="programs">{#each programs ?? [] as p (p)}<option value={p}></option>{/each}</datalist><button disabled={!game.trim()}>Add</button>
          {#if programs}<select aria-label="Running programs" onchange={(e) => { if (e.target.value) setGames([...s.games, e.target.value]); e.target.value = ''; }}><option value="">Running now…</option>{#each programs as p (p)}<option>{p}</option>{/each}</select>{:else}<button type="button" onclick={loadPrograms}>Pick from running programs</button>{/if}</form>
        <span class="muted">Your open programs are only checked while there is background work to do.</span></div>{/if}
      <div><button onclick={() => app.set({ paused: !s.paused })} aria-pressed={s.paused}>{s.paused ? 'Resume background work' : 'Pause background work now'}</button></div>
      <h2 style="margin-top:16px">Tags and backup</h2><AutoBackup />{:else}<span>Your tags, notes and settings are kept only in this browser, on this computer. Clearing the browser’s data for this site deletes them, but never your PDFs. Export a backup now and then, or to move to another computer.</span>{/if}
      <span>Files are matched by their contents, so tags and details follow a renamed or moved PDF. A backup holds everything you typed or chose, but not the PDFs themselves.</span>
      <div class="row">{#if web}<button onclick={() => app.exportBackup()}>Export backup</button>{:else}<a class="button" href="/api/backup" download>Export backup</a>{/if}<button onclick={() => file.click()}>Import backup…</button><input type="file" accept=".json,application/json" hidden bind:this={file} onchange={restore}></div>
      <span class="muted">Importing puts back the details of every PDF in the backup and leaves other PDFs alone. {web ? 'What you have now is downloaded first. Folders in the backup then wait under Folders for you to connect them. A backup from the PC app works here too.' : 'What you have now is first saved to data\\backups.'}</span>
      {#if web}<label><input type="checkbox" checked={s.pauseHidden} onchange={(e) => app.set({ pauseHidden: e.target.checked })}> Stop reading PDFs while this tab is hidden</label>
      {:else}<h2 style="margin-top:16px">Helper</h2>
      {#if quit}<span>The helper has stopped. You can close this window.</span>{:else}<span class="muted">The helper is the small program behind this page. It sits idle when there is nothing to do.</span><div class="row"><button disabled={app.restarting} onclick={() => app.restart()}>{app.restarting ? 'Restarting…' : 'Restart the helper'}</button><button disabled={app.restarting} onclick={() => app.try(async () => { await api('POST', '/quit'); quit = true; })}>Stop the helper</button></div>{/if}{/if}
    {:else if section === 'phone'}
      <h1>Phones and other PCs</h1>
      <span>Read your PDFs on your phone or another PC in your home. They can look, search and read, but change nothing.</span>
      <form class="row" onsubmit={(e) => { e.preventDefault(); access({}); }}><label>PIN <input type="password" inputmode="numeric" autocomplete="off" pattern="\d{'{6}'}" maxlength="6" placeholder={s.phonePinSet ? '•••••• (set)' : '6 digits'} bind:value={pin} style="width:130px"></label>{#if s.phonePinSet}<button disabled={!/^\d{6}$/.test(pin)}>Change PIN</button>{/if}</form>
      <label><input type="checkbox" checked={s.phoneEnabled} disabled={!s.phoneEnabled && noPin} onchange={(e) => access({ phoneEnabled: e.target.checked })}> Allow other devices on my home network</label>
      {#if app.phone.on}<div class="panel col"><span>On your phone or other PC, open:</span>{#each app.phone.addresses as a (a)}<strong class="break">{a}</strong>{:else}<span class="warn">This laptop isn’t on a network right now.</span>{/each}</div>
      <span class="muted">The first time, Windows may ask about network access for Node.js. Allow it on private networks only.</span>{/if}
      {#if app.phone.error}<span class="warn">{app.phone.error}</span>{/if}
      <span class="muted">Home network traffic to this page isn’t encrypted, so someone else on your network could read it, including the PIN. Use a PIN you don’t use elsewhere, and never forward this port to the internet.</span>
    {:else}
      <h1>Install app</h1><span>Add Personal PDF Library to your desktop and taskbar. It opens in its own window and is still a web page (a Progressive Web App).</span>
      {#if install.done}<strong>Installed ✓</strong>{:else if install.prompt}<div><button class="primary" onclick={ask}>Install app</button></div>{:else}<span>In Chrome or Edge, use the install icon at the right end of the address bar.</span>{/if}
      <span class="muted">{#if web}Installing also lets the browser remember your folders, so it doesn’t ask for permission each time.{:else}An installed web app can’t start the helper by itself. The Personal PDF Library desktop shortcut starts it and opens the window, so use that one day to day.{/if}</span>
    {/if}
  </main>
</div>
<style>
  .wrap { display: flex; height: 100%; } nav { flex: 0 0 230px; overflow: hidden auto; padding: 20px; background: var(--panel); display: flex; flex-direction: column; gap: 8px; }
  main { flex: 1; min-width: 0; overflow: auto; } main > :global(*) { max-width: 860px; } main { padding: 32px 24px; display: flex; flex-direction: column; gap: 16px; } main > :global(*) { flex-shrink: 0; }
  .preview { display: flex; flex-wrap: wrap; gap: 20px; padding: 20px; border: 1px solid var(--line); border-radius: 12px; } .star { position: absolute; top: 8px; right: 8px; width: 28px; height: 28px; border-radius: 50%; display: grid; place-items: center; background: var(--ctl); color: var(--star); } .note { padding: 10px 14px; background: var(--card); border: 1px solid var(--ctlline); border-radius: 8px; }
  .button { display: inline-flex; align-items: center; min-height: 36px; padding: 0 12px; color: var(--text); background: var(--ctl); border: 1px solid var(--ctlline); border-radius: 6px; }
  @media (max-width: 640px) { .wrap { flex-direction: column; } nav { flex: none; flex-flow: row wrap; align-items: center; padding: 10px 12px; } nav > strong { flex: 0 1 calc(100% - 100px); text-align: right; } nav > div { width: 100%; } main { padding: 20px 12px; } }
</style>
