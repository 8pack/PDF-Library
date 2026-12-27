// Runs in its own low-priority process. Reads PDFs: page counts, thumbnails, text and text recognition.
import os from 'node:os';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

try { os.setPriority(0, os.constants.priority.PRIORITY_BELOW_NORMAL); } catch {}
const require = createRequire(import.meta.url);
const { createCanvas } = require('@napi-rs/canvas');
const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
const base = path.dirname(require.resolve('pdfjs-dist/package.json'));
const dir = (n) => path.join(base, n).replaceAll('\\', '/') + '/'; // PDF.js insists on a forward slash at the end.
let open = null, ocr = null;

async function doc(file, hash) {
  // The same path can hold a newer edition, so compare the contents too.
  if (open?.file === file && open.hash === hash) return open.pdf;
  await release();
  const task = pdfjs.getDocument({
    url: pathToFileURL(file).href, disableAutoFetch: true, disableStream: true, verbosity: 0,
    cMapUrl: dir('cmaps'), cMapPacked: true, standardFontDataUrl: dir('standard_fonts'), wasmUrl: dir('wasm'), iccUrl: dir('iccs'),
  });
  open = { file, hash, task, pdf: await task.promise };
  return open.pdf;
}
async function release() { const o = open; open = null; if (o) await o.task.destroy(); }

async function draw(pdf, n, scaleFor) {
  const page = await pdf.getPage(n), one = page.getViewport({ scale: 1 }), viewport = page.getViewport({ scale: scaleFor(one) });
  const canvas = createCanvas(Math.max(1, Math.floor(viewport.width)), Math.max(1, Math.floor(viewport.height))), ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvas, canvasContext: ctx, viewport }).promise;
  page.cleanup();
  return canvas;
}

const ops = {
  async open({ file, hash }) { return { pages: (await doc(file, hash)).numPages }; },
  async thumb({ file, hash, page, out }) {
    const pdf = await doc(file, hash);
    const canvas = await draw(pdf, Math.min(page, pdf.numPages), (v) => Math.min(520 / v.width, 1400 / v.height));
    await fsp.writeFile(out + '.part', await canvas.encode('webp', 82));
    await fsp.rename(out + '.part', out);
  },
  async text({ file, hash, from, to }) {
    const pdf = await doc(file, hash), rows = [];
    for (let n = from; n <= Math.min(to, pdf.numPages); n++) {
      let text = '';
      try {
        const page = await pdf.getPage(n), c = await page.getTextContent();
        text = c.items.map((i) => (i.str ?? '') + (i.hasEOL ? '\n' : '')).join('');
        page.cleanup();
      } catch {} // One broken page shouldn't keep the rest out of the search.
      rows.push({ page: n, text: text.replaceAll('\0', '') });
    }
    return { rows };
  },
  async ocr({ file, hash, page }) {
    // About 200 dots per inch, which is what Tesseract reads best without using too much memory.
    const canvas = await draw(await doc(file, hash), page, (v) => Math.min(200 / 72, 3200 / Math.max(v.width, v.height)));
    if (!ocr) {
      const { createWorker } = require('tesseract.js');
      const langPath = path.join(path.dirname(require.resolve('@tesseract.js-data/eng/package.json')), '4.0.0_best_int');
      ocr = await createWorker('eng', 1, { langPath, gzip: true, cacheMethod: 'none' });
    }
    return { text: (await ocr.recognize(await canvas.encode('png'))).data.text };
  },
  async release() { await release(); },
};

process.on('message', async ({ id, op, ...args }) => {
  try { process.send({ id, ok: true, ...(await ops[op](args)) }); } catch (e) { process.send({ id, ok: false, error: e?.name === 'PasswordException' ? 'password' : String(e?.message ?? e) }); }
});
process.on('disconnect', () => process.exit(0));
process.send({ ready: true });
