<script>
  import { onMount, untrack } from 'svelte';
  import { app, plural, viewing, web } from './lib/state.svelte.js';
  import { pasted } from './lib/paste.js';
  import { small } from './lib/screen.js';
  import { tabs } from './lib/tabs.svelte.js';
  import Tabs from './components/Tabs.svelte';
  import Library from './components/Library.svelte';
  import Lock from './components/Lock.svelte';
  import Settings from './components/Settings.svelte';
  import FirstRun from './components/FirstRun.svelte';
  import FolderInput from './components/FolderInput.svelte';
  import ConfirmDialog from './components/ConfirmDialog.svelte';
  import CopyDialog from './components/CopyDialog.svelte';
  import Guide from './components/Guide.svelte';
  import DefaultDialog from './components/DefaultDialog.svelte';

  let dragging = $state(false), folderPath = $state(''), busy = $state(false);
  function route() {
    const [, page = '', a, b] = location.hash.split('/');
    app.leaving?.(); // While the list is still on the page.
    const shared = web && location.hash.match(/^#\/default\/(.+\.pdf)(?:\/(\d+))?$/i);
    if (shared) { let path = shared[1]; try { path = decodeURIComponent(path); } catch {} app.route = { page: 'shared', path, at: Number(shared[2]) || null }; return; }
    app.route = page === 'view' && Number(a) ? { page, id: Number(a), at: Number(b) || null } : page === 'settings' ? { page, section: viewing ? 'look' : a || 'folders' } : { page: 'library' };
    if (app.route.page === 'view') tabs.ensure(app.route.id);
  }
  $effect(() => { if (app.ready && app.manuals) untrack(() => tabs.prune()); });
  const strip = $derived(app.ready && !app.locked && !small.current && tabs.shown.length > 0);
  /** The middle button, or Ctrl, on a link to a PDF opens it in a tab here instead of in the browser. */
  function linked(e) {
    const id = Number(e.target.closest?.('a[href^="#/view/"]')?.hash.split('/')[2]), m = app.byId.get(id);
    if (!m || !(e.type === 'auxclick' ? e.button === 1 : e.ctrlKey || e.metaKey)) return;
    e.preventDefault(); tabs.aside([m]);
  }
  onMount(() => { route(); app.connect(); });
  let greeted = false;
  $effect(() => { if (app.ready && app.route.page === 'shared') untrack(() => app.openShared(app.route)); else if (app.ready && !greeted && app.route.page === 'library') { // Someone sent to a PDF sees that first.
     greeted = true; untrack(() => app.greet()); } });
  const hasFiles = (e) => !viewing && [...(e.dataTransfer?.types ?? [])].includes('Files');
  function over(e) { if (hasFiles(e)) { e.preventDefault(); dragging = true; } }
  function leave(e) { if (!e.relatedTarget) dragging = false; }
  function drop(e) { if (!hasFiles(e)) return; e.preventDefault(); dragging = false; if (web) dropWeb(e.dataTransfer); else app.drop(e.dataTransfer.files); }
  async function dropWeb(data) { // A dropped folder can be added as it is. Loose files are copied into the browser.
    const files = [...data.files], folders = await web.droppedFolders(data.items);
    for (const f of folders) if (f.handle) await app.addFolder(f); else if (!f.files.length) app.say(`No PDFs were found in “${f.name}” or its subfolders.`);
    const dropped = folders.filter((f) => f.files?.length);
    if (dropped.length) app.offer = { dropped };
    if (!folders.length || files.some((f) => /\.pdf$/i.test(f.name))) app.drop(files);
  }
  async function addSource(e) { e.preventDefault(); busy = true; if (await (web ? app.chooseFolder() : app.addFolder(folderPath))) { app.dropped = null; folderPath = ''; } busy = false; }
  function undo() { const u = app.toast.undo; app.toast = null; u(); }
</script>

<svelte:window onhashchange={route} ondragover={over} ondragleave={leave} ondrop={drop} onpaste={pasted} onclick={linked} onauxclick={linked} />

{#if app.restarting}<div class="down" role="status">Restarting the helper… This page will reload by itself.</div>
{:else if app.down}<div class="down" role="alert">{viewing ? 'The main PC isn’t answering. Check that it is on and Personal PDF Library is open there. This page will reconnect.' : 'The helper isn’t running. Open Personal PDF Library from its desktop shortcut, and this page will reconnect.'}</div>{/if}
{#snippet keep()}<button type="button" onclick={() => (app.dropped = null)}>Keep just the PDF</button>{/snippet}
{#if app.waiting}<div class="notice"><h1>Open in another tab</h1><p class="muted">Personal PDF Library can be open in one tab at a time. Close the other one and it opens here.</p></div>
{:else if app.failed}<div class="notice"><h1>Your library can’t open here</h1><p class="muted">This browser doesn’t allow the site to keep data, which can happen in a private window. Try a normal window in Chrome or Edge.</p></div>{/if}
{#if app.cut.length && app.route.page !== 'settings'}<div class="cut" role="status">{#if web.remembers}<span>The browser needs your permission to read {app.cut.length === 1 ? `“${app.cut[0].name}”` : plural(app.cut.length, 'folder')} again.</span><button onclick={() => app.reconnect()}>Reconnect</button>{:else}<span>{app.cut[0].copy ? 'The copy wasn’t finished' : 'This browser can’t remember folders'}. Choose “{app.cut[0].name}” again to open its PDFs{app.cut.length > 1 ? ` (${app.cut.length} folders left)` : ''}.</span><button onclick={() => app.reconnect()}>Choose folder…</button>{/if}</div>
{:else if app.copying && app.route.page === 'library'}<div class="cut" role="status"><span>Copying “{app.copying.name}” into this browser: {app.copying.done} of {app.copying.total}. Keep this page open.</span></div>{/if}
<div class={['frame', { strip }]}>{#if strip}<Tabs />{/if}<div class="screen">
{#if app.locked}<Lock />
{:else if app.ready}
  {#if app.route.page === 'settings'}<Settings section={app.route.section} />
  {:else if app.route.page === 'shared'}<p class="muted" style="padding:20px">Opening…</p>
  {:else if app.route.page === 'view'}
    {#await import('./components/Viewer.svelte') then { default: Viewer }}{#key app.route.id}<Viewer id={app.route.id} at={app.route.at} />{/key}{/await}
  {:else if !viewing && !app.manuals.length && !app.folders.some((f) => f.kind === 'folder')}<FirstRun />
  {:else}<Library />{/if}
{/if}
</div></div>

{#if dragging}<div class="dropzone">Drop PDFs to add them</div>{/if}
{#if app.dropped}
  <form class="dialog rise" aria-label="Add source folder" onsubmit={addSource}>
    <strong>{app.dropped.length > 1 ? plural(app.dropped.length, 'PDF') : `“${app.dropped[0]}”`} added</strong>
    {#if web}<span>A copy is kept inside this browser. Add the folder it came from too, and its other PDFs show up. The copy is removed once the same PDF is found there.</span>
    <div class="row"><button class="primary" disabled={busy && web.remembers}>Choose folder…</button>{@render keep()}</div>
    {:else}<span>Add the folder it came from too, so its other PDFs show up. Your browser doesn’t reveal where a dropped file came from, so choose it here or paste the path.</span>
    <FolderInput autofocus placeholder="D:\Manuals\Garden" bind:value={folderPath} />
    <span class="muted">Until then, a copy is kept in the app’s Inbox folder. It is removed once the folder is added.</span>
    <div class="row"><button class="primary" disabled={!folderPath.trim() || busy}>Add folder</button>{@render keep()}</div>{/if}
  </form>
{/if}
{#if app.asking && app.pub}<DefaultDialog />{/if}
{#if app.confirm}<ConfirmDialog />{/if}
{#if app.offer}<CopyDialog />{/if}
{#if app.guide}<Guide />{/if}
{#if app.toast}
  <div class="toast rise" role="status"><span>{app.toast.msg}</span>{#if app.toast.undo}<button onclick={undo}>Undo</button>{/if}<button onclick={() => (app.toast = null)} aria-label="Dismiss">×</button></div>
{/if}

<style>
  .frame { height: 100%; display: flex; flex-direction: column; } .screen { flex: 1; min-height: 0; overflow: auto; }
  .down { position: fixed; inset: 0 0 auto; z-index: 60; padding: 10px 16px; text-align: center; background: var(--b5); color: var(--c5); }
  .notice { max-width: 420px; margin: 18vh auto 0; padding: 20px; text-align: center; }
  .cut { position: fixed; left: 50%; top: 12px; translate: -50% 0; z-index: 40; display: flex; gap: 12px; align-items: center; max-width: 94vw; padding: 8px 14px; background: var(--card); border: 1px solid var(--ctlline); border-radius: 8px; box-shadow: 0 10px 30px rgba(0,0,0,.35); }
  .dropzone { position: fixed; inset: 8px; z-index: 50; pointer-events: none; display: grid; place-items: center; border: 3px dashed var(--accent); border-radius: 16px; background: rgba(0,0,0,.6); color: #fff; font-size: 22px; }
  .toast { position: fixed; left: 50%; bottom: 24px; translate: -50% 0; z-index: 45; display: flex; gap: 12px; align-items: center; max-width: min(640px, 94vw); padding: 10px 14px; background: var(--card); border: 1px solid var(--ctlline); border-radius: 8px; box-shadow: 0 10px 30px rgba(0,0,0,.35); }
</style>
