// Where the website reads PDFs from. Each folder in the library has one source. Paths look like "Manuals/Car/Golf.pdf":
// the folder's own path in the library first, because a browser never says where a folder is on the disk.
const isPdf = (name) => /\.pdf$/i.test(name);
export const key = (p) => p.toLowerCase();
export const isInside = (child, parent) => key(child) === key(parent) || key(child).startsWith(key(parent) + '/');
export async function sha256(file) { return [...new Uint8Array(await crypto.subtle.digest('SHA-256', await file.arrayBuffer()))].map((b) => b.toString(16).padStart(2, '0')).join(''); }
const missing = () => Object.assign(new Error('Not found'), { name: 'NotFoundError' });

/** A folder that was chosen once and that the browser remembers. Reading it fails until permission is given again. */
export function handleSource(handle) {
  return {
    handle,
    async reachable() { try { await handle.values().next(); return true; } catch { return false; } },
    async list(unread) {
      const out = [], dirs = [['', handle]];
      while (dirs.length) {
        const [at, dir] = dirs.pop();
        try { for await (const e of dir.values()) { const p = at + e.name; if (e.kind === 'directory') dirs.push([p + '/', e]); else if (isPdf(e.name)) out.push(p); } } catch { unread.push(at.slice(0, -1)); }
      }
      return out;
    },
    /** The handle of a PDF or a folder in it. The folder itself is ''. */
    async at(rel) { const names = rel.split('/').filter(Boolean), last = names.pop(); let dir = handle; for (const n of names) dir = await dir.getDirectoryHandle(n); return !last ? dir : isPdf(last) ? dir.getFileHandle(last).catch(() => dir.getDirectoryHandle(last)) : dir.getDirectoryHandle(last); },
    async file(rel) { return (await this.at(rel)).getFile(); },
  };
}
/** The files of a folder chosen in a browser that can't remember folders. They last until the page is closed. */
export function listSource(files) {
  const byPath = new Map(files.filter((f) => isPdf(f.path)).map((f) => [f.path, f.file]));
  return { reachable: async () => true, list: async () => [...byPath.keys()], file: async (rel) => byPath.get(rel) ?? (() => { throw missing(); })() };
}
/** The public PDFs that came with the website. Their contents were read when the site was built. */
export function defaultSource(entries, base = '/default/') {
  const byPath = new Map(entries.map((e) => [e.path, e])), get = (rel) => byPath.get(rel) ?? (() => { throw missing(); })();
  return {
    byHash: new Map(entries.map((e) => [e.hash, e])),
    reachable: async () => true, list: async () => [...byPath.keys()],
    stat: async (rel) => { const e = get(rel); return { size: e.size, mtimeMs: parseInt(e.hash.slice(0, 12), 16) }; }, // Changes when the contents do.
    hash: async (rel) => get(rel).hash,
    url: (rel) => base + get(rel).path.split('/').map(encodeURIComponent).join('/'),
  };
}
