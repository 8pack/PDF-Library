<script>
  // Asks another PC for the PIN before showing anything.
  import { app } from '../lib/state.svelte.js';
  let pin = $state(''), message = $state(''), busy = $state(false);
  async function login(e) { e.preventDefault(); busy = true; message = ''; try { await app.login(pin); } catch (err) { message = err.message; } pin = ''; busy = false; }
</script>
<form onsubmit={login}>
  <h1>Personal PDF Library</h1><p class="muted">Enter the PIN set in Settings on the main PC.</p>
  <!-- svelte-ignore a11y_autofocus --><label>PIN <input autofocus type="password" inputmode="numeric" autocomplete="off" maxlength="6" bind:value={pin}></label>
  <button class="primary" disabled={pin.length !== 6 || busy}>Open</button>
  {#if message}<span class="warn" role="alert">{message}</span>{/if}
</form>
<style>
  form { max-width: 340px; margin: 18vh auto 0; padding: 20px; display: flex; flex-direction: column; gap: 16px; text-align: center; } p { margin: 0; } input, button { min-height: 44px; }
</style>
