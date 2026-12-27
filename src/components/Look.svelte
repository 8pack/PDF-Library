<script>
  // Theme and border choices, shared by the Appearance panel and Settings.
  import { app } from '../lib/state.svelte.js';
  import { SHAPES, THEMES, seenShape } from '../lib/looks.js';
  let { compact = false } = $props();
  const theme = $derived(app.settings.theme), border = $derived(app.settings.border), shape = $derived(seenShape(theme, border));
</script>
<span class="cap">Theme</span>
<div class={['themes', { compact }]}>{#each THEMES as t (t.key)}<button class="big" onclick={() => app.set({ theme: t.key })} aria-pressed={t.key === theme} title={t.label}><span class="swatch" style="background:{t.swatch}"></span><span>{t.label}</span></button>{/each}</div>
<label class="row"><input type="checkbox" checked={border === 'auto'} onchange={(e) => app.set({ border: e.target.checked ? 'auto' : shape })}> Match borders to theme</label>
<div class="shapes">{#each SHAPES as s (s.key)}<button class="big" onclick={() => app.set({ border: s.key })} aria-pressed={s.key === shape}>
  <svg width="32" height="24" viewBox="0 0 32 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><rect x="6" y="6" width="24" height="16" fill="currentColor" opacity={s.shadow} /><rect x="3" y="3" width="24" height="16" rx={s.rx} stroke-dasharray={s.dash} style="fill:var(--ctl)" /></svg>{s.label}</button>{/each}</div>
<style>
  .themes { display: grid; grid-template-columns: repeat(auto-fill, minmax(84px, 1fr)); gap: 6px; } .themes.compact { grid-template-columns: repeat(3, 1fr); }
  .shapes { display: grid; grid-template-columns: repeat(4, 1fr); gap: 4px; max-width: 420px; }
  button { display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 6px 2px; font-size: 11px; border: 2px solid transparent; white-space: nowrap; }
  button[aria-pressed=true] { border-color: var(--accent); }
  .swatch { width: 34px; height: 22px; border-radius: 6px; border: 1px solid var(--muted); }
</style>
