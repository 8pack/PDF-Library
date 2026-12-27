<script>
  // Every ready-made tag colour as a round button, and a picker for any other. The text colour always follows.
  import { COLORS, colorOf } from '../lib/icons.js';
  let { value, onpick, label = 'Colour' } = $props();
  const group = 'swatch-' + Math.random().toString(36).slice(2);
  let draft = $state(null); // While the browser's colour window is open.
  const shown = $derived(colorOf({ color: draft ?? value })), custom = $derived(!COLORS.some((c) => c.value === shown.value));
</script>
<fieldset><legend class="muted">{label}: {shown.name}{custom ? ' ' + shown.value : ''}</legend>
  {#each COLORS as c (c.value)}<label title={c.name} style="background:{c.back};color:{c.ink}"><input type="radio" name={group} value={c.value} checked={c === shown} onchange={() => { draft = null; onpick(c.value); }} aria-label={c.name}><span></span></label>{/each}
  <label class={['own', { custom }]} title="Choose any colour" style={custom ? `background:${shown.back};color:${shown.ink}` : ''}><input type="color" value={custom ? shown.value : '#3b82f6'} oninput={(e) => (draft = e.target.value)} onchange={(e) => { const v = e.target.value; draft = null; onpick(v); }} aria-label="Choose any colour"><span>{custom ? 'A' : '+'}</span></label>
</fieldset>
<style>
  fieldset { display: flex; flex-wrap: wrap; gap: 6px; min-width: 0; margin: 0; padding: 0; border: 0; } legend { padding: 0 0 6px; font-size: 13px; }
  label { position: relative; display: grid; place-items: center; width: 30px; height: 30px; border: 2px solid var(--line); border-radius: 50%; cursor: pointer; }
  label:hover { border-color: currentColor; } label:has(:checked), .custom { border-color: var(--ring); } label:has(:focus-visible) { outline: 2px solid var(--accent); outline-offset: 2px; }
  input { position: absolute; inset: 0; width: 100%; height: 100%; min-height: 0; margin: 0; padding: 0; opacity: 0; cursor: pointer; } span { width: 14px; height: 14px; border-radius: 50%; background: currentColor; }
  .own span { width: auto; height: auto; background: none; font-size: 16px; font-weight: 700; line-height: 1; } .own:not(.custom) { background: conic-gradient(#ff8a80, #ffe57f, #b9f6ca, #80d8ff, #b388ff, #ff8a80); color: #000; }
</style>
