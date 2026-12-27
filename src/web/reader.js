// Reads PDFs for the library: page counts, thumbnails, text and text recognition. The browser's counterpart of helper/worker.js.
import { openDocument } from '../lib/pdf.js';

let open = null, ocr = null, idle;
async function doc({ hash, file, url }) {
  if (open?.hash !== hash) {
    await release();
    const task = openDocument({ file, url });
    open = { hash, task };
    task.onPassword = () => { throw Object.assign(new Error('password'), { name: 'PasswordException' }); };
    try { open.pdf = await task.promise; } catch (e) { open = null; throw e; }
  }
  clearTimeout(idle);
  idle = setTimeout(() => { release(); ocr?.then((w) => w.terminate()); ocr = null; }, 20e3); // Give the memory back when there's nothing to do.
  return open.pdf;
}
async function release() { const o = open; open = null; await o?.task.destroy(); }

async function draw(pdf, n, scaleFor) {
  const page = await pdf.getPage(n), one = page.getViewport({ scale: 1 }), viewport = page.getViewport({ scale: scaleFor(one) });
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.floor(viewport.width)); canvas.height = Math.max(1, Math.floor(viewport.height));
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvas, canvasContext: ctx, viewport }).promise;
  page.cleanup();
  return canvas;
}
const picture = (canvas, type, quality) => new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('No picture'))), type, quality));

async function thumb({ page, ...from }) {
  const pdf = await doc(from), n = Math.min(page, pdf.numPages);
  let data = null;
  try { data = new Uint8Array(await (await picture(await draw(pdf, n, (v) => Math.min(520 / v.width, 1400 / v.height)), 'image/webp', 0.82)).arrayBuffer()); } catch (e) { console.error('No thumbnail:', e); }
  return { pages: pdf.numPages, page: n, data };
}
async function text({ from, to, ...file }) {
  const pdf = await doc(file), rows = [];
  for (let n = from; n <= Math.min(to, pdf.numPages); n++) {
    let words = '';
    try { const page = await pdf.getPage(n), c = await page.getTextContent(); words = c.items.map((i) => (i.str ?? '') + (i.hasEOL ? '\n' : '')).join(''); page.cleanup(); } catch {} // One broken page shouldn't keep the rest out of the search.
    rows.push({ page: n, text: words.replaceAll('\0', '') });
  }
  return { rows };
}
async function recognise({ page, ...from }) {
  const canvas = await draw(await doc(from), page, (v) => Math.min(200 / 72, 3200 / Math.max(v.width, v.height)));
  ocr ??= import('tesseract.js').then(({ default: t }) => t.createWorker('eng', 1, { workerPath: '/ocr/worker.min.js', corePath: '/ocr', langPath: '/ocr', workerBlobURL: false, gzip: true, cacheMethod: 'none' }));
  ocr.catch(() => { ocr = null; });
  return { text: (await (await ocr).recognize(canvas)).data.text };
}
export const ops = { thumb, text, ocr: recognise };
