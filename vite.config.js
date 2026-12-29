import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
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
  fs.rmSync(path.join(out, 'offline.html'), { force: true }); // This is about the helper.
  const n = (await buildDefaults(path.resolve('default'), out)).length;
  // What the website needs to open without a connection. The public PDFs, character maps and text recognition are too large to fetch for everyone.
  const all = fs.readdirSync(out, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => '/' + path.relative(out, path.join(e.parentPath, e.name)).replaceAll('\\', '/')).sort();
  const files = all.filter((f) => f !== '/sw.js' && !/^\/(default|ocr)\/|\/cmaps\//.test(f)), later = all.filter((f) => /^\/ocr\/|\/cmaps\//.test(f));
  const sum = (list) => { const h = createHash('sha256'); for (const f of list) h.update(f).update(fs.readFileSync(path.join(out, f))); return h.digest('hex').slice(0, 16); };
  const list = files.map((f) => JSON.stringify(f === '/index.html' ? '/' : f)).join(', ');
  fs.writeFileSync(path.join(out, 'sw.js'), fs.readFileSync(path.resolve('scripts/web-sw.js'), 'utf8').replace('__VERSION__', 'site-' + sum(files)).replace('__KEPT__', 'used-' + sum(later)).replace('/* FILES */', () => list));
  console.log(`Website built with ${n} public PDF${n === 1 ? '' : 's'} from the default folder.`);
} };

// The version for this PC never uses the browser library, so leave it out.
const noWeb = { name: 'no-web', enforce: 'pre', load(id) { if (/[\\/]src[\\/]web[\\/]client\.js$/.test(id)) return 'export {};'; } };

export default defineConfig({
  plugins: [svelte(), place, pdfData, ...(personal ? [noWeb] : [webData])],
  define: { __PDFJS_DATA__: JSON.stringify(`/pdfjs-${version}/`), __PERSONAL__: JSON.stringify(personal) },
  worker: { format: 'es' },
  optimizeDeps: { exclude: ['@sqlite.org/sqlite-wasm'] },
  build: { outDir, emptyOutDir: true, target: 'es2022', chunkSizeWarningLimit: 900, rollupOptions: { input: { main: 'index.html' } } },
});
