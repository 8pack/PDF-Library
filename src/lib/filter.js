import { exact, has, pattern } from '../../shared/find.js';
import { PERSONAL } from './mode.js';

export const inNav = (m, key) => key === 'all' || (key === 'fav' ? m.favourite : key === 'recent' ? m.openedAt > 0 : key === 'warranty' ? !!m.warranty : m.folderIds.includes(key));
/** Whether a PDF shows in a part of the library. def: the Default folder's id. One that is also in another folder always counts as that folder's. */
export function shows(m, key, def, { withDefault, hideDefault }) {
  const only = def !== undefined && m.folderIds.length > 0 && m.folderIds.every((f) => f === def);
  return !(only && (hideDefault || (key === 'all' && !withDefault))) && inNav(m, key);
}
const daysLeft = (m) => (Date.parse(m.warranty + 'T23:59:59') - Date.now()) / 864e5;
export function warranty(m) {
  if (!m.warranty) return '';
  const days = daysLeft(m);
  return days < 0 ? 'Warranty expired' : days <= 60 ? 'Warranty ends soon' : '';
}
/** When the warranty ends or ended, in words. */
export const ends = (m) => `${daysLeft(m) < 0 ? 'Ended' : 'Ends'} ${new Date(m.warranty + 'T12:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}`;
/** The PDFs with a warranty date under what it means today. */
export function byWarranty(list) {
  const by = Map.groupBy(list, (m) => { const d = daysLeft(m); return d < 0 ? 'Expired' : d <= 60 ? 'Ends within 60 days' : d <= 365 ? 'Ends within a year' : 'Ends later'; });
  return ['Ends within 60 days', 'Ends within a year', 'Ends later', 'Expired'].filter((t) => by.has(t)).map((title) => ({ key: 'warranty:' + title, title, items: title === 'Expired' ? by.get(title).toReversed() : by.get(title) }));
}
export const warning = (m) => (m.state === 'offline' ? (PERSONAL ? 'Folder unavailable' : 'Not connected') : m.state === 'missing' ? 'File missing' : m.problem === 'password' ? 'Needs a password' : m.problem ? 'Can’t be read' : warranty(m));
/** How many tags fit on one line of a tile, going by the length of their names. Always at least one. */
export function fitting(tags, width = 205) { let n = 0, used = 0; for (const t of tags) { used += 40 + t.name.length * 6.6; if (n && used > width) break; n++; } return n; }
/** The second line of a tile. */
export const about = (m) => [[m.brand, m.model].filter(Boolean).join(' ') || m.device || m.folder, m.pages && `${m.pages} ${m.pages === 1 ? 'page' : 'pages'}`].filter(Boolean).join(' · ');
const plain = (s) => s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
/** The words of a saved page. Its name only counts when someone chose one, or every search for "page" would find it. */
export const savedText = (s) => [s.label === 'Page ' + s.page ? '' : s.label, s.note].filter(Boolean);
/** What a search looks through besides the pages, one by one. */
export const fields = (m, tags) => [m.name, m.brand, m.model, m.device, m.notes, ...tags.map((t) => t.name), ...(m.saved ?? []).flatMap(savedText), ...(m.highlights ?? []).flatMap((h) => [h.text, h.note])].filter(Boolean);
/** Whether a list of texts has what was searched for. how: the options of shared/find.js. With any of them on, it has to be found as it was typed. */
export const finder = (q, how) => { if (exact(how) && q.trim()) { const re = pattern(q, how); return (texts) => texts.some((f) => has(re, f)); } const words = plain(q).split(/\s+/).filter(Boolean); return (texts) => { if (!words.length) return true; const text = plain(texts.join(' ')); return words.every((w) => text.includes(w)); }; };
export const matcher = (q, how) => { const find = finder(q, how); return (m, tags) => find(fields(m, tags)); };
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
export const sorters = { warranty: (a, b) => (a.warranty < b.warranty ? -1 : a.warranty > b.warranty ? 1 : collator.compare(a.name, b.name)), name: (a, b) => collator.compare(a.name, b.name), added: (a, b) => b.addedAt - a.addedAt || collator.compare(a.name, b.name), recent: (a, b) => b.openedAt - a.openedAt || collator.compare(a.name, b.name) };
/** field: device or brand. */
export function groupBy(list, field) {
  const by = Map.groupBy(list, (m) => m[field].trim());
  return [...by.keys()].sort((a, b) => !a - !b || collator.compare(a, b)).map((k) => ({ title: k || `No ${field} set`, items: by.get(k) }));
}
/** How far a PDF was read, from 0 to 1. One still at its first page wasn't started. */
export const progress = (m) => (m.openedAt && m.pages > 1 && m.lastPage > 1 ? Math.min(1, m.lastPage / m.pages) : 0);
/** Whether there is something left to read. With two pages side by side, the last one seen can be the one before the last. */
export const unfinished = (m) => progress(m) > 0 && m.pages - m.lastPage > (m.pages > 3 ? 1 : 0);
/** The product info of a PDF: field, label and hint. */
export const INFO = [['brand', 'Brand', 'Used by Group by brand'], ['model', 'Model number'], ['device', 'Device', 'Used by Group by device']];
