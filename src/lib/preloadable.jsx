import { lazy, useState } from 'react';
import { loadVisibly, quietly } from './quietPreload.js';

/**
 * Som React.lazy, men siden kan hentes på forhånd, og er den først hentet, tegnes den med
 * det samme. React.lazy viser ellers altid sin "Indlæser…" et øjeblik, også når koden
 * allerede ligger klar, og det ses som et blink.
 */
export function preloadable(load, pick) {
  let Ready = null;
  let pending = null;

  const fetchCode = () => {
    if (!pending) {
      pending = load()
        .then((m) => { Ready = pick(m); return Ready; })
        .catch((err) => { pending = null; throw err; }); // prøv igen næste gang
    }
    return pending;
  };
  const Lazy = lazy(() => loadVisibly(fetchCode).then((C) => ({ default: C })));

  function Preloadable(props) {
    // Valget låses for denne visning, så siden ikke bygges om, mens den er åben.
    const [Chosen] = useState(() => Ready || Lazy);
    return <Chosen {...props} />;
  }
  /** Henter koden stille. Fejl er ligegyldige her; siden prøver selv igen, når den åbnes. */
  Preloadable.preload = () => quietly(fetchCode);
  return Preloadable;
}
