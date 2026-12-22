import { useEffect, useLayoutEffect, useRef } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';
import { jumpToScroll, rememberScroll, scrollTopFor } from '../lib/scrollMemory.js';

/**
 * Sætter siden det rigtige sted ved navigation (SPA bevarer ellers rulningen mellem sider):
 * øverst på en ny side, og der, hvor man slap, når man går tilbage (se scrollMemory.js).
 *
 * Springet sker med det samme og før skærmen tegnes (useLayoutEffect). Før gled siden
 * langsomt op (global `scroll-behavior: smooth`), mens den nye side blev bygget. På iPhone
 * kunne det efterlade Hjem tom, indtil man scrollede (ejeren 16. dec. 2026).
 */
export function ScrollToTop() {
  const location = useLocation();
  const navigationType = useNavigationType();
  const { key, pathname } = location;
  const keepScroll = location.state?.keepScroll === true;
  const hereRef = useRef({ key, pathname });

  useEffect(() => {
    // Browserens egen gæt på rulning kommer for tidligt i en app og giver et ekstra hop.
    if ('scrollRestoration' in window.history) window.history.scrollRestoration = 'manual';
    const onScroll = () => rememberScroll(hereRef.current, window.scrollY);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useLayoutEffect(() => {
    hereRef.current = { key, pathname };
  }, [key, pathname]);

  useLayoutEffect(
    () => jumpToScroll(scrollTopFor({ navigationType, key, pathname, keepScroll })),
    // Kun når siden skifter. Et nyt filter eller en ny markering i adressen flytter ikke siden.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pathname],
  );

  return null;
}
