<script>
  // The gist of the app: shown once to new visitors of the website, and behind the ? in the sidebar.
  import { app, viewing, web } from '../lib/state.svelte.js';
  const touch = matchMedia('(pointer: coarse)').matches, first = !!web && !app.folders.some((f) => f.kind === 'folder');
  const extras = !!web && !app.choice.hideDefault && app.folders.some((f) => f.kind === 'default' && f.count);
  let box = $state();
  $effect(() => { box.showModal(); box.scrollTop = 0; }); // On a small screen the button that has the focus is below.
  // The dialog closes first, so that the browser's own window opens straight from the click with nothing in front of it.
  function choose() { box.close(); app.chooseFolder(); }
</script>
<dialog class="dialog" bind:this={box} onclose={() => app.closeGuide()} aria-labelledby="guide-title"><div class="col">
  <h2 id="guide-title">How it works</h2>
  <p>Personal PDF Library keeps your PDFs in one place, so you can find them, search inside them and add your own notes.</p>
  <ol>
    {#if !viewing}<li><b>Add a folder.</b> {#if web}Choose one on this device, and its PDFs show up here, with those in its subfolders. Nothing is uploaded, and your files are never changed.{web.remembers ? '' : ' This browser can’t remember folders, but it can keep a copy of one so you don’t choose it on each visit.'}{:else}Its PDFs show up here, with those in its subfolders. They stay where they are and are never changed. {app.settings.autoScan ? 'New files are found when you open the app, or when you press Rescan in Settings.' : 'Press Rescan in Settings after adding or moving files.'}{/if}</li>{/if}
    <li><b>Find a PDF.</b> Search looks at names, tags, notes and the words inside. The folders and tags in the left panel narrow the list.</li>
    <li><b>Read it.</b> {touch ? 'Tap' : 'Double-click'} a PDF to open it{touch ? '' : ' in a tab'}. Open as many as you like.{viewing ? '' : ' Select text to highlight it, and save the pages you go back to.'}</li>
    {#if viewing}<li><b>Look, don’t change.</b> Tags and notes are changed on the main PC.</li>
    {:else}<li><b>Organise.</b> The Details panel holds a PDF’s tags, notes, product info and warranty date. {touch ? 'Press and hold a PDF to select several.' : 'Right-click a PDF for more.'}</li>
    <li><b>Keep it safe.</b> {web ? 'Your tags and notes are kept only in this browser. Save them to a file now and then with Export backup in Settings → Backup.' : 'Your tags and notes are backed up each day you use the app. Settings → Performance and backup can keep a second copy on another drive.'}</li>{/if}
  </ol>
  {#if extras}<p class="muted">The Default folder holds PDFs that came with this website.{app.choice.withDefault ? '' : ' Press the × beside it to include them in All PDFs.'}</p>{/if}
  {#if !touch}<details><summary>Keyboard and mouse shortcuts</summary><dl>
    <dt>/</dt><dd>Search</dd><dt>Arrows, Enter</dt><dd>Choose a PDF and open it</dd>{#if !viewing}<dt>Ctrl + click</dt><dd>Select several PDFs</dd>{/if}
    <dt>Middle click</dt><dd>Open a PDF in a tab behind the list, or close its tab</dd>
    <dt>↑ ↓</dt><dd>Move through an open PDF</dd><dt>← →</dt><dd>Previous or next PDF</dd><dt>Ctrl + wheel</dt><dd>Zoom an open PDF</dd><dt>Ctrl + F</dt><dd>Find in an open PDF</dd>{#if !viewing}<dt>B</dt><dd>Save the page</dd><dt>H</dt><dd>Highlight the selected text</dd>{/if}<dt>Esc</dt><dd>Close or go back</dd></dl></details>{/if}
  <div class="row">{#if first}<!-- svelte-ignore a11y_autofocus --><button class="primary" autofocus onclick={choose}>Choose folder…</button><button onclick={() => box.close()}>{extras ? 'Look around first' : 'Close'}</button>{:else}<!-- svelte-ignore a11y_autofocus --><button class="primary" autofocus onclick={() => box.close()}>Got it</button>{/if}</div>
</div></dialog>
<style>
  dialog { top: 6vh; width: min(560px, 94%); margin: 0; color: inherit; max-height: 88vh; overflow: auto; line-height: 1.45; } dialog::backdrop { background: rgba(0,0,0,.55); }
  .col { gap: 14px; } p, dl { margin: 0; } ol { margin: 0; padding-left: 20px; display: flex; flex-direction: column; gap: 10px; } li::marker { color: var(--muted); }
  dl { display: grid; grid-template-columns: auto 1fr; gap: 6px 16px; padding: 4px 0; } dt { color: var(--muted); } dd { margin: 0; }
</style>
