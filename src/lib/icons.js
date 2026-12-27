export const ICONS = 'None:M5 5l14 14M12 3a9 9 0 100 18 9 9 0 000-18|Home:M3 11l9-8 9 8M5 10v10h14V10|Kitchen:M7 3v18M4 3v5a3 3 0 006 0V3M17 21V3c-3 2-3 9 0 10|Fridge:M6 3h12v18H6zM6 10h12M9 6v2M9 13v3|Washer:M5 3h14v18H5zM12 10a4 4 0 100 8 4 4 0 000-8M8 6h1|Oven:M3 5h18v14H3zM7 10h10v6H7zM7 7h.01M11 7h.01|Coffee:M5 9h11v6a5 5 0 01-11 0zM16 10h2a2 2 0 010 5h-2M8 3v3M12 3v3|Fan:M12 12c0-6 6-8 6-3s-6 3-6 3 6 0 3 6-3-6-3-6 0 6-6 3 6-3 6-3|Cooling:M12 2v20M4 7l16 10M20 7L4 17|Heating:M12 3c2 5 6 6 6 11a6 6 0 01-12 0c0-3 2-4 3-6 1 2 2 2 3-5|Water:M12 3s6 7 6 11a6 6 0 01-12 0c0-4 6-11 6-11z|Power:M13 2L4 14h7l-1 8 9-12h-7z|Plug:M9 3v5M15 3v5M6 8h12v3a6 6 0 01-12 0zM12 17v4|Battery:M3 8h15v8H3zM21 11v2M6 11v2M9 11v2|Light:M9 18h6M10 21h4M9 15a6 6 0 116 0z|TV:M3 5h18v12H3zM8 21h8|Laptop:M5 5h14v10H5zM2 19h20|Phone:M7 2h10v20H7zM11 18h2|Camera:M3 8h4l2-3h6l2 3h4v11H3zM12 10a3 3 0 100 6 3 3 0 000-6|Printer:M7 8V3h10v5M7 17H3V8h18v9h-4M7 14h10v7H7z|Network:M2 9a15 15 0 0120 0M5 13a10 10 0 0114 0M9 16a5 5 0 016 0M12 20h.01|Speaker:M6 3h12v18H6zM12 11a4 4 0 100 8 4 4 0 000-8M12 7h.01|Audio:M4 17v-4a8 8 0 0116 0v4M4 14h3v6H4zM17 14h3v6h-3z|Gaming:M7 7h10a5 5 0 015 5v5l-3 1-3-3H8l-3 3-3-1v-5a5 5 0 015-5zM7 10v4M5 12h4M16 12h.01|Keyboard:M2 6h20v12H2zM6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10|Watch:M7 7h10v10H7zM9 7l1-5h4l1 5M9 17l1 5h4l1-5|Car:M3 17v-5l2-6h14l2 6v5zM3 12h18M7 17v3M17 17v3|Bike:M6 13a4 4 0 100 8 4 4 0 000-8M18 13a4 4 0 100 8 4 4 0 000-8M6 17l4-8h6l2 8M10 9l3 8M9 6h3|Tools:M15 4a5 5 0 00-5 7l-7 7 3 3 7-7a5 5 0 007-5l-3 3-4-1-1-4z|Hammer:M3 21l10-10M10 6l4-3 7 7-3 4z|Drill:M3 5h12v6H3zM15 7h6M6 11l-1 9h5l1-9|Garden:M5 19C5 8 12 4 21 4c0 10-5 16-16 15zM4 21l9-9|Warranty:M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z|Receipt:M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6|Star:M12 3l3 6 6 1-4 4 1 7-6-3-6 3 1-7-4-4 6-1z|Heart:M12 20s-8-5-8-11a4 4 0 018-2 4 4 0 018 2c0 6-8 11-8 11z|Warning:M12 3l10 18H2zM12 10v4M12 18h.01|Book:M4 5c3-2 6-1 8 1 2-2 5-3 8-1v14c-3-2-6-1-8 1-2-2-5-3-8-1zM12 6v14|Parts:M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10|Health:M9 3h6v6h6v6h-6v6H9v-6H3V9h6z|Kids:M12 3a9 9 0 100 18 9 9 0 000-18M9 10h.01M15 10h.01M9 15q3 2 6 0|Clock:M12 3a9 9 0 100 18 9 9 0 000-18M12 7v5l3 2'.split('|').map((s) => s.split(':'));
export const ICON = Object.fromEntries(ICONS);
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
  star: 'M12 3l2.8 5.7 6.2.9-4.5 4.4 1 6.2-5.5-2.9-5.5 2.9 1-6.2L3 9.6l6.2-.9z', file: 'M6 3h9l4 4v14H6zM15 3v4h4',
  look: 'M12 3a9 9 0 100 18c2 0 2-1 1.5-2.500S14 16 16 16h2c2 0 3-1 3-4a9 9 0 00-9-9zM7.500 11h.01M10 7.500h.01M15 7.500h.01',
  tune: 'M12 8a4 4 0 100 8 4 4 0 000-8M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2',
  gear: 'M10.3 3.3a1.7 1.7 0 013.4 0 1.7 1.7 0 002.6 1.1 1.7 1.7 0 012.3 2.3 1.7 1.7 0 001.1 2.6 1.7 1.7 0 010 3.4 1.7 1.7 0 00-1.1 2.6 1.7 1.7 0 01-2.3 2.3 1.7 1.7 0 00-2.6 1.1 1.7 1.7 0 01-3.4 0 1.7 1.7 0 00-2.6-1.1 1.7 1.7 0 01-2.3-2.3 1.7 1.7 0 00-1.1-2.6 1.7 1.7 0 010-3.4 1.7 1.7 0 001.1-2.6 1.7 1.7 0 012.3-2.3 1.7 1.7 0 002.6-1.1zM15 11a3 3 0 11-6 0 3 3 0 016 0',
};
