<script>
  // The open PDFs above everything else, with the library first.
  import { tick } from 'svelte';
  import { flip } from 'svelte/animate';
  import { SHOW, app, plural, viewing } from '../lib/state.svelte.js';
  import { calm } from '../lib/page.js';
  import { tabs } from '../lib/tabs.svelte.js';
  let strip = $state(), menu = $state.raw(null), held = null; // menu: { id } for a tab, { all } for the list of them, or neither for the library. With x and y.
  const home = $derived(app.route.page === 'library'), still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const one = $derived(menu?.id ? app.byId.get(menu.id) : null), after = $derived(menu?.id ? tabs.after(menu.id) : []);
  $effect(() => { const id = tabs.active; void tabs.list.length; if (id) strip?.querySelector(`[data-tab="${id}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: calm() }); });
  async function open(e, what, w = 230, h = 400) {
    e.preventDefault();
    const r = e.currentTarget.getBoundingClientRect(), x = what.all ? r.right - w : e.clientX || r.left + 12, y = what.all ? r.bottom + 4 : e.clientY || r.bottom; // The menu key has no pointer position.
    menu = { ...what, x: Math.max(4, Math.min(x, innerWidth - w - 6)), y: Math.max(4, Math.min(y, innerHeight - h)) };
    await tick(); (document.querySelector('.tabmenu [aria-current]') ?? document.querySelector('.tabmenu button'))?.focus();
  }
  const act = (fn) => () => { const m = { id: menu.id, one, after }; menu = null; fn(m); }; // What it was for, since that is gone with the menu.
  function keys(e) { // While a menu is open, the keys are for it and not for the PDF below.
    if (!menu) return;
    if (e.key !== 'Tab' && e.key !== 'Enter' && e.key !== ' ') e.stopPropagation();
    if (e.key === 'Escape') { const id = menu.id; menu = null; strip.querySelector(`[data-tab="${id}"] button`)?.focus(); }
    const d = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (d) { e.preventDefault(); const all = [...document.querySelectorAll('.tabmenu button:not(:disabled)')]; all.at((all.indexOf(document.activeElement) + d) % all.length)?.focus(); }
  }
  function over(e, id) { // Changes places once the pointer is past the middle, so that wide and narrow tabs don't swap back and forth.
    if (!held) return;
    e.preventDefault();
    if (held === id) return;
    const at = (x) => tabs.list.findIndex((t) => t.id === x), r = e.currentTarget.getBoundingClientRect(), from = at(held), to = at(id);
    if (from < to ? e.clientX > r.left + r.width / 2 : e.clientX < r.left + r.width / 2) tabs.move(held, to);
  }
  const middle = (e, fn) => { if (e.button === 1) { e.preventDefault(); fn(); } };
</script>
<svelte:window onkeydowncapture={keys} onresize={() => (menu = null)} />
{#snippet paper()}<svg class="paper" width="14" height="17" viewBox="0 0 14 17" aria-hidden="true"><path d="M1 1h8l4 4v11H1z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" /><path d="M3.500 9h7v4h-7z" fill="var(--c5)" /></svg>{/snippet}

<nav class="strip" aria-label="Open PDFs">
  <div class={['tab lib', { on: home }]}><button class="to" aria-current={home ? 'page' : undefined} onclick={() => { if (!home) location.hash = '#/'; }} oncontextmenu={(e) => open(e, {}, 230, 120)}><svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" aria-hidden="true"><path d="M2 2h3v12H2zM6.500 2h3v12h-3zM11 3.200l2.300-.6 1.700 10.600-2.300.6z" /></svg>Library</button></div>
  <div class="tabs" bind:this={strip} onwheel={(e) => { if (!e.ctrlKey && !e.deltaX) strip.scrollLeft += e.deltaY; }}>
    {#each tabs.shown as t (t.id)}<!-- svelte-ignore a11y_no_static_element_interactions --><div data-tab={t.id} class={['tab', { on: t.id === tabs.active, dim: t.m.state !== 'ok' }]} animate:flip={{ duration: still ? 0 : 200 }} draggable="true"
      ondragstart={(e) => { held = t.id; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', t.m.name); }} ondragover={(e) => over(e, t.id)} ondrop={(e) => { if (held) e.preventDefault(); }} ondragend={() => (held = null)}
      onmousedown={(e) => { if (e.button === 1) e.preventDefault(); }} onauxclick={(e) => middle(e, () => tabs.close(t.id))} oncontextmenu={(e) => open(e, { id: t.id })}>
      <button class="to" title={t.m.name} aria-current={t.id === tabs.active ? 'page' : undefined} onclick={() => tabs.show(t.id)} onkeydown={(e) => { if (e.key === 'Delete') { e.stopPropagation(); tabs.close(t.id); } }}>{@render paper()}<span class="name">{t.m.name}</span></button>
      <button class="x" aria-label="Close {t.m.name}" title="Close" onclick={() => tabs.close(t.id)}>×</button></div>{/each}
  </div>
  <button class="all" aria-label="All open PDFs" title="All open PDFs" aria-haspopup="menu" aria-expanded={!!menu?.all} onclick={(e) => open(e, { all: true }, 330, 480)}><svg width="14" height="14" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 4l4 4 4-4" /></svg></button>
</nav>

{#if menu}
  <button class="backdrop" aria-label="Close menu" onclick={() => (menu = null)} oncontextmenu={(e) => { e.preventDefault(); menu = null; }}></button>
  <div role="menu" class={['tabmenu', { wide: menu.all }]} style="left:{menu.x}px;top:{menu.y}px">
    {#if menu.all}<span class="muted head">{plural(tabs.shown.length, 'PDF')} open</span>
      <div class="list">{#each tabs.shown as t (t.id)}<button role="menuitem" class="go" aria-current={t.id === tabs.active ? 'page' : undefined} onclick={act(() => tabs.show(t.id))}>{@render paper()}<span class="name grow">{t.m.name}</span><span class="muted">p. {t.page}</span></button>{/each}</div><hr>
    {:else if one}<button role="menuitem" onclick={act((m) => tabs.close(m.id))}>Close</button>
      <button role="menuitem" disabled={tabs.list.length < 2} onclick={act((m) => tabs.others(m.id))}>Close other tabs</button>
      <button role="menuitem" disabled={!after.length} onclick={act((m) => tabs.close(m.after))}>Close tabs to the right</button>{/if}
    <button role="menuitem" onclick={act(() => tabs.close(tabs.list.map((t) => t.id)))}>Close all tabs</button>
    <button role="menuitem" disabled={!tabs.canReopen} onclick={act(() => tabs.reopen())}>Reopen closed tab</button>
    {#if one && (!viewing || app.inDefault(one))}<hr>
      {#if !viewing}<button role="menuitem" onclick={act((m) => app.favourite([m.id], !m.one.favourite))}>{one.favourite ? 'Remove from favourites' : 'Favourite'}</button>{/if}
      {#if app.inDefault(one)}<button role="menuitem" onclick={act((m) => app.copyLink(m.one, tabs.shown.find((t) => t.id === m.id)?.page))}>Copy link to this page</button>{/if}
      {#if !viewing}<button role="menuitem" disabled={one.state !== 'ok'} onclick={act((m) => app.reveal(m.one))}>{SHOW}</button>{/if}{/if}
  </div>
{/if}
<style>
  .strip { flex: none; display: flex; align-items: flex-end; gap: 2px; padding: 6px 8px 0; background: var(--page); border-bottom: 1px solid var(--line); user-select: none; }
  .tabs { flex: 1; min-width: 0; display: flex; gap: 2px; overflow-x: auto; scrollbar-width: none; } .tabs::-webkit-scrollbar { display: none; }
  .tab { position: relative; flex: 0 1 220px; min-width: 150px; height: 38px; display: flex; align-items: center; border-radius: 8px 8px 0 0; color: var(--muted); transition: background-color .15s ease, color .15s ease; } .tab:hover { background: var(--hover); color: var(--text); }
  .tab.on { background: var(--panel); color: var(--text); box-shadow: inset 0 2px 0 var(--accent); } .lib { flex: none; min-width: 0; } .tab.dim .name { opacity: .55; }
  .tab button { border: 0; background: none; color: inherit; } .tab :focus-visible, .all:focus-visible { outline-offset: -2px; }
  .to { flex: 1; min-width: 0; height: 100%; display: flex; align-items: center; gap: 8px; padding: 0 4px 0 12px; text-align: left; } .lib .to { padding-right: 14px; } svg { flex: none; }
  .name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .x { flex: none; width: 26px; min-height: 26px; margin-right: 6px; padding: 0; line-height: 1; opacity: .7; } .x:hover { opacity: 1; background: var(--active) !important; }
  .all { flex: none; width: 38px; min-height: 34px; margin-bottom: 2px; padding: 0; display: grid; place-items: center; border: 0; background: none; } .all:hover { background: var(--hover); }
  [role=menu] { position: fixed; z-index: 21; width: 230px; max-height: calc(100vh - 60px); display: flex; flex-direction: column; padding: 6px; background: var(--ctl); border: 1px solid var(--ctlline); border-radius: 8px; box-shadow: 0 10px 30px rgba(0,0,0,.6); } .wide { width: 330px; }
  .list { min-height: 0; overflow: auto; display: flex; flex-direction: column; } .head { padding: 6px 12px; } hr { margin: 6px auto; } .go { flex: none; display: flex; align-items: center; gap: 10px; }
  [role=menuitem] { text-align: left; border: 0; background: none; } [role=menuitem]:hover:not(:disabled), [aria-current][role=menuitem] { background: var(--active); } [aria-current] .muted { color: inherit; }
</style>
