import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import fs from 'node:fs';
import path from 'node:path';
import { isPersonal } from './shared/mode.js';
import { buildDefaults } from './scripts/default-data.js';

const personal = isPersonal(), outDir = personal ? 'dist' : 'dist-web';
if (process.env.VERCEL && personal) throw new Error('Set IS_PERSONAL to false in the Vercel project’s environment variables. Without it this builds the version that needs the helper, which can’t run on Vercel.');

const pdfjs = path.resolve('node_modules/pdfjs-dist'), { version } = JSON.parse(fs.readFileSync(path.join(pdfjs, 'package.json')));
// With `npm run build -- --outDir somewhere`, the extra files have to follow.
let out;
const place = { name: 'place', configResolved(c) { out = path.resolve(c.root, c.build.outDir); } };
// PDF.js loads character maps, fonts and image decoders only when a PDF needs them, so they sit beside the page.
const pdfData = { name: 'pdf-data', closeBundle() { for (const d of ['cmaps', 'standard_fonts', 'wasm', 'iccs']) fs.cpSync(path.join(pdfjs, d), path.join(out, 'pdfjs-' + version, d), { recursive: true }); } };
// The website reads scanned pages in the browser and carries the public PDFs. Neither comes from another site.
const webData = { name: 'web-data', async closeBundle() {
  const ocr = path.join(out, 'ocr'), core = path.resolve('node_modules/tesseract.js-core');
  fs.mkdirSync(ocr, { recursive: true });
  fs.copyFileSync(path.resolve('node_modules/tesseract.js/dist/worker.min.js'), path.join(ocr, 'worker.min.js'));
  for (const f of fs.readdirSync(core)) if (/-lstm\.wasm\.js$/.test(f)) fs.copyFileSync(path.join(core, f), path.join(ocr, f));
  fs.copyFileSync(path.resolve('node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz'), path.join(ocr, 'eng.traineddata.gz'));
  for (const f of ['sw.js', 'offline.html']) fs.rmSync(path.join(out, f), { force: true }); // These are about the helper.
  const n = (await buildDefaults(path.resolve('default'), out)).length;
  console.log(`Website built with ${n} public PDF${n === 1 ? '' : 's'} from the default folder.`);
} };

// The version for this PC never uses the browser library, so leave it out.
const noWeb = { name: 'no-web', enforce: 'pre', load(id) { if (/[\\/]src[\\/]web[\\/]client\.js$/.test(id)) return 'export {};'; } };

export default defineConfig({
  plugins: [svelte(), place, pdfData, ...(personal ? [noWeb] : [webData])],
  define: { __PDFJS_DATA__: JSON.stringify(`/pdfjs-${version}/`), __PERSONAL__: JSON.stringify(personal) },
  worker: { format: 'es' },
  optimizeDeps: { exclude: ['@sqlite.org/sqlite-wasm'] },
  build: { outDir, emptyOutDir: true, target: 'es2022', chunkSizeWarningLimit: 900, rollupOptions: { input: personal ? { main: 'index.html', phone: 'phone.html' } : { main: 'index.html' } } },
});
