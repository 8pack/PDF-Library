// What kind of screen this is. Both follow a turned phone or a resized window.
import { MediaQuery } from 'svelte/reactivity';
/** A phone, or a window as small as one: one column, with less used controls behind a button. */
export const small = new MediaQuery('(max-width: 640px), (max-height: 500px) and (pointer: coarse)');
/** Too narrow for the side panels to sit beside the list, so they lie on top of it. */
export const narrow = new MediaQuery('(max-width: 899px)');
