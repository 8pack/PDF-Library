// Addresses for thumbnails and pictures. The helper serves them directly; the website keeps them in the browser and makes an address when one is needed.
import { SvelteMap } from 'svelte/reactivity';
import { PERSONAL } from './mode.js';
import { api } from './state.svelte.js';

const made = new SvelteMap(), asked = new Set();
/** path is below /api. Returns null until the picture is ready. */
export function media(path) {
  if (!path || PERSONAL) return path && '/api' + path;
  const url = made.get(path);
  if (!url && !asked.has(path)) {
    asked.add(path);
    api('GET', path).then((r) => made.set(path, r.url ?? URL.createObjectURL(new Blob([r.data], { type: r.type }))), () => asked.delete(path));
  }
  return url ?? null;
}
