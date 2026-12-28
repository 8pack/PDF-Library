<script>
  // The button that puts changed Default PDFs on the website. PC app only.
  import { api, app, plural } from '../lib/state.svelte.js';
  let state = $state.raw(null), sending = $state(false);
  const count = $derived(state ? state.added.length + state.changed.length + state.removed.length + (state.tags ? 1 : 0) : 0);
  const ready = $derived(!!state && !state.blocked && (count > 0 || state.unsent));
  const all = $derived(state ? [...state.added.map((f) => ['Add', f]), ...state.changed.map((f) => ['Update', f]), ...state.removed.map((f) => ['Remove', f]), ...(state.tags ? [['Update', 'tags and product info']] : [])] : []);
  async function look() { try { state = await api('GET', '/default/changes'); } catch (e) { state = e.status === 404 ? null : { added: [], changed: [], removed: [], blocked: e.message }; } }
  const info = $derived(app.manuals.filter((m) => app.isPublic(m)).map((m) => [m.id, m.brand, m.model, m.device].join('|')).join());
  $effect(() => { app.folders; app.tags; info; look(); }); // Looks again whenever the library, a tag or the product info of a Default PDF changes.
  async function send() {
    sending = true;
    await app.try(async () => { await api('POST', '/default/publish', {}); app.say('Sent to GitHub. Vercel now updates the website, which usually takes a minute or two.'); });
    await look();
    sending = false;
  }
</script>
<svelte:window onfocus={look} />
{#if state}<div class="col publish">
  <div class="row"><button class="primary" disabled={!ready || sending} onclick={send}>{sending ? 'Sending…' : 'Commit to website'}</button>
    <span class="grow muted" role="status">{sending ? 'Large PDFs can take a few minutes.' : state.blocked ? state.blocked : count ? `${plural(count, 'change')} ready. Anyone can see and download what you add.` : state.unsent ? 'The last change hasn’t reached GitHub yet.' : 'No changes to send.'}</span></div>
  {#if all.length}<ul>{#each all.slice(0, 8) as [w, f] (w + f)}<li class="break">{w} {f}</li>{/each}{#if all.length > 8}<li>and {all.length - 8} more</li>{/if}</ul>{/if}
</div>{/if}
<style>.publish { flex: none; width: 100%; gap: 6px; } ul { margin: 0; padding-left: 20px; }</style>
