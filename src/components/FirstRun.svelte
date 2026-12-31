<script>
  import { app, web } from '../lib/state.svelte.js';
  import FolderInput from './FolderInput.svelte';
  let path = $state(''), busy = $state(false);
  async function add(e) { e.preventDefault(); busy = true; await (web ? app.chooseFolder() : app.addFolder(path)); busy = false; }
</script>
<div class="wrap"><form onsubmit={add}>
  <h1>{web ? 'Choose a folder of PDFs' : 'Add your first folder of PDFs'}</h1>
  <p class="muted">Your PDFs stay where they are. {web ? 'Nothing is uploaded: they are read inside this browser.' : 'Nothing leaves your laptop.'}</p>
  {#if !web}<FolderInput autofocus placeholder="Browse, or paste a path, e.g. D:\Manuals" bind:value={path} />{/if}
  <button class="primary" disabled={(!web && !path.trim()) || (busy && web?.remembers !== false)}>{busy && web?.remembers !== false ? 'Adding…' : web ? 'Choose folder…' : 'Add folder'}</button>
  <span class="muted">Subfolders are included. You can add more folders later, or drop a PDF anywhere on this page.</span>
  <button type="button" class="plain" style="color:var(--link)" onclick={() => (app.guide = true)}>How it works</button>
  <a href="#/settings/perf">Restore from a backup</a>
</form></div>
<style>
  .wrap { min-height: 100%; display: grid; place-items: center; }
  form { width: 100%; max-width: 560px; padding: 24px; display: flex; flex-direction: column; gap: 16px; text-align: center; }
  h1 { font-size: 26px; } p { margin: 0; } form :global(:is(input, button)) { min-height: 44px; }
</style>
