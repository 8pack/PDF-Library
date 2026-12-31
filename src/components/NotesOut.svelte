<script>
  // Takes a PDF's highlights and notes out of the app as text.
  import { app } from '../lib/state.svelte.js';
  import { asText, copyText, saveText } from '../lib/copy.js';
  let { manual } = $props();
  const copy = () => app.try(async () => { await copyText(asText(manual)); app.say('Highlights and notes copied, with their page numbers.'); });
</script>
<div class="row"><button onclick={copy} title="Copy the highlights, saved pages and notes as text">Copy as text</button><button onclick={() => saveText(`${manual.name} - notes.txt`, asText(manual))} title="Save the highlights, saved pages and notes as a text file">Save…</button></div>
