// Exact searching with the three options of an editor's Find: match case, whole word and regular expression.
// Shared by the page, the helper and the website, so that all of them agree on what matches.
export const OPTIONS = ['case', 'word', 'regex'];
export const PLAIN = Object.freeze({ case: false, word: false, regex: false });
export const exact = (how) => !!how && OPTIONS.some((k) => how[k]);
export const howFrom = (params) => Object.fromEntries(OPTIONS.map((k) => [k, params.get(k) === '1']));
export const asQuery = (q, how) => 'q=' + encodeURIComponent(q) + OPTIONS.filter((k) => how?.[k]).map((k) => `&${k}=1`).join('');
export const TOO_SLOW = 'This regular expression takes too long. Try a simpler one.';

const escape = (s) => s.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&');
const WORD = '[\\p{L}\\p{M}\\p{N}_]';
/** A word may not go on past either side of the match. A side that is itself a sign, such as the end of "C++", always counts. */
const alone = (s, w) => `(?:(?<!${w})|(?!${w}))(?:${s})(?:(?!${w})|(?<!${w}))`;
/** What to look for as a RegExp. gap: what stands for a space, since a line may end there. Throws an error to show when the expression isn't valid. */
export function pattern(q, how = PLAIN, gap = '\\s+') {
  const flags = how.case ? 'gm' : 'gim';
  if (!how.regex) { const s = q.trim().split(/\s+/).map(escape).join(gap); return new RegExp(how.word ? alone(s, WORD) : s, flags + 'u'); }
  try {
    new RegExp(q, flags); // By itself first, so a stray bracket can't pair up with those added around it.
    try { new RegExp(q, flags + 'u'); return new RegExp(how.word ? alone(q, WORD) : q, flags + 'u'); } catch { return new RegExp(how.word ? alone(q, '\\w') : q, flags); } // Such as "DW\-400", which the strict kind refuses.
  } catch (e) { throw Object.assign(new Error('Not a valid regular expression: ' + e.message.replace(/^.*\/[a-z]*: /s, '')), { status: 400 }); }
}
/** Every match that isn't empty, as [start, length]. */
export function hits(re, text) { const out = []; for (const m of text.matchAll(re)) if (m[0]) out.push([m.index, m[0].length]); return out; }
export function has(re, text) { for (const m of text.matchAll(re)) if (m[0]) return true; return false; }
/** For each text, its first match and how many there are, or null. */
export const look = (re, texts) => texts.map((t) => { const h = hits(re, t); return h.length ? { at: h[0], n: h.length } : null; });
/** A line of text around a match, which is marked with \x01 and \x02. */
export function snippet(text, [i, n]) {
  const a = Math.max(0, i - 50), end = i + Math.min(n, 200), b = Math.min(text.length, end + 80);
  return ((a ? '…' : '') + text.slice(a, i) + '\x01' + text.slice(i, end) + '\x02' + text.slice(end, b) + (b < text.length ? '…' : '')).replace(/\s+/g, ' ');
}
