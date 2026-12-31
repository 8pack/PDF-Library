// What was marked and written in a PDF, as plain text to copy or save.
/** A PDF's own notes, then its highlights and saved pages in the order of the pages. */
export function asText(m) {
  const on = Map.groupBy([...(m.saved ?? []).map((s) => ({ ...s, saved: true })), ...(m.highlights ?? [])], (x) => x.page), out = [m.name];
  if (m.notes?.trim()) out.push('Notes\n' + m.notes.trim());
  for (const page of [...on.keys()].sort((a, b) => a - b)) {
    const lines = ['Page ' + page];
    for (const x of on.get(page)) {
      if (!x.saved) lines.push(`“${x.text}”`); else lines.push(x.label === 'Page ' + page ? 'Saved page' : 'Saved page: ' + x.label);
      if (x.note?.trim()) lines.push('Note: ' + x.note.trim());
    }
    out.push(lines.join('\n'));
  }
  return out.join('\n\n') + '\n';
}
export async function copyText(text) {
  try { return await navigator.clipboard.writeText(text); } catch {}
  // A page opened by the PC's network address isn't allowed to use the clipboard directly.
  const el = Object.assign(document.createElement('textarea'), { value: text, readOnly: true, style: 'position:fixed;top:0;opacity:0' }), had = document.activeElement;
  document.body.append(el); el.select();
  const ok = document.execCommand('copy');
  el.remove(); had?.focus?.({ preventScroll: true });
  if (!ok) throw new Error('The browser didn’t allow copying.');
}
export function saveText(name, text) {
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([text], { type: 'text/plain' })), download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60e3);
}
