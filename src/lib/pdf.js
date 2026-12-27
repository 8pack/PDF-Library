import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.min.mjs';
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
import { PERSONAL } from './mode.js';
import { api } from './state.svelte.js';
const D = __PDFJS_DATA__;
export { pdfjs };
/** Hands PDF.js the parts of a file on this device as it asks for them. */
class FileRange extends pdfjs.PDFDataRangeTransport {
  constructor(file) { super(file.size, null); this.file = file; }
  requestDataRange(a, b) { this.file.slice(a, b).arrayBuffer().then((d) => new Uint8Array(d), () => new Uint8Array(0)).then((d) => { if (!this.closed) this.onDataRange(a, d); }); }
  abort() { this.closed = true; }
}
/** Opens a PDF by reading only the parts that are needed, from a file on this device or from an address. */
export function openDocument({ file, url }) {
  return pdfjs.getDocument({ ...(file ? { range: new FileRange(file) } : { url }), disableAutoFetch: true, disableStream: true, rangeChunkSize: 1 << 18, cMapUrl: D + 'cmaps/', cMapPacked: true, standardFontDataUrl: D + 'standard_fonts/', wasmUrl: D + 'wasm/', iccUrl: D + 'iccs/' });
}
/** Opens a manual from the library. Has the parts of a PDF.js loading task that the screens use. */
export function openPdf(id) {
  if (PERSONAL) return openDocument({ url: `/api/manuals/${id}/file` });
  let inner, gone = false;
  const task = { onPassword: null, destroy: async () => { gone = true; await inner?.destroy(); } };
  task.promise = api('GET', `/manuals/${id}/file`).then((from) => {
    if (gone) throw Object.assign(new Error('Closed'), { name: 'AbortException' });
    inner = openDocument(from);
    if (task.onPassword) inner.onPassword = task.onPassword;
    return inner.promise;
  });
  return task;
}
export async function pageOf(pdf, dest) {
  try {
    const d = typeof dest === 'string' ? await pdf.getDestination(dest) : dest;
    if (!Array.isArray(d)) return null;
    return typeof d[0] === 'object' && d[0] ? (await pdf.getPageIndex(d[0])) + 1 : Number.isInteger(d[0]) ? d[0] + 1 : null;
  } catch { return null; }
}
export async function contents(pdf) {
  const out = [];
  const add = async (items, depth) => { for (const i of items ?? []) { if (out.length >= 400) return; const page = await pageOf(pdf, i.dest); if (page) out.push({ title: i.title, page, depth }); if (depth < 2) await add(i.items, depth + 1); } };
  await add(await pdf.getOutline(), 0);
  return out;
}
