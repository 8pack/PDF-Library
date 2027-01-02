<script>
  // The PDFs that were started and not finished, the latest first.
  import { app } from '../lib/state.svelte.js';
  import { progress } from '../lib/filter.js';
  import Thumb from './Thumb.svelte';
  let { fold, aside, oncontext } = $props();
  const KEY = 'continue', shut = $derived(app.closed.has(KEY));
  function open(m) { app.sel = app.anchor = m.id; app.picked = new Set([m.id]); app.open(m); }
</script>
<section aria-label="Continue reading"><h2><button class={['head', { shut }]} aria-expanded={!shut} onclick={() => app.fold(KEY)}><svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 4l4 4 4-4" /></svg>Continue reading</button></h2>
  {#if !shut}<div transition:fold style="display:grid"><div class="in"><div class="strip">
    {#each app.reading as m (m.id)}<div class="one"><button class="go big" title={m.name} onclick={() => open(m)} onauxclick={(e) => aside(e, m)} oncontextmenu={(e) => oncontext(e, m)}><span class="pic"><Thumb manual={m} /></span><span class="what"><span class="title">{m.name}</span><small class="muted">Page {m.lastPage} of {m.pages}</small><span class="bar"><i style="width:{progress(m) * 100}%"></i></span></span></button>
      <button class="plain x" aria-label="Take {m.name} out of Continue reading" title="Take out of this row until it is opened again" onclick={() => app.doneReading(m)}>×</button></div>{/each}
  </div></div></div>{/if}</section>
<style>
  section { flex: none; } h2 { font-size: 15px; }
  .head { display: flex; gap: 10px; align-items: center; width: 100%; padding: 6px 10px; border: 0; background: none; color: inherit; text-align: left; transition: background-color .15s ease, box-shadow .15s ease; } .head:hover { background: var(--hover); box-shadow: inset 3px 0 0 var(--accent); }
  .head svg { flex: none; transition: transform .25s ease; } .head.shut svg { transform: rotate(-90deg); }
  .in { min-width: 0; min-height: 0; } .strip { display: flex; gap: 12px; overflow-x: auto; padding: 8px 2px 10px; scroll-snap-type: x proximity; }
  .one { position: relative; flex: 0 0 250px; scroll-snap-align: start; border: 1px solid var(--edge); border-radius: 10px; background: var(--card); overflow: hidden; } .one:hover { border-color: var(--accent); }
  .go { display: flex; gap: 0; align-items: stretch; width: 100%; height: 78px; padding: 0; border: 0; border-radius: 0 !important; background: none; text-align: left; }
  .pic { flex: 0 0 58px; display: flex; align-items: center; justify-content: center; overflow: hidden; background: var(--thumb); border-right: 1px solid var(--line); }
  .what { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px; justify-content: center; padding: 0 34px 0 12px; } .title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 600; }
  .bar { height: 4px; border-radius: 2px; background: var(--thumb); overflow: hidden; } .bar i { display: block; height: 100%; background: var(--accent); }
  .x { position: absolute; top: 0; right: 0; width: 34px; padding: 0; color: var(--muted); }
</style>
