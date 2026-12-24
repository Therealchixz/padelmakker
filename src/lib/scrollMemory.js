/**
 * Husker, hvor langt man var rullet ned på hver side, så "tilbage" og fanerne lander der,
 * hvor man slap, ligesom i andre apps. Før startede man altid øverst.
 */
const byEntry = new Map(); // et bestemt skridt i historikken (telefonens tilbage)
const byPath = new Map(); // en side (fanerne i bundmenuen)

export function rememberScroll({ key, pathname }, y) {
  const top = Math.max(0, Math.round(Number(y) || 0));
  if (key) byEntry.set(key, top);
  if (pathname) byPath.set(pathname, top);
}

/**
 * Hvor skal siden starte?
 * - Telefonens tilbage (POP): der, hvor man var på det skridt.
 * - Et tryk i bundmenuen eller sidens egen Tilbage (`keepScroll`): der, hvor man slap siden.
 * - Alt andet (et link til noget nyt): øverst.
 */
export function scrollTopFor({ navigationType, key, pathname, keepScroll }) {
  if (navigationType === 'POP') return byEntry.get(key) ?? 0;
  if (keepScroll) return byPath.get(pathname) ?? 0;
  return 0;
}

const CARRY_KEY = 'pm_rul_med';

/** Appen starter forfra for at hente en ny udgave: husk, hvor langt man var rullet ned. */
export function carryScroll(win) {
  try {
    const key = win.history.state?.key || 'default';
    win.sessionStorage.setItem(CARRY_KEY, JSON.stringify({ key, y: Math.round(win.scrollY) }));
  } catch {
    /* så starter siden øverst */
  }
}

/** Den nye udgave er startet: tag stedet med. Køres, før siden vises. */
export function pickUpScroll(win) {
  try {
    const saved = JSON.parse(win.sessionStorage.getItem(CARRY_KEY) || 'null');
    win.sessionStorage.removeItem(CARRY_KEY);
    if (saved?.key) rememberScroll({ key: saved.key }, saved.y);
  } catch {
    /* så starter siden øverst */
  }
}

export function clearScrollMemory() {
  byEntry.clear();
  byPath.clear();
}

/** Er siden ikke høj nok endnu (indholdet er på vej), prøves der igen i højst så længe. */
const WAIT_FOR_CONTENT_MS = 1500;

/**
 * Hopper til `y` med det samme, uden at glide. Rører brugeren skærmen imens, stopper vi,
 * så siden aldrig hopper under fingeren. Giver en oprydning tilbage.
 */
export function jumpToScroll(y) {
  window.scrollTo(0, y);
  if (y <= 0 || window.scrollY >= y - 1 || typeof ResizeObserver === 'undefined') return undefined;
  let timer = 0;
  const stopEvents = ['touchstart', 'wheel', 'keydown', 'pointerdown'];
  const observer = new ResizeObserver(() => {
    window.scrollTo(0, y);
    if (window.scrollY >= y - 1) stop();
  });
  function stop() {
    observer.disconnect();
    window.clearTimeout(timer);
    stopEvents.forEach((name) => window.removeEventListener(name, stop));
  }
  observer.observe(document.body);
  timer = window.setTimeout(stop, WAIT_FOR_CONTENT_MS);
  stopEvents.forEach((name) => window.addEventListener(name, stop, { passive: true }));
  return stop;
}
