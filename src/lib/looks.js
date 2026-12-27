export const THEMES = [
  ['system', 'System', 'linear-gradient(90deg,#eef6f3 50%,#13141e 50%)'], ['light', 'Light', '#eef6f3', '#0f766e'], ['dark', 'Dark', '#13141e', '#5d7fd6'], ['cream', 'Cream', '#f4efe4', '#a4471f'],
  ['navy', 'Navy', '#0c0b28', '#7d8cff'], ['amber', 'Amber', '#0d0b07', '#ffb000'], ['forest', 'Forest', '#0f1a14', '#7fc98f'], ['rose', 'Rose', '#fdf0f3', '#a8325a'],
  ['slate', 'Slate', '#2e3440', '#88c0d0'], ['plum', 'Plum', '#1f1023', '#ff8a65'], ['contrast', 'High contrast', '#000', '#ffd400'],
].map(([key, label, a, b]) => ({ key, label, swatch: b ? `linear-gradient(135deg,${a} 55%,${b} 55%)` : a }));
export const SHAPES = [['round', 'Rounded', 5, '', 0], ['square', 'Sharp', 1, '', 1], ['pill', 'Pill', 10, '', 0], ['outline', 'Outline', 0, '3 2', 0]].map(([key, label, rx, dash, shadow]) => ({ key, label, rx, dash, shadow }));
const MATCH = { dark: 'round', navy: 'round', light: 'pill', cream: 'square', amber: 'outline', forest: 'round', rose: 'pill', slate: 'round', plum: 'pill', contrast: 'square' };

const lightQuery = window.matchMedia('(prefers-color-scheme: light)');
export const seenTheme = (theme) => (MATCH[theme] ? theme : lightQuery.matches ? 'light' : 'dark');
export const seenShape = (theme, border) => (SHAPES.some((s) => s.key === border) ? border : MATCH[seenTheme(theme)]);
let last = ['system', 'auto'];
export function applyLook(theme = 'system', border = 'auto') {
  last = [theme, border];
  const el = document.documentElement;
  el.dataset.look = seenTheme(theme); el.dataset.shape = seenShape(theme, border);
  try { localStorage.setItem('ml-look', JSON.stringify(last)); } catch {}
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', getComputedStyle(el).getPropertyValue('--panel').trim());
}
/** Uses the look from last time straight away, so the page doesn't flash in the wrong colours. */
export function applySavedLook() { try { applyLook(...(JSON.parse(localStorage.getItem('ml-look')) ?? [])); } catch { applyLook(); } }
lightQuery.addEventListener('change', () => applyLook(...last));
