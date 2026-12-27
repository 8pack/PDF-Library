<script>
  import { app } from '../lib/state.svelte.js';
  import FolderInput from './FolderInput.svelte';
  let path = $state(''), busy = $state(false);
  async function add(e) { e.preventDefault(); busy = true; await app.addFolder(path); busy = false; }
</script>
<div class="wrap"><form onsubmit={add}>
  <h1>Add your first folder of manuals</h1>
  <p class="muted">Your PDFs stay where they are. Nothing leaves your laptop.</p>
  <FolderInput autofocus placeholder="Browse, or paste a path, e.g. D:\Manuals" bind:value={path} />
  <button class="primary" disabled={!path.trim() || busy}>{busy ? 'Adding…' : 'Add folder'}</button>
  <span class="muted">Subfolders are included. You can add more folders later, or drop a PDF anywhere on this page.</span>
  <a href="#/settings/perf">Restore from a backup</a>
</form></div>
<style>
  .wrap { min-height: 100%; display: grid; place-items: center; }
  form { width: 100%; max-width: 560px; padding: 24px; display: flex; flex-direction: column; gap: 16px; text-align: center; }
  h1 { font-size: 26px; } p { margin: 0; } form :global(:is(input, button)) { min-height: 44px; }
</style>
