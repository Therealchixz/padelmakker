import { useState, useEffect, useRef } from 'react';
import { Link, useLocation } from 'react-router-dom';

const STORAGE_KEY = 'pm_cookie_notice_v1';
// Højden deles som CSS-variabel, så fuldskærmsvinduer (fx Velkommen) kan holde
// deres nederste knap fri af baren.
const HEIGHT_VAR = '--pm-cookie-bar-h';

export function CookieNoticeBar() {
  const [visible, setVisible] = useState(false);
  // Paa forsiden venter linjen, til man ruller: den skal ikke ligge over "Opret gratis profil"
  // i foerste skaermbillede (paa de mindste telefoner ligger knappen helt nede).
  const { pathname } = useLocation();
  const [scrolled, setScrolled] = useState(() => typeof window !== 'undefined' && window.scrollY > 40);
  const barRef = useRef(null);

  useEffect(() => {
    if (scrolled || pathname !== '/' || typeof window === 'undefined') return undefined;
    const onScroll = () => {
      if (window.scrollY > 40) setScrolled(true);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [scrolled, pathname]);

  useEffect(() => {
    try {
      if (typeof window === 'undefined') return;
      if (window.localStorage.getItem(STORAGE_KEY) === '1') return;
      setVisible(true);
    } catch {
      setVisible(true);
    }
  }, []);

  const show = visible && (pathname !== '/' || scrolled);

  useEffect(() => {
    const el = barRef.current;
    if (!show || !el || typeof document === 'undefined') return undefined;
    const root = document.documentElement;
    const update = () => root.style.setProperty(HEIGHT_VAR, `${Math.ceil(el.getBoundingClientRect().height)}px`);
    update();
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(update) : null;
    ro?.observe(el);
    return () => {
      ro?.disconnect();
      root.style.removeProperty(HEIGHT_VAR);
    };
  }, [show]);

  const dismiss = () => {
    try {
      window.localStorage.setItem(STORAGE_KEY, '1');
    } catch {
      /* ignore */
    }
    setVisible(false);
  };

  if (!show) return null;

  // Smal linje nederst (impeccable-gennemgang 9. nov. 2026): den gamle boks fyldte en fjerdedel
  // af telefonskærmen og dækkede "Opret gratis profil" ved første besøg.
  return (
    <div ref={barRef} role="region" aria-label="Information om cookies" className="pm-cookie">
      <div>
        <p>Kun nødvendige cookies</p>
        <Link to="/cookies">Læs mere</Link>
        <button type="button" onClick={dismiss}>Forstået</button>
      </div>
    </div>
  );
}
