<script>
  // Asks before something in app.confirm is done.
  import { app } from '../lib/state.svelte.js';
  const { title, text, path, label, go } = app.confirm;
  let box = $state();
  $effect(() => { box.showModal(); });
  const close = () => { app.confirm = null; };
  function yes(e) { e.preventDefault(); close(); app.try(go); }
</script>
<dialog class="dialog" bind:this={box} onclose={close} aria-labelledby="confirm-title"><form class="col" onsubmit={yes}>
  <strong id="confirm-title" class="break">{title}</strong><span class="muted break">{path}</span><span>{text}</span>
  <div class="row"><button class="primary">{label}</button><button type="button" onclick={close}>Cancel</button></div>
</form></dialog>
<style>dialog { margin: 0; color: inherit; max-height: 70vh; overflow: auto; } dialog::backdrop { background: rgba(0,0,0,.55); } form { gap: 12px; }</style>
