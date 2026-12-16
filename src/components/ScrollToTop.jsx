import { useLayoutEffect } from 'react';
import { useLocation } from 'react-router-dom';

/**
 * Ruller vinduet til top ved navigation (SPA bevarer ellers scroll mellem sider).
 *
 * Springet sker med det samme og før skærmen tegnes (useLayoutEffect). Før gled siden
 * langsomt op (global `scroll-behavior: smooth`), mens den nye side blev bygget. På iPhone
 * kunne det efterlade Hjem tom, indtil man scrollede (ejeren 16. dec. 2026).
 */
export function ScrollToTop() {
  const { pathname } = useLocation();

  useLayoutEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  return null;
}
