<script>
  // The read-only page for a phone.
  import { onMount } from 'svelte';
  import { applyLook } from './lib/looks.js';
  import { matcher, sorters } from './lib/filter.js';
  import { tint } from './lib/icons.js';
  import { angleOf } from '../shared/turn.js';
  import Thumb from './components/Thumb.svelte';
  import TagIcon from './components/TagIcon.svelte';
  let lib = $state.raw(null), locked = $state(false), pin = $state(''), message = $state(''), q = $state(''), hits = $state.raw([]), tag = $state(null);
  let open = $state.raw(null), pdf = $state.raw(null), page = $state(1), zoom = $state('fit'), scale = $state(1), Page = $state.raw(null), task, sheet = $state();
  const get = async (p) => { const r = await fetch('/api' + p), j = await r.json(); if (r.status === 401) locked = true; if (!r.ok) throw new Error(j.error); return j; };
  async function load() { try { lib = await get('/library'); locked = false; applyLook(lib.settings.theme, lib.settings.border); } catch (e) { if (!locked) message = e.message; } }
  onMount(() => { applyLook(); load(); const back = () => { if (open && !location.hash) shut(); }; addEventListener('popstate', back); return () => removeEventListener('popstate', back); });
  async function login(e) { e.preventDefault(); const r = await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pin }) }); pin = ''; if (r.ok) { message = ''; load(); } else message = (await r.json()).error; }
  const folderTags = $derived(new Map(lib?.folders.map((f) => [f.id, f.tags]))), tags = $derived(new Map(lib?.tags.map((t) => [t.id, t])));
  const tagsOf = (m) => [...new Set([...m.tags, ...m.folderIds.flatMap((f) => folderTags.get(f) ?? [])])].map((t) => tags.get(t)).filter(Boolean);
  const items = $derived.by(() => { const ok = matcher(q); return (lib?.manuals ?? []).map((m) => ({ ...m, all: tagsOf(m) })).filter((m) => ok(m, m.all) && (!tag || m.all.some((t) => t.id === tag))).sort(sorters.name); });
  $effect(() => { const s = q; if (s.trim().length < 2) { hits = []; return; } let old = false; const t = setTimeout(async () => { const r = await get('/search?q=' + encodeURIComponent(s)).catch(() => []); if (!old) hits = r.map((h) => ({ ...h, m: lib.manuals.find((m) => m.id === h.id) })).filter((h) => h.m); }, 300); return () => { old = true; clearTimeout(t); }; });
  async function show(m, at) {
    if (m.state !== 'ok') { message = 'That file can’t be reached from the laptop right now.'; return; }
    message = ''; open = m; location.hash = 'read'; page = at ?? 1; zoom = 'fit';
    try { const lib = await import('./lib/pdf.js'); Page = (await import('./components/PdfPage.svelte')).default; task = lib.openPdf(m.id); pdf = await task.promise; page = Math.min(page, pdf.numPages); } catch { message = 'This manual can’t be opened here.'; }
  }
  function shut() { open = null; pdf = null; task?.destroy(); task = null; }
  const turn = (n, where = 'top') => { n = Math.min(Math.max(1, Math.trunc(n) || 1), pdf.numPages); if (n !== page) { page = n; sheet?.scrollTo(where); } };
</script>
{#if locked}<form class="lock" onsubmit={login}><h1>Personal PDF Library</h1><label>PIN <input type="password" inputmode="numeric" autocomplete="off" maxlength="6" bind:value={pin}></label><button class="primary" disabled={pin.length !== 6}>Open</button>{#if message}<span class="warn" role="alert">{message}</span>{/if}</form>
{:else if open}<div class="read"><header><button onclick={() => history.back()}>← Back</button><strong class="grow">{open.name}</strong></header>
  {#if pdf && Page}<Page bind:this={sheet} {pdf} {page} {zoom} angle={angleOf(open.turned, page)} onpage={turn} onscale={(s) => (scale = s)} />{:else}<p class="lock">{message || 'Opening…'}</p>{/if}
  {#if pdf}<footer><button onclick={() => turn(page - 1)} disabled={page <= 1} aria-label="Previous page">‹</button><label><input type="number" inputmode="numeric" aria-label="Page" value={page} onchange={(e) => { turn(Number(e.target.value)); e.target.value = page; }}> / {pdf.numPages}</label><button onclick={() => turn(page + 1)} disabled={page >= pdf.numPages} aria-label="Next page">›</button><button onclick={() => (zoom = Math.max(.25, scale / 1.3))} aria-label="Zoom out">−</button><button onclick={() => (zoom = 'fit')}>Fit</button><button onclick={() => (zoom = Math.min(5, scale * 1.3))} aria-label="Zoom in">+</button></footer>
    {#if open.saved.length}<div class="saved">{#each open.saved as s (s.id)}<button class="chip" aria-pressed={s.page === page} onclick={() => turn(s.page)}>{s.label} · {s.page}</button>{/each}</div>{/if}{/if}</div>
{:else if lib}<main>
  <div class="top"><input class="wide" type="search" aria-label="Search manuals" placeholder="Search manuals…" bind:value={q}></div>
  {#if message}<span class="warn" role="alert">{message}</span>{/if}
  <div class="tags">{#each lib.tags as t (t.id)}<button class="chip" style={tint(t)} aria-pressed={tag === t.id} onclick={() => (tag = tag === t.id ? null : t.id)}><TagIcon tag={t} />{t.name}</button>{/each}</div>
  {#each items as m (m.id)}<button class={['item big', { dim: m.state !== 'ok' }]} onclick={() => show(m)}><span class="thumb"><Thumb manual={m} /></span><span class="grow break"><strong>{m.name}</strong><br><span class="muted">{m.folder}{m.pages ? ` · ${m.pages} page${m.pages === 1 ? "" : "s"}` : ''}</span></span></button>{:else}<p class="muted">No manuals found</p>{/each}
  {#if hits.length}<h2>Inside manuals</h2>{#each hits as h (h.id + '-' + h.page)}<button class="item big" onclick={() => show(h.m, h.page)}><span class="grow break"><strong>{h.m.name}</strong> <span class="muted">· page {h.page}</span><br>{#each h.snippet.split(/[\x01\x02]/) as p, i}{#if i % 2}<mark>{p}</mark>{:else}{p}{/if}{/each}</span></button>{/each}{/if}
</main>{:else}<p class="lock">{message || 'Loading…'}</p>{/if}
<style>
  main { max-width: 720px; margin: auto; padding: 0 14px 30px; display: flex; flex-direction: column; gap: 10px; } .top { position: sticky; top: 0; z-index: 2; padding: 12px 0 4px; background: var(--page); } input, button { min-height: 44px; font-size: 16px; }
  .tags, .saved { display: flex; gap: 6px; overflow-x: auto; flex-shrink: 0; } .chip { min-height: 38px; font-size: 14px; flex-shrink: 0; } .saved { padding: 0 10px 10px; background: var(--panel); }
  .item { display: flex; gap: 12px; align-items: center; padding: 10px; text-align: left; background: var(--card); } .dim { opacity: .55; } .thumb { flex: none; width: 48px; height: 64px; display: grid; place-items: center; overflow: hidden; background: var(--thumb); border-radius: 4px; }
  .lock { max-width: 320px; margin: 18vh auto 0; padding: 20px; display: flex; flex-direction: column; gap: 16px; text-align: center; }
  .read { height: 100dvh; display: flex; flex-direction: column; } header, footer { display: flex; gap: 8px; align-items: center; justify-content: center; padding: 8px 10px; background: var(--panel); } header strong { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } footer input { width: 64px; text-align: center; padding: 0 4px; }
</style>
