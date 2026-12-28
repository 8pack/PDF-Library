<script>
  // Asks before PDFs go into the public Default folder or come out of it.
  import { app, plural } from '../lib/state.svelte.js';
  const { on, items } = app.asking, one = items.length === 1 ? items[0] : null, what = one ? `“${one.name}”` : plural(items.length, 'PDF');
  const inside = (p) => p.toLowerCase().startsWith(app.pub.path.toLowerCase() + '\\'), other = (m) => [m.path, ...m.copies].find((p) => !inside(p));
  const alone = items.filter((m) => !other(m)).length;
  let box = $state();
  $effect(() => { box.showModal(); });
  const close = () => { app.asking = null; };
  function go(e) { e.preventDefault(); close(); app.setDefault(items.map((m) => m.id), on); }
</script>
<dialog class="dialog" bind:this={box} onclose={close} aria-labelledby="default-title"><form class="col" onsubmit={go}>
  <strong id="default-title" class="break">{on ? `Add ${what} to Default?` : `Remove ${what} from Default?`}</strong>
  {#if on}<span>{one ? 'It is copied' : 'They are copied'} into the Default folder, and {one ? 'the original stays' : 'the originals stay'} in place. Once you press Commit to website, anyone can see and download {one ? 'it' : 'them'}, and the project’s history on GitHub keeps a copy even if you remove {one ? 'it' : 'them'} later.</span>
    <span class="muted">{one ? 'Its tags, brand, model number and device are' : 'Their tags, brands, model numbers and devices are'} shown on the website too, and can’t be changed there. Notes and warranty dates stay private.</span>
  {:else}
    {#if one && !alone}<span>The copy in the Default folder is deleted, and your library goes back to the original:</span><span class="break muted">{other(one)}</span>
    {:else if !alone}<span>The copies in the Default folder are deleted, and your library goes back to the originals.</span>{/if}
    {#if alone}<span>{one ? 'Your library has no other copy of this PDF. It is deleted for good.' : alone === items.length ? 'Your library has no other copies of these PDFs. They are deleted for good.' : `${plural(alone, 'PDF')} ${alone === 1 ? 'has' : 'have'} no other copy in your library and ${alone === 1 ? 'is' : 'are'} deleted for good. The others go back to their originals.`}</span>
    {:else}<span class="muted">If {one ? 'that file has' : 'an original has'} since been moved or deleted, this deletes the last copy your library knows about.</span>{/if}
    <span class="muted">Anything already on the website stays there until you press Commit to website. The project’s history on GitHub keeps a copy.</span>{/if}
  <div class="row"><button class="primary">{on ? 'Add to Default' : 'Remove from Default'}</button><button type="button" onclick={close}>Cancel</button></div>
</form></dialog>
<style>dialog { margin: 0; color: inherit; max-height: 70vh; overflow: auto; } dialog::backdrop { background: rgba(0,0,0,.55); } form { gap: 12px; }</style>
