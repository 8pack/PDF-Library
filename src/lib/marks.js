// Highlights: from the text that is selected to places on the pages.
export const COLORS = ['yellow', 'green', 'blue', 'pink'];
/** The pages that are drawn right now: their element to { page, layer, vp, flip }, flip telling that lines run up or down in the PDF's own measure. */
export const sheets = new Map();

/** Joins the pieces of each line, so that a line gets one rectangle instead of one for every word. */
export function joinRects(rects, flip = false) {
  const [a, b, c, d] = flip ? [1, 0, 3, 2] : [0, 1, 2, 3], out = [];
  for (const r of rects) {
    const p = out.at(-1), low = p && Math.min(p[d] - p[b], r[d] - r[b]);
    if (p && Math.min(p[d], r[d]) - Math.max(p[b], r[b]) >= low * 0.5 && Math.max(p[a], r[a]) - Math.min(p[c], r[c]) < low * 1.5) for (const [i, f] of [[a, Math.min], [b, Math.min], [c, Math.max], [d, Math.max]]) p[i] = f(p[i], r[i]);
    else out.push([...r]);
  }
  return out;
}
/** What is selected: { parts: [{ page, text, rects }], box } with one part for each page, or null if none of it is on a page. */
export function picked(selection = getSelection()) {
  if (!selection?.rangeCount || selection.isCollapsed) return null;
  const range = selection.getRangeAt(0), parts = [];
  let box = null;
  for (const [el, { page, layer, vp, flip }] of [...sheets].sort((a, b) => a[1].page - b[1].page)) {
    if (!vp || !range.intersectsNode(layer)) continue;
    const at = el.getBoundingClientRect(), walker = document.createTreeWalker(layer, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT), rects = [];
    let text = '';
    while (walker.nextNode()) {
      const n = walker.currentNode;
      if (!range.intersectsNode(n)) continue;
      if (n.nodeName === 'BR') text += ' ';
      if (n.nodeType !== 3) continue;
      const from = n === range.startContainer ? range.startOffset : 0, to = n === range.endContainer ? range.endOffset : n.length;
      if (to <= from) continue;
      text += n.data.slice(from, to);
      const r = new Range(); r.setStart(n, from); r.setEnd(n, to);
      for (const c of r.getClientRects()) {
        if (c.width < 1 || c.height < 1) continue;
        const p = (x, y) => vp.convertToPdfPoint((x - at.left) / at.width * vp.width, (y - at.top) / at.height * vp.height), [x1, y1] = p(c.left, c.top), [x2, y2] = p(c.right, c.bottom);
        rects.push([Math.min(x1, x2), Math.min(y1, y2), Math.max(x1, x2), Math.max(y1, y2)]);
        box = box ? { left: Math.min(box.left, c.left), top: Math.min(box.top, c.top), right: Math.max(box.right, c.right), bottom: Math.max(box.bottom, c.bottom) } : { left: c.left, top: c.top, right: c.right, bottom: c.bottom };
      }
    }
    text = text.replace(/\s+/g, ' ').trim();
    if (text && rects.length) parts.push({ page, text, rects: joinRects(rects, flip) });
  }
  return parts.length ? { parts, box } : null;
}

// The browser has one list of found words for the whole window, which the pages share.
const words = new Map();
export function markFound(el, ranges) {
  if (ranges) words.set(el, ranges); else words.delete(el);
  if (words.size) CSS.highlights.set('find', new Highlight(...[...words.values()].flat())); else CSS.highlights.delete('find');
}
