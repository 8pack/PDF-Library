<script>
  import { app } from '../lib/state.svelte.js';
  import { small } from '../lib/screen.js';
  import { VIEWS } from '../lib/views.js';
  const at = $derived(VIEWS.findIndex((v) => v.key === app.view));
  const pick = (key) => { if (key !== app.view) app.setView(key); };
</script>
<div role="group" aria-label="View size">
  {#each VIEWS as v, i (v.key)}
    <button class="big" aria-pressed={i === at} onclick={() => pick(v.key)} onpointerdown={(e) => e.target.releasePointerCapture?.(e.pointerId)} onpointerenter={(e) => { if (e.buttons === 1) pick(v.key); }}>
      <span class="line"><i class={{ on: i <= at, none: i === 0 }}></i><span class={['dot', { on: i <= at, now: i === at }]}><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={v.d} /></svg></span><i class={{ on: i < at, none: i === VIEWS.length - 1 }}></i></span>
      <span class="label">{small.current ? v.short ?? v.label : v.label}</span>
    </button>
  {/each}
</div>
<style>
  div { display: flex; width: 100%; user-select: none; touch-action: pan-y; }
  button { flex: 1 1 0; min-width: 0; display: flex; flex-direction: column; align-items: center; gap: 3px; padding: 2px 0; border: 0; background: none; color: var(--muted); }
  button[aria-pressed=true] { color: var(--text); }
  .line { display: flex; align-items: center; width: 100%; } i { flex: 1; height: 2px; background: var(--ctlline); } i.on { background: var(--accent); } i.none { background: none; }
  .dot { flex: none; display: flex; align-items: center; justify-content: center; width: 26px; height: 26px; border-radius: 50% !important; border: 2px solid var(--ctlline); background: var(--panel); transition: transform .25s ease, background .25s ease; }
  .dot.on { border-color: var(--accent); } .dot.now { background: var(--active); transform: scale(1.15); } button:hover .dot { border-color: var(--link); }
  .label { font-size: 11px; white-space: nowrap; overflow: hidden; max-width: 100%; text-overflow: ellipsis; }
</style>
