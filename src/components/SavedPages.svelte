<script>
  // The saved pages and highlights of a PDF with their notes, in the details panel.
  import { openAt } from '../lib/state.svelte.js';
  import NotesOut from './NotesOut.svelte';
  let { manual } = $props();
</script>
{#if manual.saved.length}<hr><span class="cap">Saved pages</span><div class="col" style="gap:4px">{#each manual.saved as s (s.id)}<button class="nav" disabled={manual.state !== 'ok'} onclick={() => openAt(manual.id, s.page)}><span class="grow break">{s.label}{#if s.note}<br><small class="muted note">{s.note}</small>{/if}</span><span class="muted">p. {s.page}</span></button>{/each}</div>{/if}
{#if manual.highlights?.length}<hr><span class="cap">Highlights</span><div class="col" style="gap:4px">{#each manual.highlights as h (h.id)}<button class="nav" disabled={manual.state !== 'ok'} onclick={() => openAt(manual.id, h.page)}><span class="dot {h.color}"></span><span class="grow break note">{h.text}{#if h.note}<br><small class="muted">{h.note}</small>{/if}</span><span class="muted">p. {h.page}</span></button>{/each}</div>{/if}
{#if manual.saved.length || manual.highlights?.length}<NotesOut {manual} />{/if}
<style>
  .nav { padding-block: 6px; } .dot { flex: none; width: 12px; height: 12px; border-radius: 3px; } .note { white-space: pre-wrap; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 4; line-clamp: 4; overflow: hidden; }
</style>
