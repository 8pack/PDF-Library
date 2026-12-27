import './app.css';
import { mount } from 'svelte';
import App from './App.svelte';
import { applySavedLook } from './lib/looks.js';
import { PERSONAL } from './lib/mode.js';
import { install } from './lib/install.svelte.js';

applySavedLook();
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); install.prompt = e; });
window.addEventListener('appinstalled', () => { install.prompt = null; install.done = true; });
if (import.meta.env.PROD && PERSONAL) navigator.serviceWorker?.register('/sw.js').catch(() => {});
mount(App, { target: document.getElementById('app') });
