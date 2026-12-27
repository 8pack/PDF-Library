<script>
  import { onMount } from 'svelte';
  import { app, plural, viewing } from './lib/state.svelte.js';
  import Library from './components/Library.svelte';
  import Lock from './components/Lock.svelte';
  import Settings from './components/Settings.svelte';
  import FirstRun from './components/FirstRun.svelte';
  import FolderInput from './components/FolderInput.svelte';

  let dragging = $state(false), folderPath = $state(''), busy = $state(false);
  function route() {
    const [, page = '', a, b] = location.hash.split('/');
    app.route = page === 'view' && Number(a) ? { page, id: Number(a), at: Number(b) || null } : page === 'settings' ? { page, section: viewing ? 'look' : a || 'folders' } : { page: 'library' };
  }
  onMount(() => { route(); app.connect(); });
  const hasFiles = (e) => !viewing && [...(e.dataTransfer?.types ?? [])].includes('Files');
  function over(e) { if (hasFiles(e)) { e.preventDefault(); dragging = true; } }
  function leave(e) { if (!e.relatedTarget) dragging = false; }
  function drop(e) { if (!hasFiles(e)) return; e.preventDefault(); dragging = false; app.drop(e.dataTransfer.files); }
  async function addSource(e) { e.preventDefault(); busy = true; if (await app.addFolder(folderPath)) { app.dropped = null; folderPath = ''; } busy = false; }
  function undo() { const u = app.toast.undo; app.toast = null; u(); }
</script>

<svelte:window onhashchange={route} ondragover={over} ondragleave={leave} ondrop={drop} />

{#if app.restarting}<div class="down" role="status">Restarting the helper… This page will reload by itself.</div>
{:else if app.down}<div class="down" role="alert">{viewing ? 'The main PC isn’t answering. Check that it is on and Personal PDF Library is open there. This page will reconnect.' : 'The helper isn’t running. Open Personal PDF Library from its desktop shortcut, and this page will reconnect.'}</div>{/if}
{#if app.locked}<Lock />
{:else if app.ready}
  {#if app.route.page === 'settings'}<Settings section={app.route.section} />
  {:else if app.route.page === 'view'}
    {#await import('./components/Viewer.svelte') then { default: Viewer }}{#key app.route.id}<Viewer id={app.route.id} at={app.route.at} />{/key}{/await}
  {:else if !viewing && !app.folders.length && !app.manuals.length}<FirstRun />
  {:else}<Library />{/if}
{/if}

{#if dragging}<div class="dropzone">Drop PDFs to add them</div>{/if}
{#if app.dropped}
  <form class="dialog rise" aria-label="Add source folder" onsubmit={addSource}>
    <strong>{app.dropped.length > 1 ? plural(app.dropped.length, 'PDF') : `“${app.dropped[0]}”`} added</strong>
    <span>Add the folder it came from too, so its other manuals show up. Your browser doesn’t reveal where a dropped file came from, so choose it here or paste the path.</span>
    <FolderInput autofocus placeholder="D:\Manuals\Garden" bind:value={folderPath} />
    <span class="muted">Until then, a copy is kept in the app’s Inbox folder. It is removed once the folder is added.</span>
    <div class="row"><button class="primary" disabled={!folderPath.trim() || busy}>Add folder</button><button type="button" onclick={() => (app.dropped = null)}>Keep just the PDF</button></div>
  </form>
{/if}
{#if app.toast}
  <div class="toast rise" role="status"><span>{app.toast.msg}</span>{#if app.toast.undo}<button onclick={undo}>Undo</button>{/if}<button onclick={() => (app.toast = null)} aria-label="Dismiss">×</button></div>
{/if}

<style>
  .down { position: fixed; inset: 0 0 auto; z-index: 60; padding: 10px 16px; text-align: center; background: var(--b5); color: var(--c5); }
  .dropzone { position: fixed; inset: 8px; z-index: 50; pointer-events: none; display: grid; place-items: center; border: 3px dashed var(--accent); border-radius: 16px; background: rgba(0,0,0,.6); color: #fff; font-size: 22px; }
  .toast { position: fixed; left: 50%; bottom: 24px; translate: -50% 0; z-index: 45; display: flex; gap: 12px; align-items: center; max-width: min(640px, 94vw); padding: 10px 14px; background: var(--card); border: 1px solid var(--ctlline); border-radius: 8px; box-shadow: 0 10px 30px rgba(0,0,0,.35); }
</style>
