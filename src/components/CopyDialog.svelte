<script>
  // Website, in browsers that can't remember folders: asks whether to keep a copy before a folder is added or connected again.
  import { app } from '../lib/state.svelte.js';
  const { folder, dropped } = app.offer, safari = /^((?!chrome|android|crios|fxios).)*safari/i.test(navigator.userAgent), browser = safari ? 'Safari' : 'This browser';
  let box = $state(), keep = $state(app.keepCopy);
  $effect(() => { box.showModal(); });
  const close = () => { app.offer = null; };
  // The dialog closes first, so that the browser's own window opens straight from the click with nothing in front of it.
  function go(e) { e.preventDefault(); box.close(); app.takeOffer({ folder, dropped, keep }); }
</script>
<dialog class="dialog" bind:this={box} onclose={close} aria-labelledby="copy-title"><form class="col" onsubmit={go}>
  <strong id="copy-title" class="break">{folder ? `Choose “${folder.name}” again` : dropped ? `Add ${dropped.map((d) => `“${d.name}”`).join(', ')}` : 'Add a folder'}</strong>
  <label class="keep"><input type="checkbox" bind:checked={keep} aria-describedby="copy-why"><span>Keep a copy in {safari ? 'Safari' : 'this browser'}, so I don’t have to choose the folder again</span></label>
  <div id="copy-why" class="col muted">
    <span><b>Why:</b> {browser} doesn’t let websites go back to a folder on your computer. Without a copy, you choose the folder again on each visit.</span>
    <span><b>What it does:</b> the folder’s PDFs are copied into {safari ? 'Safari’s' : 'the browser’s'} own storage on this computer. Nothing is uploaded, and your files stay as they are.</span>
    <span><b>Good to know:</b> the copy takes up as much space as the PDFs. New or changed PDFs show up after you press Update from folder in Settings. {browser} may clear the copy if space runs low or you don’t visit for a while.</span>
  </div>
  <div class="row"><button class="primary">{dropped ? 'Add folder' : 'Choose folder…'}</button><button type="button" onclick={() => box.close()}>Cancel</button></div>
</form></dialog>
<style>
  dialog { margin: 0; color: inherit; max-height: 85vh; overflow: auto; } dialog::backdrop { background: rgba(0,0,0,.55); } form { gap: 14px; }
  .keep { display: flex; gap: 10px; align-items: flex-start; cursor: pointer; } .keep input { flex: none; margin-top: 3px; } #copy-why { gap: 8px; font-size: 13px; }
</style>
