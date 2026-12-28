// The list grouped by folder: each folder in the library, with its subfolders indented below it.
const names = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
const plain = (p) => (p ?? '').replace(/\\/g, '/').replace(/\/+$/, ''), low = (s) => s.toLowerCase();
const under = (path, root) => low(path).startsWith(low(root) + '/');

/**
 * Returns the headings in order: { key, id, title, path, line, depth, items }, id being the folder's own where it was added to the library
 * and line the folders its title names. A subfolder that was added to the library itself has its
 * own place in the list, so where it would have been there is { key, to, title, depth, items: [] } instead, `to` being that folder's id.
 * A PDF without a path goes straight under its folder.
 * folders[].within ({ id, path }) names the folder around it where paths can't tell, as on the website. prefer: a folder to show a
 * PDF under when it has copies in several. Subfolders that hold nothing but one other subfolder share its heading: "Car > Golf".
 */
export function groupByFolder(list, folders, prefer) {
  const all = folders.map((f) => ({ ...f, root: plain(f.path) })), byId = new Map(all.map((f) => [f.id, f]));
  const holder = (path, not) => all.filter((f) => f !== not && under(path, f.root)).sort((a, b) => b.root.length - a.root.length)[0];
  /** The folder in the library around another, and the names of the subfolders between them. */
  const around = new Map(all.map((f) => {
    const p = f.within ? byId.get(f.within.id) : holder(f.root, f);
    return [f, p && { p, dirs: (f.within ? f.within.path : f.root.slice(p.root.length + 1)).split('/').slice(0, -1), rel: f.within?.path }];
  }));
  function locate(path) {
    const at = plain(path);
    let f = holder(at), rel = f && at.slice(f.root.length + 1);
    for (let next = f; next;) { // On the website a folder's list also holds the files of an added subfolder.
      next = all.find((c) => c.within?.id === f.id && under(rel, c.within.path));
      if (next) { rel = rel.slice(next.within.path.length + 1); f = next; }
    }
    return f && { f, dirs: rel.split('/').slice(0, -1) };
  }
  const tops = new Map(), node = (title, path) => ({ title, path, items: [], subs: new Map(), links: [] });
  const top = (f) => { if (!tops.has(f)) tops.set(f, { ...node(f.name, f.root), id: f.id }); return tops.get(f); };
  const walk = (f, dirs) => dirs.reduce((n, d) => { if (!n.subs.has(low(d))) n.subs.set(low(d), node(d, n.path + '/' + d)); return n.subs.get(low(d)); }, top(f));
  for (const m of list) {
    const spots = [m.path, ...(m.copies ?? [])].map(locate).filter(Boolean), s = spots.find((x) => x.f.id === prefer) ?? spots[0] ?? { f: byId.get(m.folderId), dirs: [] };
    if (s.f) walk(s.f, s.dirs).items.push(m);
  }
  // Only folders that are in the list get a button. One added below can bring in the folder around it.
  for (const f of [...tops.keys()]) for (let c = f, a; (a = around.get(c)); c = a.p) {
    const n = walk(a.p, a.dirs);
    if (!n.links.includes(c)) n.links.push(c);
  }
  const out = [], sort = (a, b) => names.compare(a.title, b.title);
  function put(n, key, depth) {
    let title = n.title;
    const line = [n];
    while (depth && !n.items.length && !n.links.length && n.subs.size === 1) { // Nothing here but one subfolder: both go on one line.
      [n] = n.subs.values(); key += '/' + low(n.title); title += ' > ' + n.title; line.push(n);
    }
    out.push({ key: `${key}|${low(n.path)}`, id: depth ? undefined : n.id, title, path: n.path, line: line.map((x) => ({ title: x.title, path: x.path })), depth, items: n.items });
    for (const x of [...n.subs.values(), ...n.links.map((f) => ({ title: f.name, to: f.id }))].sort(sort)) {
      if (x.to !== undefined) out.push({ key: `${key}>${x.to}`, title: x.title, to: x.to, depth: depth + 1, items: [] });
      else put(x, `${key}/${low(x.title)}`, depth + 1);
    }
  }
  const rank = (f) => (f.kind === 'default' ? 0 : f.kind === 'inbox' ? 2 : 1);
  for (const [f, n] of [...tops].sort(([a], [b]) => rank(a) - rank(b) || names.compare(a.name, b.name))) put(n, 'folder-' + f.id, 0);
  return out;
}
/** The same headings as a tree: each has the ones below it in subs. */
export function nest(groups) {
  const out = [], around = [], depth = (g) => g.depth ?? 0;
  for (const g of groups) {
    while (around.length && depth(around.at(-1)) >= depth(g)) around.pop();
    const n = { ...g, subs: [] };
    (around.at(-1)?.subs ?? out).push(n);
    if (g.to === undefined) around.push(n);
  }
  return out;
}
/** The PDFs that can be seen, in order. closed: the keys of the headings that are folded away, with all that is below them. */
export const visible = (tree, closed) => tree.flatMap((g) => (closed.has(g.key) ? [] : [...g.items, ...visible(g.subs, closed)]));
