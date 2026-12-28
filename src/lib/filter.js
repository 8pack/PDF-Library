import { PERSONAL } from './mode.js';

export const inNav = (m, key) => key === 'all' || (key === 'fav' ? m.favourite : key === 'recent' ? m.openedAt > 0 : m.folderIds.includes(key));
/** Whether a PDF shows in a part of the library. def: the Default folder's id. One that is also in another folder always counts as that folder's. */
export function shows(m, key, def, { withDefault, hideDefault }) {
  const only = def !== undefined && m.folderIds.length > 0 && m.folderIds.every((f) => f === def);
  return !(only && (hideDefault || (key === 'all' && !withDefault))) && inNav(m, key);
}
export function warranty(m) {
  if (!m.warranty) return '';
  const days = (Date.parse(m.warranty + 'T23:59:59') - Date.now()) / 864e5;
  return days < 0 ? 'Warranty expired' : days <= 60 ? 'Warranty ends soon' : '';
}
export const warning = (m) => (m.state === 'offline' ? (PERSONAL ? 'Folder unavailable' : 'Not connected') : m.state === 'missing' ? 'File missing' : m.problem === 'password' ? 'Needs a password' : m.problem ? 'Can’t be read' : warranty(m));
/** How many tags fit on one line of a tile, going by the length of their names. Always at least one. */
export function fitting(tags, width = 205) { let n = 0, used = 0; for (const t of tags) { used += 40 + t.name.length * 6.6; if (n && used > width) break; n++; } return n; }
/** The second line of a tile. */
export const about = (m) => [[m.brand, m.model].filter(Boolean).join(' ') || m.device || m.folder, m.pages && `${m.pages} ${m.pages === 1 ? 'page' : 'pages'}`].filter(Boolean).join(' · ');
const plain = (s) => s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
export const matcher = (q) => { const words = plain(q).split(/\s+/).filter(Boolean); return (m, tags) => { if (!words.length) return true; const text = plain([m.name, m.brand, m.model, m.device, m.notes, ...tags.map((t) => t.name)].join(' ')); return words.every((w) => text.includes(w)); }; };
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
export const sorters = { name: (a, b) => collator.compare(a.name, b.name), added: (a, b) => b.addedAt - a.addedAt || collator.compare(a.name, b.name), recent: (a, b) => b.openedAt - a.openedAt || collator.compare(a.name, b.name) };
/** field: device or brand. */
export function groupBy(list, field) {
  const by = Map.groupBy(list, (m) => m[field].trim());
  return [...by.keys()].sort((a, b) => !a - !b || collator.compare(a, b)).map((k) => ({ title: k || `No ${field} set`, items: by.get(k) }));
}
