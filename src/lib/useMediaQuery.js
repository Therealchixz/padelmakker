import { useEffect, useState } from 'react';

/**
 * Computerudgaven med to kolonner (ejeren 16. dec. 2026) bruges fra denne bredde.
 * Under den er siderne som på telefonen: én kolonne.
 */
export const DESKTOP_TWO_COLUMN_QUERY = '(min-width: 1024px)';

/** true, når skærmen passer til `query`. Følger med, når vinduet ændrer størrelse. */
export function useMediaQuery(query) {
  const [matches, setMatches] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia(query).matches
      : false,
  );
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined;
    const mq = window.matchMedia(query);
    const onChange = () => setMatches(mq.matches);
    onChange();
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, [query]);
  return matches;
}
