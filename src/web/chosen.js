// Turns what browsers without a folder window of their own hand over (Safari and Firefox) into { name, files: [{ path, file }] }.
const isPdf = (name) => /\.pdf$/i.test(name);

/** From a folder chosen with a file input. Null when nothing was chosen. */
export function fromInput(list) {
  if (!list.length) return null;
  const at = (f) => f.webkitRelativePath || f.name, top = list.find((f) => f.webkitRelativePath)?.webkitRelativePath.split('/')[0];
  return { name: top || 'Folder', files: list.filter((f) => isPdf(f.name)).map((f) => ({ path: at(f).split('/').slice(1).join('/') || f.name, file: f })) };
}
/** Whether a chosen folder is the one being connected again. A second folder of the same name has a number after it in the library. */
export const sameFolder = (f, name) => [f.name, f.path, f.path.replace(/ \(\d+\)$/, '')].some((n) => n.toLowerCase() === name.toLowerCase());
/** From a folder dropped on the page, as a FileSystemDirectoryEntry. What can't be read is left out. */
export async function fromEntry(root) {
  const files = [], dirs = [['', root]], call = (o, fn) => new Promise((resolve, reject) => o[fn](resolve, reject));
  while (dirs.length) {
    const [at, dir] = dirs.pop(), reader = dir.createReader();
    for (;;) { // Each call gives only some of them, and none at the end.
      const some = await call(reader, 'readEntries').catch(() => []);
      if (!some.length) break;
      for (const e of some) {
        if (e.isDirectory) dirs.push([at + e.name + '/', e]);
        else if (isPdf(e.name)) { const file = await call(e, 'file').catch(() => null); if (file) files.push({ path: at + e.name, file }); }
      }
    }
  }
  return { name: root.name, files };
}
