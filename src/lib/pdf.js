import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.min.mjs';
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
const D = __PDFJS_DATA__;
export { pdfjs };
/** Opens a PDF by reading only the parts that are needed. */
export function openPdf(id) {
  return pdfjs.getDocument({ url: `/api/manuals/${id}/file`, disableAutoFetch: true, disableStream: true, rangeChunkSize: 1 << 18, cMapUrl: D + 'cmaps/', cMapPacked: true, standardFontDataUrl: D + 'standard_fonts/', wasmUrl: D + 'wasm/', iccUrl: D + 'iccs/' });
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
