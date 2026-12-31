import { ICON_SET } from './icon-set.js';

export const ICON = Object.fromEntries(ICON_SET.map((i) => [i.name, i.d]));
/** Icons whose name or other words start with every word typed. Matches on the name come first. */
export function findIcons(q) {
  const typed = q.toLowerCase().split(/\s+/).filter(Boolean).map((w) => (w.length > 3 ? w.replace(/s$/, '') : w));
  if (!typed.length) return ICON_SET;
  const starts = (text) => { const has = text.toLowerCase().split(' '); return typed.every((w) => has.some((h) => h.startsWith(w))); };
  const named = ICON_SET.filter((i) => starts(i.name));
  return [...named, ...ICON_SET.filter((i) => !named.includes(i) && starts(i.name + ' ' + i.words))];
}
// Colours as lightness, and two axes for hue and strength (OKLab), where equal steps look equal.
const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4), toByte = (c) => Math.round(255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055));
const linear = (hex) => [1, 3, 5].map((i) => toLinear(parseInt(hex.slice(i, i + 2), 16) / 255));
const light = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const contrast = (x, y) => (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
function toLab([r, g, b]) {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
function fromLab(L, x, y) {
  const l = (L + 0.3963377774 * x + 0.2158037573 * y) ** 3, m = (L - 0.1055613458 * x - 0.0638541728 * y) ** 3, s = (L - 0.0894841775 * x - 1.291485548 * y) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
}
const inks = new Map();
/**
 * Text for a background: a light or dark shade of the same hue, as with the soft colours. It keeps as much colour as it can while
 * staying at 4.5:1 or better, so mid-tones, where little else is readable, end up close to white or black.
 */
export function inkOn(hex) {
  if (inks.has(hex)) return inks.get(hex);
  const back = linear(hex), glow = light(back), dark = glow > 0.179, [L0, x, y] = toLab(back), strength = Math.hypot(x, y), end = dark ? 0 : 1;
  const enough = Math.min(8, Math.max(4.5, contrast(glow, end) * 0.75)), want = Math.min(0.13, strength * 2.2);
  let ink = dark ? '#000000' : '#ffffff';
  for (let i = 1; i < 100; i++) {
    const L = end + ((L0 - end) * i) / 100;
    let k = strength ? want / strength : 0, rgb;
    do { rgb = fromLab(L, x * k, y * k); k *= 0.9; } while (rgb.some((c) => c < -0.0005 || c > 1.0005) && k > 0.001); // As much colour as a screen can show.
    const next = '#' + rgb.map((c) => toByte(Math.min(1, Math.max(0, c))).toString(16).padStart(2, '0')).join('');
    if (contrast(light(linear(next)), glow) < enough) break;
    ink = next;
  }
  inks.set(hex, ink);
  return ink;
}
const solid = (name, hex) => ({ name, value: hex, back: hex, ink: inkOn(hex) });
// A tag's colour is a number for the soft ones, which change with the theme, or #rrggbb. The numbers are stored, so keep their order.
export const COLORS = [
  ...[['Orange', 1], ['Green', 2], ['Blue', 3], ['Purple', 4], ['Red', 5], ['Teal', 6], ['Yellow', 8], ['Grey', 7], ['Pink', 9], ['Lime', 10], ['Sky', 11], ['Indigo', 12], ['Brown', 13]].map(([name, n], value) => ({ name, value, ink: `var(--c${n})`, back: `var(--b${n})` })),
  ...[['Strong red', '#b3201f'], ['Strong orange', '#f58a1f'], ['Strong yellow', '#fdd835'], ['Strong green', '#1f6b2a'], ['Strong teal', '#006b62'], ['Strong blue', '#1a52b0'], ['Strong purple', '#6230a8'], ['Strong pink', '#b0125f'], ['Strong brown', '#5a3c32'], ['Strong grey', '#4a5960'], ['Black', '#111111'], ['White', '#ffffff']].map(([name, hex]) => solid(name, hex)),
];
export const colorOf = (tag) => COLORS.find((c) => c.value === tag?.color) ?? (/^#[0-9a-f]{6}$/.test(tag?.color) ? solid('Custom', tag.color) : COLORS[7]);
export const tint = (tag) => { const c = colorOf(tag); return `background:${c.back};color:${c.ink}`; };
export const PATH = {
  help: 'M12 3a9 9 0 100 18 9 9 0 000-18M9.500 9.500a2.500 2.500 0 114 2c-1 .7-1.500 1.200-1.500 2.300M12 17h.01',
  star: 'M12 3l2.8 5.7 6.2.9-4.5 4.4 1 6.2-5.5-2.9-5.5 2.9 1-6.2L3 9.6l6.2-.9z', file: 'M6 3h9l4 4v14H6zM15 3v4h4',
  look: 'M12 3a9 9 0 100 18c2 0 2-1 1.5-2.500S14 16 16 16h2c2 0 3-1 3-4a9 9 0 00-9-9zM7.500 11h.01M10 7.500h.01M15 7.500h.01',
  tune: 'M12 8a4 4 0 100 8 4 4 0 000-8M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2',
  gear: 'M10.3 3.3a1.7 1.7 0 013.4 0 1.7 1.7 0 002.6 1.1 1.7 1.7 0 012.3 2.3 1.7 1.7 0 001.1 2.6 1.7 1.7 0 010 3.4 1.7 1.7 0 00-1.1 2.6 1.7 1.7 0 01-2.3 2.3 1.7 1.7 0 00-2.6 1.1 1.7 1.7 0 01-3.4 0 1.7 1.7 0 00-2.6-1.1 1.7 1.7 0 01-2.3-2.3 1.7 1.7 0 00-1.1-2.6 1.7 1.7 0 010-3.4 1.7 1.7 0 001.1-2.6 1.7 1.7 0 012.3-2.3 1.7 1.7 0 002.6-1.1zM15 11a3 3 0 11-6 0 3 3 0 016 0',
};
