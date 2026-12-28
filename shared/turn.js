// How pages are turned. turned: { page: degrees clockwise }, where page 0 is the whole PDF and the other pages add their own to it.
const whole = (a) => ((a % 360) + 360) % 360;
/** How far a page is turned from how the PDF has it: 0, 90, 180 or 270. */
export const angleOf = (turned, page) => whole((turned?.[0] ?? 0) + (turned?.[page] ?? 0));
/** turned after one more change: { page, by } turns that page, or the whole PDF for page 0, and { reset: true } puts everything back. */
export function rotated(turned, { page, by, reset } = {}) {
  if (reset) return {};
  const next = { ...turned };
  if (!Number.isInteger(page) || page < 0 || !Number.isInteger(by) || by % 90) return next;
  next[page] = whole((next[page] ?? 0) + by);
  if (!next[page]) delete next[page];
  return next;
}
