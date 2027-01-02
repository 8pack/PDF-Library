<script>
  import { onMount, tick, untrack } from 'svelte';
  import { cubicOut } from 'svelte/easing';
  import { SHOW, api, app, plural, viewing, web } from '../lib/state.svelte.js';
  import { asQuery, exact, pattern } from '../../shared/find.js';
  import { careful } from '../lib/careful.js';
  import { about, progress, ends, fields, finder, fitting, matcher, savedText } from '../lib/filter.js';
  import { visible } from '../lib/folders.js';
  import { glide } from '../lib/page.js';
  import { tint } from '../lib/icons.js';
  import { VIEWS } from '../lib/views.js';
  import FindOptions from './FindOptions.svelte';
  import AddTag from './AddTag.svelte';
  import BulkField from './BulkField.svelte';
  import DefaultButtons from './DefaultButtons.svelte';
  import Continue from './Continue.svelte';
  import Publish from './Publish.svelte';
  import Sidebar from './Sidebar.svelte';
  import Details from './Details.svelte';
  import DetailsView from './DetailsView.svelte';
  import ViewSlider from './ViewSlider.svelte';
  import TabsButton from './TabsButton.svelte';
  import { tabs } from '../lib/tabs.svelte.js';
  import Star from './Star.svelte';
  import Thumb from './Thumb.svelte';
  import { pastePicture } from '../lib/paste.js';
  import TagIcon from './TagIcon.svelte';
  import { grouped, listed, passes } from '../lib/listing.js';
  import { narrow, small } from '../lib/screen.js';

  let leftNarrow = $state(false), rightNarrow = $state(narrow.current && app.peek), options = $state(false), main, box, menu = $state(null), inside = $state.raw(app.inside.key === asQuery(app.q, app.how) ? app.inside.list : []), searching = $state(false), trouble = $state(''), cut = $state(false), finding = $state();
  app.peek = false; // Set when the viewer sends someone here to see a PDF's details.
  const left = $derived(narrow.current ? leftNarrow : app.settings.leftOpen), right = $derived(narrow.current ? rightNarrow : app.settings.rightOpen);
  const flipLeft = () => (narrow.current ? ((leftNarrow = !leftNarrow), (rightNarrow = false)) : app.set({ leftOpen: !left })), flipRight = () => (narrow.current ? ((rightNarrow = !rightNarrow), (leftNarrow = false)) : app.set({ rightOpen: !right }));

  const view = $derived(VIEWS.find((v) => v.key === app.view) ?? VIEWS[5]);
  const items = $derived(listed(app));
  /** How many PDFs would show if All PDFs had those in Default too. */
  const inDefault = $derived.by(() => { if (items.length || app.nav !== 'all' || app.choice.withDefault || app.choice.hideDefault) return 0; const match = matcher(app.sought.q, app.sought.how); return app.manuals.filter((m) => { const tags = app.allTags(m); return m.folderIds.includes(app.defaultId) && app.tagFilter.every((t) => tags.some((x) => x.id === t)) && match(m, tags); }).length; });
  const groups = $derived(grouped(app, items));
  // Search opens every group, so that no match is out of sight. Those folded meanwhile are forgotten when it ends.
  let closedInSearch = $state.raw(new Set());
  const seeking = $derived(!!app.q.trim()), closed = $derived(seeking ? closedInSearch : app.closed);
  $effect(() => { if (!seeking) closedInSearch = new Set(); });
  function flip(key) { if (!seeking) return app.fold(key); const s = new Set(closedInSearch); if (!s.delete(key)) s.add(key); closedInSearch = s; }
  /** Folds a group in the time the side panels take. The height follows the cards, which get their real one only once in view. */
  const fold = () => ({ duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 250, easing: cubicOut, css: (t) => `grid-template-rows:${t}fr;overflow:hidden` });
  const group = (e, by) => app.set({ group: false, folders: false, brands: false, [by]: e.target.checked }); // One at a time.
  const indent = (g, by = 20) => Math.min(g.depth ?? 0, 6) * by;
  function jump(id) {
    const g = groups.find((x) => x.id === id);
    if (g && closed.has(g.key)) flip(g.key);
    const el = document.getElementById('folder-' + id);
    if (!el) return;
    glide(main, el, main.querySelector('.top').offsetHeight + 8);
    el.focus({ preventScroll: true });
  }
  const order = $derived(visible(groups, closed).map((m) => m.id));
  const picked = $derived([...app.picked].map((i) => app.byId.get(i)).filter(Boolean));
  const results = $derived(inside.map((r) => ({ ...r, m: app.byId.get(r.id) })).filter((r) => r.m && passes(app, r.m, app.allTags(r.m))));
  /** Saved pages whose name or note has what was searched for. */
  const marked = $derived.by(() => {
    const { q, how } = app.sought;
    if (!q.trim()) return [];
    const find = finder(q, how), out = [];
    for (const m of app.manuals) if ((m.saved.length || m.highlights?.length) && passes(app, m, app.allTags(m))) {
      for (const s of m.saved) if (find(savedText(s))) out.push({ key: 'saved' + s.id, m, page: s.page, title: s.label, text: s.note });
      for (const h of m.highlights ?? []) if (find([h.text, h.note])) out.push({ key: 'light' + h.id, m, page: h.page, title: h.text, text: h.note, color: h.color });
    }
    return out.slice(0, 100);
  });
  let naming = $state(null); // The name being typed for a saved search.
  const kept = $derived((app.settings.searches ?? []).some((s) => app.same(s, app.search)));
  const navLabel = $derived(app.nav === 'fav' ? 'Favourites' : app.nav === 'recent' ? 'Recently opened' : app.nav === 'warranty' ? 'Warranties' : (app.folders.find((f) => f.id === app.nav)?.kind === 'default' ? '' : 'Folder: ') + (app.folders.find((f) => f.id === app.nav)?.name ?? ''));
  const filtering = $derived(app.nav !== 'all' || app.q.trim() || app.tagFilter.length);

  $effect(() => { // Search inside manuals once typing settles. Later answers never replace newer ones.
    const { q, how } = app, own = exact(how), key = asQuery(q, how);
    trouble = '';
    if (q.trim().length < (own ? 1 : 2)) { inside = []; cut = searching = false; return; }
    if (how.regex) try { pattern(q, how); } catch { searching = false; return; } // Still being typed. What is wrong shows under the field.
    let old = false;
    searching = true;
    const t = setTimeout(async () => { try { const r = await api('GET', '/search?' + key);
      if (own && !r.exact) throw new Error('Searching inside PDFs this way needs a restart first: Settings → Performance and backup → Restart the helper.'); // A helper from before this existed.
      if (!old) { inside = own ? r.results : r; cut = !!r.more; app.inside = { key, list: inside }; } } catch (e) { if (!old) { inside = []; cut = false; if (own) trouble = e.message; } } if (!old) searching = false; }, own ? 300 : 220);
    return () => { old = true; clearTimeout(t); };
  });
  $effect(() => { // A regular expression is tried out of the way first. Until it works, the list stays as it was.
    const { q, how } = app;
    if (!how.regex || !q.trim()) { app.tried = { q, how }; app.wrong = ''; return; }
    let old = false, re;
    try { re = pattern(q, how); } catch (e) { app.wrong = e.message; return; }
    careful(re, untrack(() => app.manuals.flatMap((m) => fields(m, app.allTags(m))))).then(() => { if (!old) { app.tried = { q, how }; app.wrong = ''; } }, (e) => { if (!old) app.wrong = e.message; });
    return () => { old = true; };
  });
  $effect(() => { void app.nav; leftNarrow = false; }); // On a phone, choosing a folder goes straight to its PDFs.
  $effect(() => { if (app.nav !== 'all' && Number.isInteger(app.nav) && !app.folders.some((f) => f.id === app.nav)) app.nav = 'all'; });
  $effect(() => { if (app.choice.hideDefault && app.nav === app.defaultId) app.nav = 'all'; });
  $effect(() => { const live = app.tagFilter.filter((t) => app.tagById.has(t)); if (live.length !== app.tagFilter.length) app.tagFilter = live; });
  $effect(() => { app.list = [...new Set([...order, ...marked.map((s) => s.m.id), ...results.map((r) => r.m.id)])]; }); // What the viewer's arrows go through.
  // The place in the list is kept as what was in view, since cards out of view only have a guessed height.
  const spots = () => [...main.querySelectorAll('[data-spot]')], from = (el) => el.getBoundingClientRect().top - main.getBoundingClientRect().top;
  function leave() {
    const top = main.querySelector('.top').offsetHeight;
    app.place = { top: main.scrollTop, spots: spots().map((el) => [el.dataset.spot, from(el), el.offsetHeight]).filter(([, y, h]) => y + h > top && y < main.clientHeight).map(([key, y]) => [key, y]) };
    app.trip = []; app.strayed = null;
  }
  function comeBack() {
    if (!app.place) return;
    const { top, spots: seen } = app.place, all = new Map(spots().map((el) => [el.dataset.spot, el])), last = app.strayed && all.get('card' + app.strayed);
    main.scrollTop = top;
    // One that was opened may have moved, when sorted by last opened. Any other will do.
    const [key, y] = seen.find(([k]) => all.has(k) && !app.trip.some((id) => k === 'card' + id)) ?? seen.find(([k]) => all.has(k)) ?? [];
    const el = top && all.get(key); // At the very top it stays there, where Continue reading is.
    if (el) main.scrollTop += from(el) - y;
    if (last && (from(last) < 0 || from(last) + last.offsetHeight > main.clientHeight)) return glide(main, last, Math.max(80, (main.clientHeight - last.offsetHeight) / 2), 1); // Went on to one further away.
    if (el) glide(main, el, y, 1);
  }
  onMount(() => { comeBack(); app.leaving = leave; return () => { app.leaving = null; clearTimeout(timer); }; });

  // ---- choosing cards, the way Windows does it
  let timer, long = false;
  function pick(e, id) {
    if (long) { long = false; return; }
    if (small.current && !app.multi && !e.shiftKey && e.pointerType !== 'mouse') { app.picked = new Set([id]); app.sel = app.anchor = id; return open(app.byId.get(id)); } // A tap opens it. Its details are in the viewer's menu.
    if (viewing) { app.picked = new Set([id]); app.sel = app.anchor = id; return; } // Choosing several is only for changing them.
    const ctrl = e.ctrlKey || e.metaKey || app.multi;
    if (e.shiftKey) {
      const b = order.indexOf(id), a = Math.max(0, order.indexOf(app.anchor) < 0 ? b : order.indexOf(app.anchor));
      app.picked = new Set([...(ctrl ? app.picked : []), ...order.slice(Math.min(a, b), Math.max(a, b) + 1)]);
      app.anchor = order[a];
    } else {
      if (ctrl) { const s = new Set(app.picked); if (!s.delete(id)) s.add(id); app.picked = s; } else app.picked = new Set([id]);
      app.anchor = id;
    }
    app.sel = id;
  }
  function press(e, id) {
    if (e.button || viewing) return;
    long = false; clearTimeout(timer);
    timer = setTimeout(() => { long = true; app.picked = new Set([...(app.multi ? app.picked : []), id]); app.multi = true; app.sel = app.anchor = id; }, 500);
  }
  const release = () => clearTimeout(timer);
  function open(m) { if (!app.multi) app.open(m); }
  function clear() { app.picked = new Set(); app.multi = false; }
  /** The middle button opens a PDF in a tab without leaving the list. */
  const aside = (e, m, page, hint) => { if (e.button === 1) { e.preventDefault(); tabs.aside([m], page, hint); } };
  const words = () => ({ q: app.q.trim(), how: app.how });
  /** page, hint: for something found inside a PDF. */
  function context(e, m, page, hint) {
    e.preventDefault(); clearTimeout(timer);
    if (long || e.pointerType === 'touch') return;
    if (!app.picked.has(m.id)) app.picked = new Set([m.id]);
    app.sel = m.id;
    const r = e.currentTarget.getBoundingClientRect(), x = e.clientX || r.left + 20, y = e.clientY || r.top + 20; // The menu key has no pointer position.
    menu = { m, page, hint, ids: page ? [m.id] : [...app.picked], x: Math.max(4, Math.min(x, innerWidth - 236)), y: Math.max(4, Math.min(y, innerHeight - (viewing || page ? 100 : 476))) };
    tick().then(() => document.querySelector('[role=menu] button')?.focus());
  }
  const reveals = !viewing; // Whether folders can be shown in Explorer.
  function folderMenu(e, folder) {
    if (!reveals) return;
    e.preventDefault(); e.stopPropagation();
    const r = e.currentTarget.getBoundingClientRect(), x = e.clientX || r.left + 20, y = e.clientY || r.top + 20;
    menu = { folder, x: Math.max(4, Math.min(x, innerWidth - 236)), y: Math.max(4, Math.min(y, innerHeight - 90)) };
    tick().then(() => document.querySelector('[role=menu] button')?.focus());
  }
  const act = (fn) => () => { const m = menu; menu = null; fn(m); };

  function keys(e) {
    if (app.route.page !== 'library' || app.dropped || app.asking || app.guide) return;
    const field = e.target.closest?.('input, select, textarea');
    if (e.key === 'Escape') { if (menu) menu = null; else if (field) field.blur(); else clear(); return; }
    if (field || menu) return;
    if (e.key === '/') { e.preventDefault(); box.focus(); box.select(); }
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') { e.preventDefault(); if (!viewing) app.picked = new Set(order); }
    else if (e.key === 'Enter' && e.target.dataset?.card) { e.preventDefault(); const m = app.byId.get(Number(e.target.dataset.card)); if (m) open(m); }
    else if (e.key.startsWith('Arrow') && !e.altKey) move(e);
  }
  function move(e) {
    const els = [...main.querySelectorAll('[data-card]')];
    if (!els.length) return;
    e.preventDefault();
    const at = els.findIndex((x) => Number(x.dataset.card) === app.sel), from = els[Math.max(at, 0)], r = from.getBoundingClientRect(), d = e.key === 'ArrowDown' ? 1 : -1;
    const gap = (x) => d * (x.getBoundingClientRect().top - r.top), off = (x) => Math.abs(x.getBoundingClientRect().left - r.left);
    const to = at < 0 ? from : e.key === 'ArrowRight' ? els[at + 1] : e.key === 'ArrowLeft' ? els[at - 1] : els.filter((x) => gap(x) > 5).sort((a, b) => gap(a) - gap(b) || off(a) - off(b))[0];
    if (!to) return;
    to.focus(); to.scrollIntoView({ block: 'nearest' });
    const id = Number(to.dataset.card);
    if (e.shiftKey) pick({ shiftKey: true }, id); else { app.sel = app.anchor = id; app.picked = new Set([id]); }
  }
  const parts = (s) => s.split(/[\x01\x02]/); // Every second piece is a match.
</script>

<svelte:window onkeydown={keys} />

{#snippet bars(open, dir)}<span class="bar" style="transform-origin:{dir > 0 ? 'left' : 'right'};transform:{open ? `translate(${5 * dir}px,0) rotate(${-45 * dir}deg) scaleX(.55)` : 'translateY(-6px)'}"></span><span class="bar" style="opacity:{open ? 0 : 1}"></span><span class="bar" style="transform-origin:{dir > 0 ? 'left' : 'right'};transform:{open ? `translate(${5 * dir}px,0) rotate(${45 * dir}deg) scaleX(.55)` : 'translateY(6px)'}"></span>{/snippet}
{#snippet cards(g)}<div class={['grid', view.key, { rows: view.row }]} style="margin-left:{indent(g)}px;grid-template-columns:{view.min ? `repeat(auto-fill,minmax(min(${view.min}px,100%),1fr))` : '1fr'}">
  {#each g.items as m (m.id)}<div data-spot="card{m.id}" class={['card', { sel: app.picked.has(m.id), dim: m.state !== 'ok', tagged: m.all.length }]}>
    <button class="body big" data-card={m.id} title={m.name} onclick={(e) => pick(e, m.id)} ondblclick={() => open(m)} onauxclick={(e) => aside(e, m)} onpointerdown={(e) => press(e, m.id)} onpointerup={release} onpointerleave={release} onpointercancel={release} oncontextmenu={(e) => context(e, m)}>
      <span class="thumb" style={view.thumb ? `width:${view.thumb[0]}px;height:${view.thumb[1]}px` : 'width:100%;aspect-ratio:3/4'}><Thumb manual={m} />{#if progress(m)}<span class="read" role="img" aria-label="At page {m.lastPage} of {m.pages}"><i style="width:{progress(m) * 100}%"></i></span>{/if}</span>
      <span class="text"><span class="name break">{m.name}</span>{#if app.nav === 'warranty'}<small class={m.warn ? 'warn' : 'muted'}>{ends(m)}</small>{:else if m.warn}<small class="warn">{m.warn}</small>{:else if view.key === 'tiles'}<small class="muted">{about(m)}</small>{/if}</span></button>
    {#if view.chips && m.all.length}<span class="chips">{@render chips(m, view.key === 'tiles' ? fitting(m.all) : undefined)}</span>{/if}
    <Star manual={m} class="corner" /></div>{/each}
</div>{/snippet}
{#snippet lines(g)}{#each g.items as m (m.id)}<div role="row" data-spot="card{m.id}" style="--in:{8 + indent(g)}px" class={['tr', { sel: app.picked.has(m.id), dim: m.state !== 'ok' }]}><div role="cell" class="row" style="flex-wrap:nowrap"><Star manual={m} size={16} />
  <button class="plain name" data-card={m.id} onclick={(e) => pick(e, m.id)} ondblclick={() => open(m)} onauxclick={(e) => aside(e, m)} oncontextmenu={(e) => context(e, m)}>{m.name}{#if app.nav === 'warranty'}<br><small class={m.warn ? 'warn' : 'muted'}>{ends(m)}</small>{:else if m.warn}<br><small class="warn">{m.warn}</small>{/if}</button></div>
  <div role="cell">{m.folder}</div><div role="cell">{m.pages ?? ''}</div><div role="cell">{@render chips(m)}</div></div>{/each}{/snippet}
{#snippet tree(list, body)}{#each list as g (g.key)}{#if g.to !== undefined}<div class="link" style="margin-left:{indent(g)}px"><button class="goto" onclick={() => jump(g.to)}>Go to subfolder {g.title} <span aria-hidden="true">→</span></button></div>
  {:else}{@const shut = !!g.title && closed.has(g.key)}<div class="set">{#if g.title}<h2 class={['group', { sub: g.depth }]}><button class={['head', { shut }]} id={g.depth === 0 ? 'folder-' + g.id : undefined} style="padding-left:{10 + indent(g)}px" title={g.path} aria-expanded={!shut} onclick={() => flip(g.key)} oncontextmenu={g.line && ((e) => folderMenu(e, g.line.at(-1)))}><svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 4l4 4 4-4" /></svg><span class="break">{#if g.line && reveals}{#each g.line as f, i (f.path)}{#if i}{' > '}{/if}<!-- svelte-ignore a11y_no_static_element_interactions --><span class="part" title={f.path} oncontextmenu={(e) => folderMenu(e, f)}>{f.title}</span>{/each}{:else}{g.title}{/if}</span></button></h2>{/if}
    {#if !shut}<div class="fold" transition:fold><div class="in">{#if g.items.length}{@render body(g)}{/if}{@render tree(g.subs, body)}</div></div>{/if}</div>{/if}{/each}{/snippet}
{#snippet chips(m, max = Infinity)}{#each m.all.slice(0, max) as t (t.id)}<button class="chip mini" style={tint(t)} aria-pressed={app.tagFilter.includes(t.id)} title="Filter by {t.name}" onclick={() => app.toggleFilter(t.id)}><TagIcon tag={t} size={12} /><span class="cut">{t.name}</span></button>{/each}{#if m.all.length > max}<button class="more" title={m.all.slice(max).map((t) => t.name).join(', ')} aria-label="{m.all.length - max} more tags" onclick={(e) => pick(e, m.id)}>+{m.all.length - max}</button>{/if}{/snippet}

{#snippet counted()}<span class="muted" style="flex:1 0 auto">{items.length.toLocaleString()} shown{#if results.length}{' · '}<a href="#inside" onclick={(e) => { e.preventDefault(); document.getElementById('inside')?.scrollIntoView({ behavior: 'smooth' }); }}>{plural(results.length, 'result')} inside PDFs ↓</a>{/if}</span>{/snippet}
{#snippet selecting()}{#if !viewing}<button onclick={() => (app.multi ? clear() : ((app.multi = true), (app.picked = new Set())))} aria-pressed={app.multi}>{app.multi ? 'Done' : 'Select'}</button>{/if}{/snippet}
{#snippet sorting()}<label>Sort <select value={app.settings.sort} onchange={(e) => app.set({ sort: e.target.value })}><option value="name">Name</option><option value="added">Date added</option><option value="recent">Recently opened</option></select></label>
      <label><input type="checkbox" checked={app.settings.group} onchange={(e) => group(e, 'group')}> Group by device</label>
      <label><input type="checkbox" checked={app.settings.folders} onchange={(e) => group(e, 'folders')}> Group by folder</label>
      <label><input type="checkbox" checked={app.settings.brands} onchange={(e) => group(e, 'brands')}> Group by brand</label>{/snippet}

<div class={['app', { narrow: narrow.current, phone: small.current }]}>
  <div class={['side', { open: left }]} style="--w:260px;justify-content:flex-end"><Sidebar onfolder={folderMenu} /></div>
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions --><main bind:this={main} onmousedown={(e) => { if (e.button === 1 && e.target.closest('button')) e.preventDefault(); }}>
    <div class="top"><button class="toggle" onclick={flipLeft} aria-label="Folders and tags" aria-expanded={left}>{@render bars(left, 1)}</button>
      <div class="findbox"><input type="search" bind:this={box} bind:value={app.q} onkeydown={(e) => finding.key(e)} aria-invalid={!!app.wrong} aria-label="Search PDFs" placeholder={small.current ? 'Search…' : 'Search names, tags, notes and inside PDFs…  ( / )'}><FindOptions bind:this={finding} how={app.how} onchange={(how) => (app.how = how)} /></div>
      <button class="toggle" onclick={flipRight} aria-label="Details" aria-expanded={right}>{@render bars(right, -1)}</button></div>
    {#if app.wrong || trouble}<p class="warn" role="status" style="margin:0">{app.wrong || trouble}</p>{/if}
    {#if filtering}<div class="row">
      {#if app.nav !== 'all'}<button class="chip" onclick={() => (app.nav = 'all')}>{navLabel} ×</button>{/if}
      {#if app.q.trim()}<button class="chip" onclick={() => (app.q = '')}>“{app.q.trim()}” ×</button>{/if}
      {#each app.tagFilter as t (t)}<button class="chip" onclick={() => app.toggleFilter(t)}>Tag: {app.tagById.get(t)?.name} ×</button>{/each}
      {#if !viewing && !kept}{#if naming === null}<button class="plain keep" onclick={() => (naming = app.q.trim() || app.tagFilter.map((t) => app.tagById.get(t)?.name).join(' + ') || navLabel)}>☆ Save this search</button>
        {:else}<form class="row" onsubmit={(e) => { e.preventDefault(); const n = naming; naming = null; if (n.trim()) app.saveSearch(n); }}><!-- svelte-ignore a11y_autofocus --><input autofocus onfocus={(e) => e.target.select()} aria-label="Name for this search" maxlength="80" bind:value={naming} onkeydown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); naming = null; } }}><button class="primary" disabled={!naming.trim()}>Save</button><button type="button" onclick={() => (naming = null)}>Cancel</button></form>{/if}{/if}
    </div>{/if}
    {#if !web && !viewing && app.folders.find((f) => f.id === app.nav)?.kind === 'default'}<Publish />{/if}
    {#if small.current}
      <div class="row">{@render counted()}<TabsButton />{@render selecting()}<button onclick={() => (options = !options)} aria-expanded={options}>View</button></div>
      {#if options}<div class="fold" transition:fold><div class="in"><div class="panel col"><ViewSlider /><div class="row" style="gap:12px">{@render sorting()}</div></div></div></div>{/if}
    {:else}<ViewSlider />
    <div class="row" style="gap:12px">{@render counted()}
      {@render sorting()}
      {@render selecting()}</div>{/if}
    {#if !right && (app.multi || picked.length > 1)}<div class="row bulk"><span>{picked.length} selected · add tag:</span>{#each app.tags as t (t.id)}<button class="chip" style={tint(t)} disabled={!picked.length} onclick={() => app.tag([...app.picked], { add: [t.id] })}>+ {t.name}</button>{/each}<button onclick={() => (app.picked = new Set(order))}>Select all</button>{#if picked.length}<AddTag onadd={(t) => app.tagNew([...app.picked], t)} placeholder="New tag + Enter" /><BulkField items={picked} /><BulkField items={picked} field="brand" /><DefaultButtons items={picked} />{/if}</div>{/if}

    {#if !items.length && !results.length}<div class="none"><p>{searching ? 'Searching inside PDFs…' : app.nav === 'warranty' && !app.q.trim() && !app.tagFilter.length ? 'No PDF has a warranty date yet. Choose a PDF, then fill in Warranty ends under Product info.' : filtering ? 'No PDFs found' : app.status?.busy && app.folders.some((f) => f.kind === 'folder') ? 'Looking for PDFs…' : 'There are no PDFs in your folders yet.'}</p><div class="row" style="justify-content:center">{#if !filtering && web}<button class="primary" onclick={() => app.chooseFolder()}>Choose folder…</button>{/if}{#if filtering}<button onclick={() => { app.q = ''; app.nav = 'all'; app.tagFilter = []; }}>Clear filters</button>{/if}{#if inDefault}<button onclick={() => app.set({ withDefault: true })}>Include {plural(inDefault, 'PDF')} from Default</button>{/if}</div></div>{/if}

    {#if app.nav === 'all' && !filtering && !app.multi && app.reading.length}<Continue {fold} {aside} oncontext={context} />{/if}
    {#if items.length && view.key === 'details'}
      <div style="overflow-x:auto;flex:none"><div class="table" role="table" aria-label="PDFs"><div class="tr muted" role="row" style="--in:8px">{#each ['Name', 'Folder', 'Pages', 'Tags'] as h (h)}<b role="columnheader">{h}</b>{/each}</div>{@render tree(groups, lines)}</div></div>
    {:else if items.length}<div class="cards">{@render tree(groups, cards)}</div>{/if}

    {#if marked.length}<section class="col"><h2>Saved pages and highlights</h2>
      {#each marked as s (s.key)}<button onauxclick={(e) => aside(e, s.m, s.page)} oncontextmenu={(e) => context(e, s.m, s.page)} data-spot="mark{s.key}" class={['hit big', { dim: s.m.state !== 'ok' }]} onclick={() => app.open(s.m, s.page)}><span class="row"><strong class="grow break">{#if s.color}<span class="dot {s.color}"></span>{/if}{s.title}</strong><span class="muted">{s.m.name} · Page {s.page}</span></span>{#if s.text}<span class="break" style="white-space:pre-wrap">{s.text}</span>{/if}</button>{/each}
    </section>{/if}

    {#if results.length}<section id="inside" class="col"><h2>Inside PDFs</h2>{#if cut}<p class="muted" style="margin:0">There are more. Type more to narrow it down.</p>{/if}
      {#each results as r (r.id + '-' + r.page)}<button onauxclick={(e) => aside(e, r.m, r.page, words())} oncontextmenu={(e) => context(e, r.m, r.page, words())} data-spot="hit{r.id}-{r.page}" class={['hit big', { dim: r.m.state !== 'ok' }]} onclick={() => { app.hint = words(); app.open(r.m, r.page); }}><span class="row"><strong class="grow break">{r.m.name}</strong><span class="muted">Page {r.page}{r.source === 'ocr' ? ' · scanned' : ''}</span></span><span class="break">{#each parts(r.snippet) as p, i}{#if i % 2}<mark>{p}</mark>{:else}{p}{/if}{/each}</span></button>{/each}
    </section>{/if}
  </main>
  {#if narrow.current && (left || right)}<button class="shade" aria-label="Close panel" onclick={() => (leftNarrow = rightNarrow = false)}></button>{/if}
  <div class={['side', { open: right }]} style="--w:290px">{#if viewing}<DetailsView {picked} />{:else}<Details {picked} {order} />{/if}</div>
</div>

{#if menu}
  <button class="backdrop" aria-label="Close menu" onclick={() => (menu = null)} oncontextmenu={(e) => { e.preventDefault(); menu = null; }}></button>
  <div role="menu" style="left:{menu.x}px;top:{menu.y}px">{#if menu.folder}
    <button role="menuitem" class="break" onclick={act((m) => app.revealFolder(m.folder.path))}>Show “{menu.folder.title}”{SHOW.endsWith('Explorer') ? ' in Explorer' : ''}</button>{:else}
    <button role="menuitem" onclick={act((m) => { if (m.hint) app.hint = m.hint; app.open(m.m, m.page); })}>Open</button>
    <button role="menuitem" disabled={menu.ids.length > 30} title={menu.ids.length > 30 ? 'Choose 30 or fewer' : undefined} onclick={act((m) => { tabs.aside(m.ids.map((id) => app.byId.get(id)).filter(Boolean), m.page, m.hint); if (app.multi) clear(); })}>{menu.ids.length > 1 ? `Open ${menu.ids.length} in new tabs` : 'Open in new tab'}</button>
    {#if !viewing && !menu.page}
    <button role="menuitem" onclick={act((m) => app.favourite(m.ids, !m.m.favourite))}>{menu.m.favourite ? 'Remove from favourites' : 'Favourite'}</button>
    <details><summary>Add tag</summary><div class="row">{#each app.tags as t (t.id)}<button class="chip mini" style={tint(t)} onclick={act((m) => app.tag(m.ids, { add: [t.id] }))}>{t.name}</button>{/each}<AddTag onadd={(t) => act((m) => app.tagNew(m.ids, t))()} placeholder="New tag + Enter" /></div></details>
    <details><summary>Set device</summary><div class="row"><BulkField items={menu.ids.map((id) => app.byId.get(id)).filter(Boolean)} ondone={() => (menu = null)} /></div></details>
    <details><summary>Set brand</summary><div class="row"><BulkField items={menu.ids.map((id) => app.byId.get(id)).filter(Boolean)} field="brand" ondone={() => (menu = null)} /></div></details>
    {#if menu.ids.length === 1}<button role="menuitem" onclick={act((m) => pastePicture(m.m.id))}>Paste image as thumbnail</button>{/if}
    {#if menu.ids.length === 1 && menu.m.lost}<button role="menuitem" onclick={act((m) => app.relocate(m.m))}>{web ? 'Choose the folder it’s in…' : menu.m.state === 'missing' ? 'Relocate…' : 'Relocate original…'}</button>{/if}
    {#if menu.m.state === 'offline'}{@const f = app.folders.find((x) => x.id === menu.m.folderId && x.kind === 'folder')}{#if f}<button role="menuitem" onclick={act(() => app.relocateFolder(f))}>Relocate folder…</button>{/if}{/if}
    {#if menu.ids.length === 1 && app.inDefault(menu.m)}<button role="menuitem" onclick={act((m) => app.copyLink(m.m))}>Copy link</button>{/if}
    <button role="menuitem" disabled={menu.m.state !== 'ok'} onclick={act((m) => app.reveal(m.m))}>{SHOW}</button>
    <DefaultButtons items={menu.ids.map((id) => app.byId.get(id)).filter(Boolean)} role="menuitem" onask={() => (menu = null)} />{/if}{/if}
  </div>
{/if}

<style>
  .app { position: relative; display: flex; height: 100%; overflow: hidden; }
  main { flex: 1; min-width: 0; overflow: auto; padding: 0 20px 24px; display: flex; flex-direction: column; gap: 14px; }
  .side { display: flex; flex: 0 0 0px; min-width: 0; overflow: hidden; visibility: hidden; transition: flex-basis .25s ease, visibility .25s; } .side.open { flex-basis: var(--w); visibility: visible; }
  .narrow .side { position: absolute; z-index: 15; top: 64px; bottom: 0; left: 0; width: 0; transition: none; } .narrow .side:last-child { left: auto; right: 0; } .narrow .side.open { width: var(--w); box-shadow: 0 0 40px rgba(0,0,0,.5); }
  .shade { position: absolute; inset: 64px 0 0; z-index: 14; min-height: 0; border: 0 !important; border-radius: 0; background: rgba(0,0,0,.45); cursor: default; } .phone main { padding: 0 12px 24px; } .phone .panel .row { gap: 12px 18px !important; }
  .phone .cards .fold { margin: 0 -12px; padding: 0 12px; }
  .top { display: flex; gap: 10px; align-items: center; position: sticky; top: 0; z-index: 5; padding: 14px 0 6px; background: var(--page); } .top .findbox { flex: 1; } .top input { min-height: 44px; }
  .toggle { position: relative; flex: none; width: 44px; height: 44px; padding: 0; }
  .bar { position: absolute; left: 12px; top: 20px; width: 18px; height: 2px; border-radius: 2px; background: currentColor; transition: transform .25s ease, opacity .25s ease; }
  .bulk { padding: 10px; background: var(--panel); border-radius: 8px; } .none { padding: 48px; text-align: center; }
  .group { font-size: 15px; } .group.sub { font-size: 14px; color: var(--muted); }
  .head { display: flex; gap: 10px; align-items: center; width: 100%; padding: 6px 10px; border: 0; background: none; color: inherit; text-align: left; transition: background-color .15s ease, box-shadow .15s ease; } .head:hover { background: var(--hover); box-shadow: inset 3px 0 0 var(--accent); }
  .head svg { flex: none; transition: transform .25s ease; } .head.shut svg { transform: rotate(-90deg); }
  .part { padding-bottom: 2px; background: linear-gradient(currentColor, currentColor) 0 100% / 0 2px no-repeat; transition: background-size .25s ease; } .part:hover, .head:is(:hover, :focus-visible) .part:only-child { background-size: 100% 2px; }
  .fold { display: grid; grid-template: 1fr / minmax(0, 1fr); } .in { min-height: 0; display: flex; flex-direction: column; } .in > :global(*) { flex: none; }
  .cards { display: flex; flex-direction: column; gap: 14px; } .cards .in { gap: 14px; } .cards .group + .fold > .in > :global(:first-child) { margin-top: 14px; }
  .cards .fold { margin: 0 -20px; padding: 0 20px; } /* Room for the shadows while it folds. */
  .goto { min-height: 32px; padding: 0 12px; font-size: 13px; text-align: left; }
  .grid { display: grid; gap: 18px; align-items: start; } .grid.rows { gap: 10px; }
  .card { position: relative; display: flex; flex-direction: column; align-items: center; gap: 8px; min-width: 0; overflow: hidden; content-visibility: auto; contain-intrinsic-size: auto 300px; }
  .card.sel { background: var(--sel); border-color: var(--accent); } .dim { opacity: .55; }
  .body { display: flex; flex-direction: column; align-items: center; gap: 8px; width: 100%; min-width: 0; padding: 0 0 10px; border: 0; border-radius: 0 !important; background: none; user-select: none; touch-action: manipulation; }
  .text { min-width: 0; padding: 0 10px; } .text small { display: block; } .cut { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .more { min-height: 28px; padding: 0 6px; border: 0; background: none; font-size: 12px; color: var(--muted); }
  .read { position: absolute; inset: auto 0 0; height: 4px; background: rgba(0,0,0,.35); } .read i { display: block; height: 100%; background: var(--accent); }
  .thumb { position: relative; flex: none; display: flex; align-items: center; justify-content: center; overflow: hidden; background: var(--thumb); }
  .chips { display: flex; flex-wrap: wrap; justify-content: center; gap: 2px; padding: 0 10px 12px; margin-top: -4px; }
  .rows .card { flex-direction: row; padding: 10px 44px 10px 12px; contain-intrinsic-size: auto 50px; } .rows .body { flex: 1; width: auto; flex-direction: row; padding: 0; text-align: left; } .rows .thumb { border-radius: 4px; } .rows .chips { padding: 0; margin: 0; max-width: 50%; justify-content: flex-end; }
  /* Tiles and Small: every card the same height, with the picture filling its left side. */
  :is(.tiles, .small) .card { height: var(--h); padding: 0; contain-intrinsic-size: auto var(--h); } .tiles { --h: 118px; } .small { --h: 62px; }
  :is(.tiles, .small) .body { height: 100%; gap: 0; } :is(.tiles, .small) .thumb { align-self: stretch; height: auto !important; border-radius: 0; border-right: 1px solid var(--line); }
  :is(.tiles, .small) .text { flex: 1; padding: 0 12px; } :is(.tiles, .small) .name { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; overflow: hidden; line-height: 1.3; } :is(.tiles, .small) small { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .tiles .name { font-weight: 600; } .tiles .text small { margin-top: 3px; } .tiles .tagged .text { align-self: flex-start; padding-top: 10px; }
  .tiles .chips { position: absolute; left: 100px; right: 10px; bottom: 9px; max-width: none; flex-wrap: nowrap; justify-content: flex-start; gap: 4px; } .tiles .chip { min-width: 0; } .tiles .chip :global(:is(svg, img)), .more { flex: none; }
  .small .name { font-size: 13px; } .small .card:has(.warn) .name { -webkit-line-clamp: 1; line-clamp: 1; }
  :is(.tiles, .small) .card:has(:global(.corner.on)) .text { padding-right: 42px; } @media (hover: none) { :is(.tiles, .small) .text { padding-right: 42px; } }
  .table { min-width: 620px; } .tr { display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 2fr) 70px minmax(0, 4fr); align-items: center; border-bottom: 1px solid var(--line); } .tr > * { min-width: 0; padding: 8px; overflow-wrap: anywhere; } .tr > :first-child { padding-left: var(--in); } .tr.sel { background: var(--sel); } .tr .name { min-width: 0; text-align: left; user-select: none; }
  .table .group, .table .link { padding: 4px 0; border-bottom: 1px solid var(--line); }
  .keep { color: var(--link); } .dot { display: inline-block; width: 12px; height: 12px; margin-right: 7px; border-radius: 3px; }
  .hit { display: flex; flex-direction: column; gap: 6px; padding: 12px 14px; text-align: left; background: var(--card); border-color: var(--line); } #inside { scroll-margin-top: 70px; margin-top: 8px; }
  [role=menu] { position: fixed; z-index: 21; width: 230px; max-height: 430px; overflow: auto; display: flex; flex-direction: column; padding: 6px; background: var(--ctl); border: 1px solid var(--ctlline); border-radius: 8px; box-shadow: 0 10px 30px rgba(0,0,0,.6); }
  [role=menuitem] { text-align: left; border: 0; background: none; } [role=menuitem]:hover:not(:disabled) { background: var(--active); } details { padding: 0 12px; } details .row { padding-bottom: 8px; }
</style>
