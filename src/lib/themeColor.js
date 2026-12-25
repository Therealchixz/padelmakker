/**
 * Farven paa telefonens statusbjaelke og browserens top (meta theme-color).
 * Skal matche det oeverste paa siden, ellers ser appen ud som en hjemmeside (skill: mobile-native).
 */
export const THEME_COLOR_LIGHT = '#EDF1F8';
export const THEME_COLOR_DARK = '#070F1E';
export const THEME_COLOR_INK = '#0B1B33';

/** @param {string} color */
export function setThemeColor(color) {
  if (typeof document === 'undefined') return;
  let meta = document.querySelector('meta[name="theme-color"]');
  if (!meta) {
    meta = document.createElement('meta');
    meta.setAttribute('name', 'theme-color');
    document.head.appendChild(meta);
  }
  meta.setAttribute('content', color);
}

/** Statusbjaelken efter lys/moerk tilstand, som den er sat paa <html>. */
export function syncThemeColorWithTheme() {
  if (typeof document === 'undefined') return;
  const dark = document.documentElement.getAttribute('data-theme') === 'dark';
  setThemeColor(dark ? THEME_COLOR_DARK : THEME_COLOR_LIGHT);
}

/** Farven, som den ser ud under det sorte bag et vindue eller et ark (`--pm-overlay`), eller bag flere. */
export function dimColor(hex, layers = 1) {
  const parts = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex || '');
  if (!parts) return '';
  const black = hex.toUpperCase() === THEME_COLOR_DARK ? 0.5 : 0.35;
  return `#${parts.slice(1).map((c) => Math.round(parseInt(c, 16) * (1 - black) ** layers).toString(16).padStart(2, '0')).join('')}`;
}

let dimmedBy = 0;
let before = '';
let shown = '';

/**
 * Når et ark gør siden bagved mørk, skal bjælken med klokken følge med. Ellers står der en lys
 * stribe øverst. Giver funktionen, der gør den lys igen.
 */
export function dimStatusBar() {
  const meta = typeof document === 'undefined' ? null : document.querySelector('meta[name="theme-color"]');
  if (!meta) return () => {};
  if (dimmedBy === 0) {
    before = meta.getAttribute('content') || '';
    shown = before;
  }
  // Har siden selv skiftet farve imens (lyst/mørkt), beholder den sin nye.
  const dim = () => {
    if (meta.getAttribute('content') !== shown) return;
    shown = dimmedBy > 0 ? dimColor(before, dimmedBy) || before : before;
    setThemeColor(shown);
  };
  dimmedBy += 1;
  dim();
  let released = false;
  return () => {
    if (released) return;
    released = true;
    dimmedBy -= 1;
    dim();
  };
}
