<script>
  // Product info worked out from file names, folders and first pages. Nothing is saved until it is accepted here.
  import { onMount } from 'svelte';
  import { api, app, plural, RESTART } from '../lib/state.svelte.js';
  const FIELDS = [['brand', 'Brand'], ['model', 'Model number'], ['device', 'Device']], STEP = 100;
  let list = $state(null), only = $state(''), most = $state(STEP), busy = $state(false), old = $state(false);
  async function load() {
    try {
      const got = (await api('GET', '/suggestions')).flatMap((s) => { const m = app.byId.get(s.id); return m && !m.given ? [{ ...s, m, on: s.sure }] : []; }); // What came with the website can't be changed.
      list = got.sort((a, b) => b.sure - a.sure || a.m.path.localeCompare(b.m.path, undefined, { numeric: true }));
    } catch (e) { if (e.status !== 404) throw e; old = true; }
  }
  onMount(() => app.try(load));
  const groups = $derived([...Map.groupBy(list ?? [], (s) => s.brand ?? s.m.brand)].map(([k, v]) => [k, v.length]).sort((a, b) => b[1] - a[1]));
  const shown = $derived((list ?? []).filter((s) => !only || (s.brand ?? s.m.brand) === only.slice(1))), chosen = $derived(shown.filter((s) => s.on));
  const all = (on) => { for (const s of shown) s.on = on; };
  async function accept() {
    const items = chosen.map((s) => ({ id: s.id, ...Object.fromEntries(FIELDS.filter(([k]) => s[k]?.trim()).map(([k]) => [k, s[k].trim()])) })), done = new Set(items.map((i) => i.id));
    busy = true;
    await app.try(async () => {
      await api('POST', '/suggestions', { items }); await app.load();
      list = list.filter((s) => !done.has(s.id));
      app.say(`Product info added to ${plural(items.length, 'PDF')}`, () => app.try(async () => { await api('POST', '/suggestions', { items: items.map((i) => ({ id: i.id, ...Object.fromEntries(FIELDS.filter(([k]) => i[k]).map(([k]) => [k, ''])) })) }); await app.load(); await load(); }));
    });
    busy = false;
  }
  async function skip(some) {
    const off = some.map((s) => s.id), gone = new Set(off);
    await app.try(async () => { await api('POST', '/suggestions', { off }); list = list.filter((s) => !gone.has(s.id)); app.say(`No more suggestions for ${some.length === 1 ? `“${some[0].m.name}”` : plural(some.length, 'PDF')}`, () => app.try(async () => { await api('POST', '/suggestions', { on: off }); await load(); })); });
  }
</script>
<h1>Suggested product info</h1>
<span class="muted">Worked out on this device from each PDF’s name, its folder and its first pages. Nothing is saved until you accept it, and what you have already filled in is never changed. Some will be wrong, so look them over. The surest ones are ticked.</span>
{#if old}<span class="warn">{RESTART}</span>
{:else if !list}<span class="muted">Looking through your PDFs…</span>
{:else if !list.length}<span>There is nothing to suggest right now. New PDFs are looked at each time you open this page.</span>
{:else}
  <div class="row bar">
    {#if groups.length > 1}<label>Show <select bind:value={only} onchange={() => (most = STEP)}><option value="">All ({list.length})</option>{#each groups as [k, n] (k)}<option value={'=' + k}>{k || 'No brand'} ({n})</option>{/each}</select></label>{/if}
    <button onclick={() => all(true)}>Tick all</button><button onclick={() => all(false)}>Untick all</button><span class="grow"></span>
    <button class="primary" disabled={!chosen.length || busy} onclick={accept}>Accept {plural(chosen.length, 'PDF')}</button>
  </div>
  {#each shown.slice(0, most) as s (s.id)}<section class={['panel', { off: !s.on }]}>
    <div class="row" style="flex-wrap:nowrap"><label class="grow"><input type="checkbox" bind:checked={s.on}> <strong class="break">{s.m.name}</strong></label><a href="#/view/{s.id}">Open</a><button class="plain" title="Don’t suggest anything for this PDF again" aria-label="Don’t suggest anything for {s.m.name} again" onclick={() => skip([s])}>×</button></div>
    <span class="muted break where">{s.m.path.split(/[\\/]/).slice(-4, -1).join(' › ')}</span>
    <div class="fields">{#each FIELDS as [k, label] (k)}<label>{label}{#if s.why[k]}<input class="wide" bind:value={s[k]} maxlength="200"><small class="muted">From {s.why[k]}</small>{:else}<input class="wide" value={s.m[k]} disabled placeholder="–">{/if}</label>{/each}</div>
  </section>{/each}
  {#if shown.length > most}<button onclick={() => (most += STEP)}>Show {Math.min(STEP, shown.length - most)} more of {shown.length - most}</button>{/if}
{/if}
<style>
  .bar { position: sticky; top: -32px; z-index: 2; padding: 10px 0; background: var(--page); } .off .fields { opacity: .5; } .where { font-size: 13px; }
  section { display: flex; flex-direction: column; gap: 6px; } .fields { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 12px; } .fields label { display: flex; flex-direction: column; gap: 3px; }
</style>
