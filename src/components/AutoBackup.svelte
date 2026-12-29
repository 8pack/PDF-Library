<script>
  // Settings for the daily backups the helper makes.
  import { onMount } from 'svelte';
  import { api, app } from '../lib/state.svelte.js';
  let info = $state.raw(null), old = $state(false), busy = $state(false);
  const load = async () => { try { info = await api('GET', '/backups'); } catch (e) { if (e.status === 404) old = true; else throw e; } };
  onMount(() => app.try(load));
  const when = (t) => new Date(t).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  const doing = (fn) => async () => { busy = true; await app.try(fn); busy = false; };
  const change = async (patch) => { info = await api('PATCH', '/backups', patch); };
  const choose = doing(async () => { const { path } = await api('POST', '/pick-folder', {}); if (path) { await change({ folder: path }); if (!info.error) app.say('Backups are kept there too from now on. The first one is in place.'); } });
  const now = doing(async () => { const r = await api('POST', '/backups/now', {}); info = r; if (!r.error) app.say(r.wrote ? 'Backup made.' : 'Nothing has changed since the last backup.'); });
</script>
{#if old}<span class="muted">Automatic backups need a restart first: press Restart the helper below.</span>
{:else if info}
  <label><input type="checkbox" checked={info.on} disabled={busy} onchange={(e) => doing(() => change({ on: e.target.checked }))()}> Back up automatically, once for each day the app is used</label>
  <div class="panel col">
    <span class="break">{info.last ? `Last backup: ${when(info.last)}.` : 'No backup yet.'} <span class="muted">The newest {info.keep} are kept in {info.dir}. A day without changes is skipped.</span></span>
    {#if info.folder}<span class="break">Also copied to <strong>{info.folder}</strong></span>
      {#if info.error}<span class="warn">The last copy couldn’t be written there. If the folder is on another drive, plug it in. It is tried again every hour, and the backup on this PC is not affected.</span>{/if}
    {:else}<span class="muted">Choose a second folder on another drive, or one that a service such as OneDrive keeps online, so that a broken drive can’t take everything.</span>{/if}
    <div class="row"><button disabled={busy} onclick={choose}>{info.folder ? 'Change second folder…' : 'Choose second folder…'}</button>{#if info.folder}<button disabled={busy} onclick={doing(() => change({ folder: '' }))}>Stop copying there</button>{/if}<button disabled={busy} onclick={now}>Back up now</button><button disabled={busy} onclick={doing(() => api('POST', '/backups/show', {}))}>Show backups</button></div>
  </div>
{/if}
