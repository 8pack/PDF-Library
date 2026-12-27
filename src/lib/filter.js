import { PERSONAL } from './mode.js';

export const inNav = (m, key) => key === 'all' || (key === 'fav' ? m.favourite : key === 'recent' ? m.openedAt > 0 : m.folderIds.includes(key));
export function warranty(m) {
  if (!m.warranty) return '';
  const days = (Date.parse(m.warranty + 'T23:59:59') - Date.now()) / 864e5;
  return days < 0 ? 'Warranty expired' : days <= 60 ? 'Warranty ends soon' : '';
}
export const warning = (m) => (m.state === 'offline' ? (PERSONAL ? 'Drive unplugged' : 'Not connected') : m.state === 'missing' ? 'File missing' : m.problem === 'password' ? 'Needs a password' : m.problem ? 'Can’t be read' : warranty(m));
const plain = (s) => s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
export const matcher = (q) => { const words = plain(q).split(/\s+/).filter(Boolean); return (m, tags) => { if (!words.length) return true; const text = plain([m.name, m.brand, m.model, m.device, m.notes, ...tags.map((t) => t.name)].join(' ')); return words.every((w) => text.includes(w)); }; };
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
export const sorters = { name: (a, b) => collator.compare(a.name, b.name), added: (a, b) => b.addedAt - a.addedAt || collator.compare(a.name, b.name), recent: (a, b) => b.openedAt - a.openedAt || collator.compare(a.name, b.name) };
/** field: device or brand. */
export function groupBy(list, field) {
  const by = Map.groupBy(list, (m) => m[field].trim());
  return [...by.keys()].sort((a, b) => !a - !b || collator.compare(a, b)).map((k) => ({ title: k || `No ${field} set`, items: by.get(k) }));
}
