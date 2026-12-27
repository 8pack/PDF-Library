import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import fs from 'node:fs';
import path from 'node:path';

const pdfjs = path.resolve('node_modules/pdfjs-dist'), { version } = JSON.parse(fs.readFileSync(path.join(pdfjs, 'package.json')));
// PDF.js loads character maps, fonts and image decoders only when a PDF needs them, so they sit beside the page.
const pdfData = { name: 'pdf-data', closeBundle() { for (const d of ['cmaps', 'standard_fonts', 'wasm', 'iccs']) fs.cpSync(path.join(pdfjs, d), path.resolve('dist', 'pdfjs-' + version, d), { recursive: true }); } };

export default defineConfig({
  plugins: [svelte(), pdfData],
  define: { __PDFJS_DATA__: JSON.stringify(`/pdfjs-${version}/`) },
  build: { target: 'es2022', chunkSizeWarningLimit: 900, rollupOptions: { input: { main: 'index.html', phone: 'phone.html' } } },
});
