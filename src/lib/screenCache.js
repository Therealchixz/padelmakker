import { useCallback, useState } from 'react';

/**
 * Skærmenes hukommelse. Når man skifter fane, fjernes den gamle side helt, og den nye
 * bygges forfra. Før startede hver side derfor tom, viste "Indlæser…" og hentede alt
 * igen, hver gang man kom tilbage (ejeren 22. dec. 2026: "siden blinker 2 gange eller
 * bare står og venter").
 *
 * Nu husker vi det, siden sidst viste, så længe appen er åben. Siden vises med det
 * samme, og nye tal hentes stille i baggrunden.
 *
 * Nøglen skal indeholde brugerens id, og hukommelsen tømmes ved log ud.
 */
const store = new Map();
const loadedAt = new Map();

/** Er det mere end en halv time siden, er tallene for gamle til at blive vist først. */
export const SCREEN_CACHE_MAX_AGE_MS = 30 * 60 * 1000;

/** Siden har hentet sine tal færdigt og kan vises med det samme næste gang. */
export function markScreenLoaded(screenKey, now = Date.now()) {
  if (screenKey) loadedAt.set(String(screenKey), now);
}

export function isScreenLoaded(screenKey, now = Date.now()) {
  const at = loadedAt.get(String(screenKey));
  return at != null && now - at < SCREEN_CACHE_MAX_AGE_MS;
}

export function clearScreenCache() {
  store.clear();
  loadedAt.clear();
}

export function readScreenValue(key, fallback) {
  if (store.has(key)) return store.get(key);
  return typeof fallback === 'function' ? fallback() : fallback;
}

/** Gemmer den nye værdi og giver den tilbage. `next` kan være en funktion af den gamle. */
export function writeScreenValue(key, next, fallback) {
  const value = typeof next === 'function' ? next(readScreenValue(key, fallback)) : next;
  store.set(key, value);
  return value;
}

/**
 * Som useState, men værdien huskes, når siden forlades. Et svar, der kommer efter man
 * har forladt siden, gemmes også, så den er klar næste gang.
 *
 * @template T
 * @param {string} key
 * @param {T} initial
 * @returns {[T, (next: T | ((prev: T) => T)) => void]}
 */
export function useScreenState(key, initial) {
  const [init] = useState(() => initial);
  const [held, setHeld] = useState(() => ({ key, value: readScreenValue(key, initial) }));
  // Skifter nøglen (fx en anden bruger), vises den nye nøgles værdi, aldrig den gamles.
  let shown = held;
  if (held.key !== key) {
    shown = { key, value: readScreenValue(key, init) };
    setHeld(shown);
  }
  const set = useCallback((next) => {
    const value = writeScreenValue(key, next, init);
    setHeld((prev) => (prev.key === key ? { key, value } : prev));
  }, [key, init]);
  return [shown.value, set];
}
