// Every theme must stay readable: at least 4.5:1 for text and 3:1 for the accent (WCAG AA).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const css = fs.readFileSync(new URL('../src/themes.css', import.meta.url), 'utf8'), looks = {};
for (const [, sel, body] of css.matchAll(/^(\[data-look.*?)\{(.*)\}$/gm)) for (const [, name] of sel.matchAll(/data-look=(\w+)/g)) Object.assign((looks[name] ??= {}), Object.fromEntries([...body.matchAll(/--(\w+):(#[0-9a-f]+)/g)].map((m) => [m[1], m[2]])));
const lum = (h) => { if (h.length === 4) h = '#' + [...h.slice(1)].map((c) => c + c).join(''); const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
for (const [name, c] of Object.entries(looks)) test(`${name} is readable`, () => {
  const bad = [], need = (ink, back, min) => { const r = ratio(c[ink], c[back]); if (r < min) bad.push(`${ink} on ${back}: ${r.toFixed(2)}`); };
  for (const b of ['page', 'panel', 'card', 'ctl', 'sel', 'hover', 'active', 'thumb']) need('text', b, 4.5);
  for (const b of ['page', 'panel', 'card', 'ctl']) need('muted', b, 4.5);
  for (const b of ['page', 'panel', 'card']) { need('link', b, 4.5); need('c1', b, 4.5); need('accent', b, 3); }
  for (let i = 1; i <= 8; i++) need('c' + i, 'b' + i, 4.5);
  need('star', 'ctl', 3);
  assert.deepEqual(bad, []);
});
