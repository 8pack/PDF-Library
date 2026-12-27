// Makes small, real PDFs for the tests: text, Japanese text and scans.
import { createRequire } from 'node:module';
const { createCanvas } = createRequire(import.meta.url)('@napi-rs/canvas');

function build(objects) {
  const parts = [Buffer.from('%PDF-1.7\n%\xe2\xe3\xcf\xd3\n', 'latin1')], at = [];
  let n = parts[0].length;
  const push = (b) => { b = Buffer.isBuffer(b) ? b : Buffer.from(b, 'latin1'); parts.push(b); n += b.length; };
  objects.forEach((o, i) => { at.push(n); push(`${i + 1} 0 obj\n`); if (o.stream) { push(`<< ${o.dict ?? ''} /Length ${o.stream.length} >>\nstream\n`); push(o.stream); push('\nendstream'); } else push(o); push('\nendobj\n'); });
  const start = n;
  push(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n` + at.map((a) => String(a).padStart(10, '0') + ' 00000 n \n').join(''));
  push(`trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`);
  return Buffer.concat(parts);
}
const esc = (s) => s.replace(/[\\()]/g, '\\$&');
const hex16 = (s) => [...Buffer.from(s, 'utf16le').swap16()].map((b) => b.toString(16).padStart(2, '0')).join('');

/** pages: an array of strings (lines split by \n), or canvases for scanned pages. outline: [title, page] pairs. */
export function makePdf(pages, { outline = [], cjk = false } = {}) {
  const objs = [null, null, cjk
    ? '<< /Type /Font /Subtype /Type0 /BaseFont /HeiseiKakuGo-W5 /Encoding /UniJIS-UTF16-H /DescendantFonts [4 0 R] >>'
    : '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
  cjk ? '<< /Type /Font /Subtype /CIDFontType0 /BaseFont /HeiseiKakuGo-W5 /CIDSystemInfo << /Registry (Adobe) /Ordering (Japan1) /Supplement 2 >> /FontDescriptor 5 0 R /DW 1000 >>' : 'null',
  cjk ? '<< /Type /FontDescriptor /FontName /HeiseiKakuGo-W5 /Flags 4 /FontBBox [-92 -250 1010 922] /ItalicAngle 0 /Ascent 752 /Descent -221 /CapHeight 737 /StemV 114 >>' : 'null'];
  const kids = [];
  for (const p of pages) {
    const id = objs.length + 1;
    kids.push(id);
    if (typeof p === 'string') {
      const lines = p.split('\n').map((l, i) => `${i ? '0 -24 Td ' : ''}${cjk ? `<${hex16(l)}>` : `(${esc(l)})`} Tj`).join('\n');
      objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${id + 1} 0 R >>`, { stream: Buffer.from(`BT /F1 16 Tf 60 760 Td\n${lines}\nET`, 'latin1') });
    } else {
      objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /I ${id + 2} 0 R >> >> /Contents ${id + 1} 0 R >>`, { stream: Buffer.from('q 595 0 0 842 0 0 cm /I Do Q') },
        { dict: `/Type /XObject /Subtype /Image /Width ${p.width} /Height ${p.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode`, stream: p.toBuffer('image/jpeg', 90) });
    }
  }
  let extra = '';
  if (outline.length) {
    const root = objs.length + 1;
    objs.push(`<< /Type /Outlines /First ${root + 1} 0 R /Last ${root + outline.length} 0 R /Count ${outline.length} >>`);
    outline.forEach(([t, p], i) => objs.push(`<< /Title (${esc(t)}) /Parent ${root} 0 R /Dest [${kids[p - 1]} 0 R /Fit] ${i ? `/Prev ${root + i} 0 R` : ''} ${i < outline.length - 1 ? `/Next ${root + i + 2} 0 R` : ''} >>`));
    extra = `/Outlines ${root} 0 R`;
  }
  objs[0] = `<< /Type /Catalog /Pages 2 0 R ${extra} >>`;
  objs[1] = `<< /Type /Pages /Count ${kids.length} /Kids [${kids.map((k) => k + ' 0 R').join(' ')}] >>`;
  return build(objs);
}
export function scanPage(lines) {
  const c = createCanvas(1240, 1754), g = c.getContext('2d');
  g.fillStyle = '#fbfaf5'; g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = '#222'; g.font = '44px Arial';
  lines.forEach((l, i) => g.fillText(l, 120, 200 + i * 80));
  return c;
}
