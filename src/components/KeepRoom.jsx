import { useLayoutEffect, useRef, useState } from 'react';

/**
 * Holder pladsen fri til noget, der stadig hentes, så resten af siden ikke hopper, når det kommer.
 * Højden huskes på telefonen fra sidste gang. Første gang bruges `guess`.
 */
export function KeepRoom({ name, ready, guess = 0, className = '', children }) {
  const key = `pm_plads:${name}`;
  const box = useRef(null);
  const [height] = useState(() => {
    try {
      const saved = Number(localStorage.getItem(key));
      return saved > 0 ? saved : guess;
    } catch {
      return guess;
    }
  });
  useLayoutEffect(() => {
    const now = ready ? box.current?.offsetHeight || 0 : 0;
    if (!now) return;
    try {
      localStorage.setItem(key, String(now));
    } catch {
      /* lageret kan være blokeret */
    }
  });
  if (!ready) return height > 0 ? <div style={{ height, display: 'flex' }} aria-hidden><div className={className} style={{ flex: 1 }} /></div> : null;
  // flow-root: afstanden under det sidste kort tæller med i højden.
  return <div ref={box} style={{ display: 'flow-root' }}>{children}</div>;
}
