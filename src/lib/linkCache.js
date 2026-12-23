/**
 * Husker et billedlink, så længe det virker, så billeder ikke hentes igen, hver gang man åbner
 * kampen. Et link droppes fem minutter før, det udløber.
 */
const MARGIN_MS = 5 * 60 * 1000;

export function createLinkCache(lifetimeMs, now = () => Date.now()) {
  const byPath = new Map();
  return {
    get(path) {
      const hit = byPath.get(path);
      if (!hit) return null;
      if (now() >= hit.until) {
        byPath.delete(path);
        return null;
      }
      return hit.url;
    },
    set(path, url) {
      byPath.set(path, { url, until: now() + lifetimeMs - MARGIN_MS });
    },
    drop(path) {
      byPath.delete(path);
    },
  };
}
