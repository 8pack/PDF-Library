<script>
  // The three buttons inside a search field. Goes right after the field, in a box with the class "findbox".
  let { how, onchange } = $props();
  const ALL = [['case', 'Match case', 'KeyC', 'Aa'], ['word', 'Match whole word', 'KeyW', 'ab'], ['regex', 'Use regular expression', 'KeyR', '.*']];
  const flip = (k) => onchange({ ...how, [k]: !how[k] });
  /** Alt+C, Alt+W and Alt+R while typing in the field. True when it was one of them. */
  export function key(e) {
    const hit = e.altKey && !e.ctrlKey && !e.metaKey && ALL.find(([, , code]) => code === e.code);
    if (!hit) return false;
    e.preventDefault(); flip(hit[0]);
    return true;
  }
</script>
<span class="how" role="group" aria-label="Search options">{#each ALL as [k, name, code, sign] (k)}<button type="button" class={k} aria-pressed={how[k]} aria-label={name} title="{name} (Alt+{code.at(-1)})" onpointerdown={(e) => e.preventDefault()} onclick={() => flip(k)}><span>{sign}</span></button>{/each}</span>
<style>
  .how { position: absolute; right: 6px; top: 0; bottom: 0; display: flex; align-items: center; gap: 2px; }
  button { width: 28px; min-height: 26px; padding: 0; border-color: transparent; background: none; color: var(--muted); font-size: 13px; line-height: 1; } button:hover { background: var(--hover); color: var(--text); }
  button[aria-pressed=true] { background: var(--active); border-color: var(--accent); color: var(--text); } .word span { position: relative; padding: 0 2px; } .word span::after { content: ''; position: absolute; inset: auto 0 -4px; height: 4px; border: 1px solid; border-top: 0; } .regex { font-weight: 700; font-size: 15px; }
  @media (pointer: coarse) { .how { gap: 0; } button { width: 32px; min-height: 36px; } }
</style>
