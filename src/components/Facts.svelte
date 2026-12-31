<script>
  // What is known about one PDF, and can be changed: in the details panel and beside an open PDF. Put it in a {#key} of the PDF's id.
  import { untrack } from 'svelte';
  import { SHOW, app, web } from '../lib/state.svelte.js';
  import { tint } from '../lib/icons.js';
  import { INFO, warranty } from '../lib/filter.js';
  import { pastePicture, setPicture } from '../lib/paste.js';
  import AddTag from './AddTag.svelte';
  import DefaultButtons from './DefaultButtons.svelte';
  import Field from './Field.svelte';
  import TagIcon from './TagIcon.svelte';
  let { one, first, page = 0, ready = true } = $props(); // first goes before the tags. page: the one in view, when the PDF is open.
  const id = untrack(() => one.id); // What is still unsaved as this closes belongs to this PDF, whichever is shown by then.
  const own = $derived(one.tags.map((t) => app.tagById.get(t)).filter(Boolean)), fromFolder = $derived(app.fromFolders(one).map((t) => app.tagById.get(t)).filter(Boolean)), fixed = $derived(app.fixedOn(one));
  let file = $state();
  const when = (t) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  function picture(e) { const f = e.target.files[0]; e.target.value = ''; if (f) setPicture(id, f); }
</script>
<button onclick={() => app.favourite([id], !one.favourite)}>{one.favourite ? '★ Favourited' : '☆ Add to favourites'}</button>
{#if app.inDefault(one)}<button title="Anyone with the link can open this PDF on this website" onclick={() => app.copyLink(one, page)}>{page > 1 ? 'Copy link to this page' : 'Copy link'}</button>{/if}
{@render first?.()}
<hr>
<span class="cap">Tags</span><div class="row">{#each own as t (t.id)}<button class="chip" style={tint(t)} title="Remove {t.name}" onclick={() => app.untag([id], t.id)}>{t.name} ×</button>{/each}</div>
<AddTag onadd={(t) => app.tagNew([id], t)} />
{#if fromFolder.length}<span class="cap">From folder</span><div class="row">{#each fromFolder as t (t.id)}<span class="chip mini" style={tint(t)}>{t.name}</span>{/each}</div>{/if}
{#if fixed.length}<span class="cap">From this website</span><div class="row">{#each fixed as t (t.id)}<span class="chip mini" style={tint(t)}><TagIcon tag={t} size={12} />{t.name}</span>{/each}</div>{/if}
<hr>
<details open><summary>Product info</summary><div class="col">
  {#each INFO as [k, label, placeholder] (k)}{#if one.given?.[k]}<span class="break"><span class="muted">{label}</span><br>{one[k]}</span>{:else}<Field {label} value={one[k]} {placeholder} onsave={(v) => app.update(id, { [k]: v })} />{/if}{/each}
  {#if one.given}<span class="muted">Product info that came with this website can’t be changed.</span>{/if}
  {#if INFO.some(([k]) => !one[k])}<a href="#/settings/suggest">Suggest product info…</a>{/if}
  <Field label="Warranty ends" type="date" value={one.warranty} onsave={(v) => app.update(id, { warranty: v })} />
  {#if warranty(one)}<span class="warn">{warranty(one)}</span>{/if}</div></details>
<details open><summary>Notes</summary><Field label="" aria-label="Notes" rows={4} placeholder="Filter part number, last descaled…" value={one.notes} onsave={(v) => app.update(id, { notes: v })} /></details>
<hr>
<details open={!!page}><summary>Thumbnail</summary><div class="col">
  {#if page}<button disabled={!ready || (one.thumb.kind === 'page' && one.thumb.page === page)} onclick={async () => { await app.update(id, { thumb: { kind: 'page', page } }); app.say('This page is now the thumbnail.'); }}>Use this page as thumbnail</button>{/if}
  <label><input type="radio" name="thumb" checked={one.thumb.kind === 'page' && one.thumb.page === 1} onchange={() => app.update(id, { thumb: { kind: 'page', page: 1 } })}> First page (default)</label>
  <label><input type="radio" name="thumb" checked={one.thumb.kind === 'page' && one.thumb.page > 1} onchange={() => app.update(id, { thumb: { kind: 'page', page: Math.min(2, one.pages ?? 2) } })}> Page <input type="number" aria-label="Thumbnail page" min="1" max={one.pages} value={one.thumb.page} style="width:80px" onchange={(e) => app.update(id, { thumb: { kind: 'page', page: Math.max(1, Math.trunc(Number(e.target.value)) || 1) } })}></label>
  <label><input type="radio" name="thumb" checked={one.thumb.kind === 'image'} disabled={!one.thumb.asset} onchange={() => app.update(id, { thumb: { kind: 'image' } })}> Custom image</label>
  <div class="row"><button onclick={() => file.click()}>Choose image…</button><button title="Or press Ctrl+V while this PDF is chosen" onclick={() => pastePicture(id)}>Paste image</button></div><input type="file" accept="image/*" hidden bind:this={file} onchange={picture}>
  <label><input type="radio" name="thumb" checked={one.thumb.kind === 'icon'} onchange={() => app.update(id, { thumb: { kind: 'icon' } })}> Default icon</label></div></details>
<hr>
<details open={!!page}><summary>File</summary><div class="col"><span class="break muted">{one.path}</span>{#each one.copies as c}<span class="break muted">Also at {c}</span>{/each}
  <span class="muted">Added {when(one.addedAt)}{one.openedAt ? ` · opened ${when(one.openedAt)}` : ''}</span><button disabled={one.state !== 'ok'} onclick={() => app.reveal(one)}>{SHOW}</button>{#if !web}
    {#if app.isPublic(one)}<span class="muted">In Default, which goes public when you press Commit to website.</span>{/if}<DefaultButtons items={[one]} />{/if}</div></details>
