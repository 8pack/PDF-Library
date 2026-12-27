<script>
  // A text box that saves by itself shortly after you stop typing.
  import { onDestroy, untrack } from 'svelte';
  let { label, value, onsave, type = 'text', rows = 0, ...rest } = $props();
  let draft = $state(untrack(() => value)), timer, dirty = false, focused = false;
  $effect(() => { const v = value; if (!dirty && !focused) draft = v; });
  function save() { clearTimeout(timer); if (!dirty) return; dirty = false; onsave(draft); }
  function typed() { dirty = true; clearTimeout(timer); timer = setTimeout(save, 700); }
  const blur = () => { focused = false; save(); };
  onDestroy(save);
</script>
<label>{label}
  {#if rows}<textarea class="wide" {rows} bind:value={draft} oninput={typed} onfocus={() => (focused = true)} onblur={blur} {...rest}></textarea>
  {:else}<input class="wide" {type} bind:value={draft} oninput={typed} onfocus={() => (focused = true)} onblur={blur} {...rest}>{/if}
</label>
<svelte:window onpagehide={save} />
