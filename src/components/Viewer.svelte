<script>
  import { onMount, tick, untrack } from 'svelte';
  import { api, app, go, plural, RESTART, viewing, web } from '../lib/state.svelte.js';
  import { contents, openPdf, pdfjs } from '../lib/pdf.js';
  import { angleOf, rotated } from '../../shared/turn.js';
  import { asQuery, exact, look, pattern } from '../../shared/find.js';
  import { careful } from '../lib/careful.js';
  import FindOptions from './FindOptions.svelte';
  import { beside, inOrder } from '../lib/listing.js';
  import { COLORS, picked } from '../lib/marks.js';
  import { beyond, calm, chapterAt, spread } from '../lib/page.js';
  import { INFO } from '../lib/filter.js';
  import { narrow, small } from '../lib/screen.js';
  import Facts from './Facts.svelte';
  import NotesOut from './NotesOut.svelte';
  import FactsView from './FactsView.svelte';
  import TabsButton from './TabsButton.svelte';
  import { tabs } from '../lib/tabs.svelte.js';
  import PageNote from './PageNote.svelte';
  import PdfPage from './PdfPage.svelte';
  import PdfScroll from './PdfScroll.svelte';
  let { id, at } = $props();
  const m = $derived(app.byId.get(id));
  // How this PDF was left, if its tab was open before.
  const { tab, was, v } = untrack(() => { const v = app.byId.get(id)?.thumb.v; return { v, tab: { ...tabs.of(id) }, was: tabs.take(id, v) }; }), again = !!was.pdf;
  let pdf = $state.raw(was.pdf ?? null), total = $state(was.pdf?.numPages ?? 0), page = $state(untrack(() => (was.pdf && Math.min(at ?? tab.page ?? 1, was.pdf.numPages)) || 1)), zoom = $state(tab.zoom ?? (small.current ? 'fit' : 'height')), scale = $state(1), edge = $state.raw({ top: true, end: true }), outline = $state.raw(was.outline ?? []), problem = $state(''), sheet = $state(), box, side = $state(!small.current && (tab.side ?? window.innerWidth > 1000)), finding = $state(false);
  const tight = $derived(narrow.current || small.current); // Then the details lie over the page, behind a button of their own.
  let info = $state(!small.current && !!tab.info);
  const hint = app.hint ?? tabs.hints.get(id) ?? null; app.hint = null; tabs.hints.delete(id); // The words that led here from a search inside PDFs.
  const sought = hint ? null : was.find;
  let q = $state(sought?.q ?? ''), found = $state.raw(sought?.found ?? null), looking = $state(false);
  let how = $state.raw(hint?.how ?? sought?.how ?? app.findHow), options = $state(); // Match case, whole word and regular expression.
  function setHow(h) { how = app.findHow = h; if (q.trim()) search(); }
  app.trip.push(id);
  let first = $state(untrack(() => (again ? tab.page ?? 1 : null))); // The page it opened at.
  let spot = was.spot ?? null; // Where on the page it is scrolled to: { page, mode, to }
  $effect(() => { const now = { zoom, ...(total && { page }), ...(!small.current && { side, info }) }; untrack(() => tabs.note(id, now)); });
  // The PDFs before and after this one in the library list, as it was when this one was opened.
  let had = false; $effect(() => { if (m) had = true; else if (had) go('#/'); }); // Its last copy was removed from Default.
  const list = app.list.includes(id) ? app.list : inOrder(app), usable = (i) => app.byId.get(i)?.state === 'ok';
  const before = $derived(beside(list, id, -1, usable)), after = $derived(beside(list, id, 1, usable));
  function hop(to) {
    if (!to) return;
    app.sel = app.anchor = app.strayed = to; app.picked = new Set([to]);
    tabs.swap(id, to);
  }
  let unlock = $state.raw(null), password = $state('');

  onMount(() => {
    let task = was.task;
    const leave = () => { clearTimeout(saver); if (!pdf) return void task.destroy(); keep(); tabs.park(id, { v, task, pdf, outline, spot, find: found?.mark || found?.hits?.length === 0 ? { q, how, found } : null }); };
    if (again) return leave;
    task = openPdf(id);
    task.onPassword = (answer, why) => { unlock = { answer, wrong: why === pdfjs.PasswordResponses.INCORRECT_PASSWORD }; };
    task.promise.then(async (p) => {
      total = p.numPages; page = first = clamp(at ?? tab.page ?? m?.lastPage ?? 1); pdf = p;
      if (!viewing) app.update(id, { opened: true, lastPage: page });
      outline = await contents(p).catch(() => []);
    }).catch((e) => { if (e.name !== 'AbortException' && !/destroyed/i.test(e.message)) problem = web && m?.folder === app.folders.find((f) => f.id === app.defaultId)?.name && m.folderIds.includes(app.defaultId) ? 'This PDF comes from the website and couldn’t be fetched. It needs an internet connection.' : web ? 'This PDF can’t be opened. Its folder may need to be connected again, or the file may have moved or be damaged.' : 'This PDF can’t be opened. If it is on another drive, plug the drive in. The file may also be damaged.'; });
    return leave;
  });
  /** From the list of contents, which covers the page on a phone. */
  function visit(n) { turn(n); if (small.current) side = false; }
  function unfind() { q = ''; found = null; run++; looking = false; }
  const clamp = (n) => Math.min(Math.max(1, Math.trunc(n) || 1), total || 1);
  $effect(() => { const n = at; untrack(() => { if (n && total && n !== page) turn(n); }); });

  let saver;
  const keep = () => { if (!viewing && m && m.lastPage !== page) api('PATCH', '/manuals/' + id, { lastPage: page }).then((r) => app.patch(r), () => {}); };
  function turn(n, where = 'top') {
    n = clamp(n);
    if (n === page) return;
    page = n; noting = lit = picking = null; sheet?.scrollTo(where, n);
    later();
  }
  const later = () => { clearTimeout(saver); saver = setTimeout(keep, 800); }; // Reopens here next time.
  /** Another page came into view by scrolling, or was clicked on. */
  function saw(n) { if (n !== page) { page = n; later(); } }

  // How pages are shown. A phone is too narrow for two beside each other.
  const mode = $derived(app.settings.pages === 'scroll' ? 'scroll' : app.settings.pages === 'two' && !small.current ? 'two' : 'one'), two = $derived(mode === 'two');
  const now = $derived(two && total ? spread(page, total) : [page]), dark = $derived(!!app.settings.darkPages);
  async function show(change) { if (await app.set(change) && !(Object.keys(change)[0] in app.settings)) app.say(RESTART); }
  const step1 = (d) => turn(beyond(two, page, total, d));
  const zoomBy = (f) => { zoom = Math.min(5, Math.max(0.25, Math.round(scale * f * 20) / 20)); };
  // Turning pages the right way up. The PDF itself stays as it is. Another PC can turn them too, but only for itself.
  let menu = $state.raw(null), mine = $state.raw(null), turner = $state();
  const turned = $derived(mine ?? m?.turned ?? {});
  function openMenu(e) { const r = e.currentTarget.getBoundingClientRect(); noting = lit = null; menu = menu ? null : { x: Math.max(8, Math.min(r.left, window.innerWidth - 328)), y: r.bottom + 6 }; }
  const rotate = (change) => (viewing ? void (mine = rotated(turned, change)) : app.try(async () => {
    const got = await api('PATCH', '/manuals/' + id, { rotate: change });
    if (!got.turned) throw new Error(RESTART); // A helper from before this existed.
    app.patch(got);
  }));
  const savedHere = $derived(m?.saved.find((s) => s.page === page));
  let contentsBox = $state(), chosen = $state(-1);
  const chapter = $derived(chapterAt(outline, page, chosen)), heading = $derived(outline[chapter.at]?.title);
  $effect(() => { // Keeps the current chapter in sight, without moving the list while it already is.
    const el = contentsBox?.querySelector('[aria-current]'), at = chapter.at;
    if (!el || at < 0) return;
    const a = el.getBoundingClientRect(), b = contentsBox.getBoundingClientRect(), room = Math.min(60, b.height / 4);
    const by = a.top < b.top + room ? a.top - b.top - room : a.bottom > b.bottom - room ? a.bottom - b.bottom + room : 0;
    if (by) contentsBox.scrollBy({ top: by, behavior: calm() });
  });

  // Saving a page takes one press. Its name and a note can then be typed, and save themselves.
  let noting = $state.raw(null), marker = $state(); // noting: { page, x, y } while that is open.
  const noted = $derived(noting && m?.saved.find((s) => s.page === noting.page));
  let writing = Promise.resolve(); // What was typed last goes out before the page is removed, so that Undo brings it back.
  const put = (change) => (writing = send(change));
  const send = async (change) => { const got = await api('POST', `/manuals/${id}/saved`, change); if ('note' in change && got.saved.find((s) => s.page === change.page)?.note === undefined) throw new Error('Page notes need a restart first: Settings → Performance and backup → Restart the helper.'); app.patch(got); return got; }; // A helper from before notes existed.
  async function mark() {
    if (viewing || !pdf) return;
    if (noting) { noting = null; return; }
    const at = page, r = marker.getBoundingClientRect();
    menu = lit = null;
    if (!m.saved.some((s) => s.page === at) && !(await app.try(() => put({ page: at, label: heading ?? 'Page ' + at })))) return;
    if (at !== page) return;
    noting = { page: at, x: Math.max(8, Math.min(r.left, window.innerWidth - 328)), y: r.bottom + 6 };
  }
  function edit(s) { visit(s.page); noting = null; mark(); }
  const shut = () => { noting = null; marker?.focus(); };
  async function unsave(was) { await tick(); await writing.catch(() => {}); const s = m?.saved.find((x) => x.id === was.id) ?? was; await app.try(async () => { app.patch(await api('DELETE', `/manuals/${id}/saved/${s.id}`)); app.say(`Removed “${s.label}”`, () => app.try(async () => app.patch(await api('POST', `/manuals/${id}/saved`, { page: s.page, label: s.label, note: s.note })))); }); }

  // Highlights: select text, choose a colour. Clicking one changes its colour, adds a note or removes it.
  let picking = $state.raw(null), lit = $state.raw(null), aim = $state(null), pressing = false, looker; // picking: { parts, x, y } while a choice of colours is up. lit: { id, x, y }.
  const lights = $derived(m?.highlights ?? []), lighted = $derived(lit && lights.find((h) => h.id === lit.id));
  const float = (x, y, w, h) => ({ x: Math.max(8, Math.min(x, innerWidth - w - 8)), y: Math.max(8, Math.min(y, innerHeight - h - 8)) });
  function offer() {
    const got = !viewing && !pressing ? picked() : null;
    if (!got) { picking = null; return; }
    const text = got.parts.length === 1 ? got.parts[0].text.replace(/^[\s:;,]+|[\s:;,.]+$/g, '') : '', uses = text && text.length <= 80 ? INFO.filter(([k]) => !m?.given?.[k]) : []; // A longer text is no name or number.
    const w = uses.length ? 318 : 190, h = uses.length ? 92 : 46;
    picking = { parts: got.parts, text, uses, ...(got.box.bottom + h + 14 > innerHeight ? float(got.box.left, got.box.top - h - 10, w, h) : float((got.box.left + got.box.right) / 2 - w / 2, got.box.bottom + 10, w, h)) };
  }
  /** Fills in the brand, model number or device with the selected text. */
  async function fill(k, label) {
    const was = m[k], text = picking.text, like = k === 'model' ? null : app.manuals.find((x) => x[k].toLowerCase() === text.toLowerCase()), to = like?.[k] ?? text; // “EPSON” joins the PDFs under “Epson”.
    picking = null; getSelection().removeAllRanges();
    await app.try(async () => { app.patch(await api('PATCH', '/manuals/' + id, { [k]: to })); app.say(`${label} set to “${to}”`, () => app.update(id, { [k]: was })); });
  }
  const watch = () => { clearTimeout(looker); looker = setTimeout(offer, pressing ? 0 : 200); };
  const light = (method, more = '', body) => api(method, `/manuals/${id}/highlights${more}`, body).catch((e) => { throw e.status === 404 && !m?.highlights ? new Error(RESTART) : e; });
  async function paint(color) {
    const { parts } = picking;
    picking = null; getSelection().removeAllRanges();
    try { localStorage.setItem('ml-highlight', color); } catch {}
    await app.try(async () => { for (const p of parts) app.patch(await light('POST', '', { ...p, color })); });
  }
  const last = () => { try { const c = localStorage.getItem('ml-highlight'); return COLORS.includes(c) ? c : COLORS[0]; } catch { return COLORS[0]; } };
  function edited(h, x, y) { if (!viewing) { menu = noting = null; lit = { id: h.id, ...float(x - 160, y + 14, 320, 340) }; } }
  function toLight(h) { visit(h.page); lit = null; aim = h.id; }
  const relight = (which, change) => app.try(() => (writing = light('PATCH', '/' + which, change).then((got) => app.patch(got))));
  async function unlight(h) {
    await tick(); await writing.catch(() => {});
    const { id: _, ...was } = lights.find((x) => x.id === h.id) ?? h;
    await app.try(async () => { app.patch(await light('DELETE', '/' + h.id)); app.say('Highlight removed', () => app.try(async () => app.patch(await light('POST', '', was)))); });
  }

  const words = $derived(found?.mark ?? ((page === (at ?? first) || mode === 'scroll') && !found ? hint : null)); // What is marked on the pages.
  const fixed = { angle: (n) => angleOf(turned, n), marks: (n) => lights.filter((h) => h.page === n),
    onpage: turn, onsee: saw, onzoom: (z) => { zoom = z; }, onscale: (s) => { scale = s; }, onedges: (e) => { edge = e; }, onmark: edited, onaimed: () => { aim = null; }, onwhere: (to) => { spot = { page, mode, to }; } };
  const start = untrack(() => (spot && spot.page === (at ?? tab.page) && spot.mode === mode ? spot.to : null));
  let started = false; $effect(() => { if (sheet) started = true; }); // Another way of showing the pages starts at the top.
  let run = 0;
  async function search() {
    const mine = ++run, needle = how.regex ? q : q.trim(), key = asQuery(needle, how), own = exact(how);
    if (!needle.trim()) { found = null; looking = false; return; }
    let hits = [], re;
    try { re = pattern(needle, how); } catch (e) { found = { key, hits, wrong: e.message }; looking = false; return; }
    looking = true;
    const wrong = (e) => { if (mine === run) { found = { key, hits: [], wrong: e.message }; looking = false; } };
    const r = await api('GET', `/manuals/${id}/find?${key}`).catch((e) => ({ ready: false, wrong: e.status === 400 && e }));
    if (mine !== run) return;
    if (r.wrong) return wrong(r.wrong);
    if (r.ready && (!own || r.exact)) hits = r.pages; // A helper from before the options existed leaves them out.
    else { // Not indexed yet, so read the pages here.
      for (let n = 1; n <= total && mine === run; n++) { const c = await (await pdf.getPage(n)).getTextContent(), text = c.items.map((i) => (i.str ?? '') + (i.hasEOL ? '\n' : '')).join('');
        try { const [got] = how.regex ? await careful(re, [text]) : look(re, [text]); if (got) hits.push({ page: n, hits: got.n }); } catch (e) { return wrong(e); } }
    }
    if (mine !== run) return;
    found = { key, hits, mark: { q: needle, how } }; looking = false;
    if (hits.length) turn((hits.find((h) => h.page >= page) ?? hits[0]).page);
  }
  function step(d) {
    if (!found?.hits.length) return;
    const h = found.hits;
    turn((d > 0 ? h.find((x) => x.page > page) ?? h[0] : h.findLast((x) => x.page < page) ?? h.at(-1)).page);
  }
  function findKey(e) { if (options.key(e)) return; if (e.key === 'Enter') { if (found?.key === asQuery(how.regex ? q : q.trim(), how)) step(e.shiftKey ? -1 : 1); else search(); } else if (e.key === 'Escape') { unfind(); box.blur(); } }
  function find() { finding = true; tick().then(() => { box.focus(); box.select(); }); }
  function keys(e) {
    if (app.asking || app.guide) return; // The question about Default, or the guide, has the keyboard.
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') { e.preventDefault(); find(); return; }
    if (e.target.closest?.('input, textarea, select') || e.altKey) return;
    if (e.ctrlKey || e.metaKey) return; // Ctrl with +, - and 0 stay the browser's own zoom.
    const across = { ArrowRight: 1, ArrowLeft: -1 }[e.key], along = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (across) { e.preventDefault(); if (!sheet?.pan(across) && !e.repeat) hop(across > 0 ? after : before); return; }
    if (along) { e.preventDefault(); sheet?.line(along, e.repeat); return; }
    const to = { PageDown: beyond(two, page, total, 1), PageUp: beyond(two, page, total, -1), Home: 1, End: total }[e.key];
    if (to !== undefined) { e.preventDefault(); turn(to); } else if (e.key === '/') { e.preventDefault(); find(); } else if (e.key === 'Escape') { if (picking) { picking = null; getSelection().removeAllRanges(); } else if (lit) lit = null; else if (noting) shut(); else if (menu) { menu = null; turner.focus(); } else if (tight && info) info = false; else go('#/'); }
    else if (e.key.toLowerCase() === 'b' && !e.repeat) { e.preventDefault(); mark(); }
    else if (e.key.toLowerCase() === 'h' && !e.repeat && picking) { e.preventDefault(); paint(last()); }
  }
</script>
<svelte:document onselectionchange={watch} />
<svelte:window onkeydown={keys} onclick={(e) => { if (e.detail && document.activeElement?.type === 'radio') document.activeElement.blur(); }} onresize={() => { menu = picking = null; if (!small.current) noting = lit = null; }} onpointerup={() => { pressing = false; watch(); }} onpointercancel={() => { pressing = false; watch(); }} onpointerdown={(e) => { if (!e.target.closest('.pick')) { pressing = true; picking = null; } if (lit && !e.target.closest('.noting')) lit = null; if (noting && !e.target.closest('.noting, .marker')) noting = null; if (menu && !e.target.closest('.viewer > header')) menu = null; }} />
{#snippet pager()}<button onclick={() => step1(-1)} disabled={now[0] <= 1} aria-label="Previous page">‹</button>
    <label>Page <input type="number" min="1" max={total} value={page} onchange={(e) => { turn(Number(e.target.value)); e.target.value = page; }} style="width:{small.current ? 62 : 76}px"> / {total}</label>
    <button onclick={() => step1(1)} disabled={now.at(-1) >= total} aria-label="Next page">›</button>{/snippet}
{#snippet zoomer()}<button onclick={() => zoomBy(1 / 1.2)} aria-label="Zoom out">−</button><span class="muted size" title="Zoom">{Math.round(scale * 100)}%</span><button onclick={() => zoomBy(1.2)} aria-label="Zoom in">+</button>{/snippet}
{#snippet fits()}<button class="fit" onclick={() => (zoom = 'fit')} aria-pressed={zoom === 'fit'}>Fit width</button><button class="fit" onclick={() => (zoom = 'height')} aria-pressed={zoom === 'height'}>Fit height</button>{/snippet}
{#snippet layout()}<div class="modes" role="group" aria-label="Pages">{#each [['one', 'One page'], ['scroll', 'Scroll'], ...(small.current ? [] : [['two', 'Two pages']])] as [k, label] (k)}<button class="fit" aria-pressed={mode === k} onclick={() => show({ pages: k })}>{label}</button>{/each}</div>
      <label class="all"><input type="checkbox" checked={dark} onchange={(e) => show({ darkPages: e.currentTarget.checked })}> Dark pages <span class="muted">(pictures change too)</span></label>{/snippet}
{#snippet turning()}{#each [[mode === 'one' ? 'This page' : 'Page ' + page, page], ['Whole PDF', 0]] as [what, n] (what)}<span>{small.current ? 'Rotate ' + (n ? (mode === 'one' ? 'this page' : 'page ' + n) : 'whole PDF') : what}</span>{#each [['left', -90], ['right', 90]] as [way, by] (way)}<button onclick={() => rotate({ page: n, by })} aria-label="{what}: 90° {way}" title="90° {way}"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style={by < 0 ? 'transform:scaleX(-1)' : ''}><path d="M20 4v6h-6M19.5 10A8 8 0 1 0 20 14" /></svg>90°</button>{/each}<button onclick={() => rotate({ page: n, by: 180 })} aria-label="{what}: 180°">180°</button>{/each}
      <button class="all" disabled={!Object.keys(turned).length} onclick={() => rotate({ reset: true })}>Undo all rotation</button>
      <span class="all muted">{viewing ? 'Lasts until you close this PDF.' : 'Remembered for next time. The PDF file isn’t changed.'}</span>{/snippet}
{#snippet markBtn()}{#if !viewing}<button class={['marker', { tool: small.current, on: savedHere }]} bind:this={marker} onclick={mark} disabled={!pdf} aria-label={savedHere ? 'Name and note of this saved page' : 'Save this page'} title="{savedHere ? 'Name and note of this page' : 'Save this page'} (B)" aria-expanded={!!noting}><svg width="20" height="20" viewBox="0 0 24 24" fill={savedHere ? 'currentColor' : 'none'} stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M6 4h12v16l-6-4.5L6 20z" /></svg></button>{/if}{/snippet}
{#snippet finder()}<div class="findbox"><input type="search" bind:this={box} bind:value={q} oninput={() => { if (!q) { found = null; run++; } }} onkeydown={findKey} aria-label="Find in document" aria-invalid={!!found?.wrong} placeholder="Find + Enter" style="width:{small.current ? '100%' : '220px'}"><FindOptions bind:this={options} {how} onchange={setHow} />{#if !small.current || found?.wrong}{@render outcome()}{/if}</div>{#if small.current && !found?.wrong}{@render outcome()}{/if}{/snippet}
{#snippet outcome()}{#if looking || found}<div class={['outcome', { over: !small.current || found?.wrong }]}><span class={found?.wrong && !looking ? 'warn' : 'muted'} role="status">{looking ? 'Looking…' : found.wrong ?? (found.hits.length ? plural(found.hits.length, 'page') : 'No results')}</span>
    {#if !found?.wrong}<button onclick={() => step(-1)} disabled={!found?.hits.length} aria-label="Previous match" title="Previous match (Shift+Enter)">↑</button><button onclick={() => step(1)} disabled={!found?.hits.length} aria-label="Next match" title="Next match (Enter)">↓</button>{/if}
    {#if !small.current}<button onclick={unfind} aria-label="Close find" title="Close (Esc)">×</button>{/if}</div>{/if}{/snippet}
<div class={["viewer", { phone: small.current }]}>
  <header>
    {#if small.current}
      <a class="back" href="#/" aria-label="Back to the library">←</a><strong class="grow name">{m?.name ?? ''}</strong>
      <button class="tool" onclick={() => { finding = !finding; if (finding) tick().then(() => box.focus()); else unfind(); }} aria-label="Find in document" aria-expanded={finding}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M10.5 4a6.5 6.5 0 100 13 6.5 6.5 0 000-13M15.5 15.5L20 20" /></svg></button>
      <TabsButton />
      <button class="tool" bind:this={turner} onclick={() => (menu = menu ? null : {})} disabled={!pdf} aria-label="More" aria-expanded={!!menu}><svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="5" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="12" cy="19" r="2" /></svg></button>
      {#if finding}<div class="row find">{@render finder()}</div>{/if}
      {#if menu}<div class="sheet rise" role="group" aria-label="More">
        <div class="row">{@render fits()}<span class="grow"></span>{@render zoomer()}</div>
        <div class="turn">{@render layout()}{@render turning()}</div>
        <button onclick={() => { menu = null; side = false; info = true; }}>Details of this PDF</button>
      </div>{/if}
    {:else}
      <button onclick={() => (side = !side)} aria-expanded={side}>Contents</button>{#if tight}<button onclick={() => (info = !info)} aria-expanded={info}>Details</button>{/if}
      <strong class="grow name">{m?.name ?? ''}</strong>
      {@render pager()}{@render markBtn()}{@render zoomer()}{@render fits()}
      <button bind:this={turner} onclick={openMenu} disabled={!pdf} aria-expanded={!!menu} title="One page, scrolling or two pages, dark pages, and rotating">View</button>
      {#if menu}<div class="turn float" role="group" aria-label="View" style="left:{menu.x}px;top:{menu.y}px">{@render layout()}<span class="cap all">Rotate</span>{@render turning()}</div>{/if}
      {@render finder()}
    {/if}
    {#if noted}{#key noted.id}<PageNote saved={noted} sheet={small.current} style={small.current ? '' : `left:${noting.x}px;top:${noting.y}px`} onsave={(change) => app.try(() => put(change))} onremove={() => { const s = noted; noting = null; unsave(s); }} onclose={shut} />{/key}{/if}
    {#if lighted}{#key lighted.id}<PageNote saved={lighted} sheet={small.current} style={small.current ? '' : `left:${lit.x}px;top:${lit.y}px`} onsave={({ id, ...change }) => relight(id, change)} onremove={() => { const h = lighted; lit = null; unlight(h); }} onclose={() => (lit = null)} />{/key}{/if}
    {#if picking}<div class="pick" role="group" aria-label="Selected text" style="left:{picking.x}px;top:{picking.y}px"><div class="row" title="Highlight (H)">{#each COLORS as c (c)}<button class={c} aria-label="Highlight in {c}" onpointerdown={(e) => e.preventDefault()} onclick={() => paint(c)}></button>{/each}</div>
      {#if picking.uses.length}<div class="uses"><span class="muted">Use as</span>{#each picking.uses as [k, label] (k)}<button aria-label="Use as {label.toLowerCase()}" onpointerdown={(e) => e.preventDefault()} onclick={() => fill(k, label)}>{label}</button>{/each}</div>{/if}</div>{/if}
  </header>
  <div class="body">
    {#if side}<nav bind:this={contentsBox}>
      <span class="cap">Saved pages</span>
      {#each m?.saved ?? [] as s (s.id)}<div class="row" style="flex-wrap:nowrap;gap:2px"><button class="nav grow saved" aria-pressed={s.page === page} onclick={() => visit(s.page)}><span class="grow break">{s.label}{#if s.note}<br><small class="muted note-text">{s.note}</small>{/if}</span><span class="muted">p. {s.page}</span></button>{#if !viewing}<button class="plain small" aria-label="Edit {s.label}" title="Name and note" onclick={() => edit(s)}>✎</button><button class="plain small" aria-label="Remove {s.label}" title="Remove" onclick={() => unsave(s)}>×</button>{/if}</div>{/each}
      {#if pdf && !savedHere && !viewing}<button onclick={() => { if (small.current) side = false; mark(); }}>+ Save this page</button>{/if}
      {#if lights.length}<hr class="gap"><span class="cap">Highlights</span>{#each lights as h (h.id)}<div class="row" style="flex-wrap:nowrap;gap:2px"><button class="nav grow saved" onclick={() => toLight(h)}><span class="dot {h.color}"></span><span class="grow break"><span class="note-text two">{h.text}</span>{#if h.note}<small class="muted note-text">{h.note}</small>{/if}</span><span class="muted">p. {h.page}</span></button>{#if !viewing}<button class="plain small" aria-label="Edit the highlight “{h.text.slice(0, 60)}”" title="Colour and note" onclick={(e) => { const r = e.currentTarget.getBoundingClientRect(); toLight(h); edited(h, r.right + 170, r.top - 14); }}>✎</button><button class="plain small" aria-label="Remove the highlight “{h.text.slice(0, 60)}”" title="Remove" onclick={() => unlight(h)}>×</button>{/if}</div>{/each}{/if}
      {#if m && (m.saved.length || lights.length)}<NotesOut manual={m} />{/if}
      {#if outline.length}<hr class="gap"><span class="cap">Contents</span>{#each outline as o, i (i)}<button class={['nav item', { above: chapter.above.has(i) }]} aria-current={i === chapter.at ? 'location' : undefined} style="padding-left:{12 + o.depth * 14}px" onclick={() => { chosen = i; visit(o.page); }}><span class="grow break">{o.title}</span><span class="muted">{o.page}</span></button>{/each}{/if}
    </nav>{/if}
    <div class="stage" onwheel={(e) => { if (e.ctrlKey && sheet) { e.preventDefault(); sheet.grow(e); } }} onscrollcapture={() => { if (picking) offer(); }}>
    {#if pdf}<div class="paper">{#if mode === 'scroll'}<PdfScroll bind:this={sheet} {...fixed} {pdf} {page} {zoom} {dark} {aim} start={started ? null : start} find={words} />{:else}<PdfPage bind:this={sheet} {...fixed} {two} {pdf} {page} {zoom} {dark} {aim} start={started ? null : start} find={words} />{/if}
      {#if !small.current}<div class="arrows" onwheel={(e) => sheet.roll(e)}><button onclick={() => sheet.nudge(-1)} disabled={now[0] <= 1 && edge.top} aria-label="Scroll up" title="Scroll up, then to the previous page"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 15l7-7 7 7" /></svg></button><button onclick={() => sheet.nudge(1)} disabled={now.at(-1) >= total && edge.end} aria-label="Scroll down" title="Scroll down, then to the next page"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 9l7 7 7-7" /></svg></button></div>{/if}</div>
    {:else if unlock}<form class="note" onsubmit={(e) => { e.preventDefault(); const u = unlock; unlock = null; u.answer(password); password = ''; }}><strong>This PDF has a password</strong>{#if unlock.wrong}<span class="warn">That password didn’t work.</span>{/if}<input type="password" aria-label="Password" autocomplete="off" bind:value={password}><button class="primary">Open</button></form>
    {:else}<div class="note">{#if problem}<p>{problem}</p><a href="#/">Back to the library</a>{:else}<p class="muted">Opening…</p>{/if}</div>{/if}
    {#if before || after}{#each [[before, 'Previous', 'M15 5l-7 7 7 7'], [after, 'Next', 'M9 5l7 7-7 7']] as [to, what, d] (what)}<button class="hop {what}" onclick={() => hop(to)} onwheel={(e) => sheet?.roll(e)} disabled={!to} aria-label="{what} PDF" title={to ? `${what}: ${app.byId.get(to)?.name}` : undefined}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path {d} /></svg></button>{/each}{/if}
    </div>
    {#if m && (tight ? info : side)}<aside class={{ slide: tight }} aria-label="Details">
      {#if tight}<div class="row"><strong class="grow">Details</strong><button class="tool" onclick={() => (info = false)} aria-label="Close details">×</button></div>{/if}
      {#if viewing}<FactsView one={m} />{:else}<Facts one={m} {page} ready={!!pdf} />
      <span class="muted">Reopens at your last page.</span>{/if}
    </aside>{/if}
  </div>
  {#if small.current}<footer><button onclick={() => { info = false; side = !side; }} aria-expanded={side}>Contents</button>{@render markBtn()}<span class="grow"></span>{@render pager()}</footer>{/if}
</div>
<style>
  .viewer { height: 100%; display: flex; flex-direction: column; }
  header { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; padding: 10px 16px; background: var(--panel); border-bottom: 1px solid var(--line); } header .name { min-width: 120px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .body { flex: 1; min-height: 0; display: flex; }
  aside { border-left: 1px solid var(--line); background: var(--page); } aside.slide { position: absolute; inset: 0 0 0 auto; z-index: 4; width: min(290px, 100%); box-shadow: -10px 0 30px rgba(0,0,0,.4); }
  .gap { margin-block: 14px; }
  nav, aside { flex: 0 0 230px; overflow: hidden auto; padding: 16px; display: flex; flex-direction: column; gap: 6px; } aside { flex-basis: 290px; gap: 12px; } :is(nav, aside) > :global(*) { flex-shrink: 0; } .above { color: var(--link); } .item { min-height: 30px; padding-block: 5px; line-height: 1.3; } /* Long lists scroll instead of squeezing their lines together. */
  .saved { padding-block: 6px; } .note-text { white-space: pre-wrap; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 4; line-clamp: 4; overflow: hidden; } .small { padding: 0 7px; }
  .two { -webkit-line-clamp: 2; line-clamp: 2; }
  .marker { display: grid; place-items: center; width: 36px; padding: 0; } header label, footer label { white-space: nowrap; } .marker.on { color: var(--star); }
  .size { min-width: 40px; text-align: center; } .fit[aria-pressed=true] { background: var(--active); border-color: var(--accent); }
  .turn.float { position: fixed; z-index: 21; width: 320px; padding: 12px; background: var(--ctl); border: 1px solid var(--ctlline); border-radius: 8px; box-shadow: 0 10px 30px rgba(0,0,0,.6); }
  .turn { display: grid; grid-template-columns: 1fr auto auto auto; gap: 8px; align-items: center; } .turn button { display: inline-flex; gap: 5px; align-items: center; justify-content: center; padding: 0 9px; } .turn .all { grid-column: 1 / -1; }
  .modes { grid-column: 1 / -1; display: flex; gap: 6px; } .modes button { flex: 1; } .phone .turn .fit { min-height: 44px; } label.all { display: flex; align-items: center; gap: 8px; }
  .pick { position: fixed; z-index: 21; display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 8px 12px; background: var(--ctl); border: 1px solid var(--ctlline); border-radius: 24px; box-shadow: 0 6px 20px rgba(0,0,0,.5); } .pick .row { gap: 10px; } .uses { display: flex; align-items: center; gap: 6px; font-size: 13px; white-space: nowrap; } .uses button { min-height: 32px; padding: 0 10px; } .pick .row button { width: 30px; min-height: 30px; padding: 0; border-radius: 50%; background: var(--hl); } .pick .row button:hover { transform: scale(1.12); }
  .dot { flex: none; width: 12px; height: 12px; border-radius: 3px; }
  .outcome { display: flex; align-items: center; gap: 6px; } .over { position: absolute; right: 0; top: calc(100% + 6px); z-index: 6; width: max-content; max-width: min(320px, 90vw); padding: 6px 6px 6px 12px; font-size: 13px; background: var(--ctl); border: 1px solid var(--ctlline); border-radius: 8px; box-shadow: 0 4px 16px rgba(0,0,0,.35); } .over button { min-height: 28px; width: 28px; padding: 0; border-color: transparent; background: none; } .over button:hover:not(:disabled) { background: var(--hover); }
  .stage { position: relative; flex: 1; min-width: 0; display: flex; } .hop { position: absolute; z-index: 3; top: calc(50% - 22px); } .Previous { left: 20px; } .Next { right: 32px; } .phone .hop { top: auto; bottom: 12px; opacity: .85; } .phone .Previous { left: 12px; } .phone .Next { right: 12px; }
  .paper { position: relative; flex: 1; min-width: 0; display: flex; } .arrows { position: absolute; right: 32px; bottom: 28px; z-index: 3; display: flex; flex-direction: column; gap: 8px; }
  :is(.arrows button, .hop) { display: grid; place-items: center; width: 44px; height: 44px; padding: 0; border-radius: 50%; box-shadow: 0 2px 10px rgba(0,0,0,.35); } :is(.arrows button, .hop):disabled { opacity: 1; color: var(--muted); } :is(.arrows button, .hop):disabled svg { opacity: .45; }
  .note { flex: 1; display: flex; flex-direction: column; gap: 12px; align-items: center; justify-content: center; padding: 24px; text-align: center; }
  @media (max-width: 899px) { nav { flex-basis: 180px; } }
  /* A phone: a slim bar above, the page buttons in reach of a thumb, and the rest behind a button. */
  .phone header { padding: 6px 8px; gap: 6px; } .phone header .name { min-width: 0; } .back, .tool { display: grid; place-items: center; width: 44px; height: 44px; padding: 0; font-size: 20px; } .tool { border: 0; background: none; } .find { width: 100%; flex-wrap: nowrap; } .find .findbox { flex: 1; } .find input { min-height: 44px; } .find :global(.muted) { white-space: nowrap; }
  footer { display: flex; gap: 8px; align-items: center; padding: 6px 8px; background: var(--panel); border-top: 1px solid var(--line); } footer button { min-width: 44px; min-height: 44px; }
  .body { position: relative; } .phone aside { width: 100%; border: 0; } .phone nav { position: absolute; inset: 0; z-index: 4; background: var(--page); } .phone nav button { min-height: 44px; }
  .sheet { position: fixed; inset: auto 0 0; z-index: 21; display: flex; flex-direction: column; gap: 14px; padding: 16px 12px; background: var(--ctl); border-top: 1px solid var(--ctlline); border-radius: 14px 14px 0 0; box-shadow: 0 -10px 30px rgba(0,0,0,.5); } .sheet button { min-height: 44px; }
</style>
