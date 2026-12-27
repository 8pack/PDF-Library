<script>
  import { api, app } from '../lib/state.svelte.js';
  let { value = $bindable(''), placeholder, autofocus = false } = $props();
  let open = $state(false);
  async function browse() {
    open = true;
    await app.try(async () => {
      try { const { path } = await api('POST', '/pick-folder', {}); if (path) value = path; }
      catch (e) { throw e.status === 404 ? new Error('Browse needs a restart: Settings → Performance and backup → Stop the helper, then open Personal PDF Library again.') : e; }
    });
    open = false;
  }
</script>
<div class="row folder"><!-- svelte-ignore a11y_autofocus --><input class="grow" {autofocus} aria-label="Folder path" {placeholder} bind:value><button type="button" onclick={browse} disabled={open} title="Choose a folder in a Windows window">{open ? 'Choosing…' : 'Browse…'}</button></div>
<style>
  .folder { flex: 1 1 auto; flex-wrap: nowrap; } button { flex: none; }
</style>
