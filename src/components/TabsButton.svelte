<script>
  // On a phone: how many PDFs are open, and a list of them to go to or close.
  import { app, go } from '../lib/state.svelte.js';
  import { tabs } from '../lib/tabs.svelte.js';
  let up = $state(false);
  const close = (id) => { tabs.close(id); if (!tabs.list.length) up = false; };
</script>
<svelte:window onkeydowncapture={(e) => { if (up && e.key === 'Escape') { e.stopPropagation(); up = false; } }} />
{#if tabs.shown.length}<button class="count" aria-label="Open PDFs: {tabs.shown.length}" aria-expanded={up} onclick={() => (up = !up)}><span>{tabs.shown.length}</span></button>{/if}
{#if up}<button class="backdrop" aria-label="Close the list" onclick={() => (up = false)}></button>
  <div class="sheet rise" role="group" aria-label="Open PDFs"><div class="row"><strong class="grow">Open PDFs</strong>{#if tabs.canReopen}<button class="plain" onclick={() => { up = false; tabs.reopen(); }}>Reopen closed</button>{/if}<button class="plain" onclick={() => { up = false; tabs.close(tabs.list.map((t) => t.id)); }}>Close all</button></div>
    {#each tabs.shown as t (t.id)}<div class={['line', { on: t.id === tabs.active }]}><button class="plain go" aria-current={t.id === tabs.active ? 'page' : undefined} onclick={() => { up = false; tabs.show(t.id); }}><span class="name">{t.m.name}</span><span class="muted">p. {t.page}</span></button><button class="plain x" aria-label="Close {t.m.name}" onclick={() => close(t.id)}>×</button></div>{/each}
    {#if app.route.page === 'view'}<button onclick={() => { up = false; go('#/'); }}>Open another from the library</button>{/if}</div>{/if}
<style>
  .count { flex: none; display: grid; place-items: center; width: 44px; height: 44px; padding: 0; border: 0; background: none; } .count span { display: grid; place-items: center; min-width: 24px; height: 24px; padding: 0 4px; border: 2px solid currentColor; border-radius: 6px; font-size: 13px; font-weight: 700; }
  .sheet { position: fixed; inset: auto 0 0; z-index: 21; max-height: 70vh; overflow: auto; display: flex; flex-direction: column; gap: 2px; padding: 12px 10px 18px; background: var(--card); border-top: 1px solid var(--ctlline); border-radius: 14px 14px 0 0; box-shadow: 0 -10px 30px rgba(0,0,0,.4); }
  .row { padding: 0 2px 6px 12px; } .row .plain { color: var(--link); min-height: 44px; } .line { flex: none; display: flex; border-radius: 8px; } .on { background: var(--active); } .on .muted { color: inherit; }
  .go { flex: 1; min-width: 0; min-height: 48px; display: flex; align-items: center; gap: 12px; text-align: left; } .name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .x { width: 44px; min-height: 48px; padding: 0; } .sheet > button { margin-top: 8px; min-height: 44px; }
</style>
