// Draws the app icons from public/icon.svg. Only needed again if that file changes.
import fs from 'node:fs';
import { createCanvas, loadImage } from '@napi-rs/canvas';
const root = new URL('..', import.meta.url), svg = fs.readFileSync(new URL('public/icon.svg', root), 'utf8').replace('<svg ', '<svg width="512" height="512" ');
const img = await loadImage(Buffer.from(svg)), pngs = {};
for (const [name, size, pad] of [['icon-192', 192, 0], ['icon-512', 512, 0], ['icon-mask', 512, 0.12], ['icon-32', 32, 0], ['icon-256', 256, 0]]) {
  const c = createCanvas(size, size), g = c.getContext('2d');
  if (pad) { g.fillStyle = '#1f2132'; g.fillRect(0, 0, size, size); }
  g.drawImage(img, size * pad, size * pad, size * (1 - 2 * pad), size * (1 - 2 * pad));
  pngs[name] = c.toBuffer('image/png');
  if (!/-(32|256)$/.test(name)) fs.writeFileSync(new URL(`public/${name}.png`, root), pngs[name]);
}
// A Windows .ico for the desktop shortcut: a short header followed by the PNGs.
const list = [[32, pngs['icon-32']], [256, pngs['icon-256']]], head = Buffer.alloc(6 + 16 * list.length);
head.writeUInt16LE(1, 2); head.writeUInt16LE(list.length, 4);
let at = head.length;
list.forEach(([size, png], i) => { const o = 6 + 16 * i; head[o] = head[o + 1] = size % 256; head.writeUInt16LE(1, o + 4); head.writeUInt16LE(32, o + 6); head.writeUInt32LE(png.length, o + 8); head.writeUInt32LE(at, o + 12); at += png.length; });
fs.writeFileSync(new URL('public/icon.ico', root), Buffer.concat([head, ...list.map((l) => l[1])]));
