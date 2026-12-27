<script>
  // What the helper is doing in the background, if anything.
  import { app, plural } from '../lib/state.svelte.js';
  const s = $derived(app.status), q = $derived(s?.queue ?? {}), left = $derived((q.thumbs ?? 0) + (q.text ?? 0) + (q.ocr ?? 0));
  const why = { manual: 'Paused by you', hidden: 'Paused while the window is hidden' };
  const doing = $derived(!s?.now ? 'Getting ready' : s.now.kind === 'scan' ? `Checking ${s.now.name}${s.now.total ? ` · ${s.now.done} of ${s.now.total}` : ''}` : s.now.kind === 'thumb' ? `Making thumbnails · ${q.thumbs} left` : s.now.kind === 'text' ? `Indexing text · ${plural(q.text, 'manual')} left` : `Reading scanned pages · ${q.ocr} left`);
</script>
{#if s?.busy || (s?.paused && left)}
  <div class="row jobs" role="status"><span class="grow muted">{s.paused === 'game' ? `Paused while ${s.game} is running` : s.paused ? why[s.paused] : doing}</span>
    {#if s.paused === 'manual'}<button onclick={() => app.set({ paused: false })}>Resume</button>{:else if !s.paused}<button onclick={() => app.set({ paused: true })}>Pause</button>{/if}</div>
{/if}
<style>.jobs { flex-wrap: nowrap; font-size: 12px; } button { min-height: 28px; padding: 0 10px; }</style>
