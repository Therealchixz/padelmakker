/**
 * Appens kort. Alle kort (Makkere, kampsiderne og Baner) er det her, så de ser ens ud
 * (ejeren 24. dec. 2026, forslag "A"). Farverne står i `lib/mapStyle.js`.
 *
 * `onReady` får kortet, når det er klar, og sætter mærker på med `addPin` og `setPinSpaces`.
 * Den må give en oprydning tilbage. Kan telefonen ikke tegne kortet, kaldes `onFail`, og siden
 * viser noget andet i stedet.
 */
import { useEffect, useRef } from 'react';
import { afterPageSlide, currentTheme, loadMapLibrary } from '../lib/mapLibrary';
import { NO_PINS, PIN_SOURCE, mapStyle } from '../lib/mapStyle';
import '../styles/kort.css';

const TEXTS = {
  'Map.Title': 'Kort',
  'Marker.Title': 'Mærke på kortet',
  'NavigationControl.ZoomIn': 'Zoom ind',
  'NavigationControl.ZoomOut': 'Zoom ud',
  'Popup.Close': 'Luk',
};

/** Kommer kortets data ikke, vises det tomme kort med mærkerne alligevel. */
const SHOW_ANYWAY_MS = 2500;
/** Flytter fingeren sig mere, var det kortet, man trak i, og ikke et tryk på mærket. */
const TAP_SLOP_PX = 8;

/** Venter, til kortet er ved at komme til syne, så siden er hurtig at åbne. */
function nearScreen(el) {
  if (typeof IntersectionObserver === 'undefined') return Promise.resolve();
  return new Promise((resolve) => {
    const io = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      io.disconnect();
      resolve(undefined);
    }, { rootMargin: '300px' });
    io.observe(el);
  });
}

/** Et mærke på kortet. `el` er selve mærket; pladsen omkring det flyttes af kortet. */
export function addPin({ ml, map }, { lat, lng, el, anchor = 'center', onTap = undefined, level = 0 }) {
  const slot = document.createElement('div');
  slot.className = 'pm-map-slot';
  slot.style.zIndex = String(level);
  slot.append(el);
  if (onTap) {
    let from = null;
    slot.addEventListener('pointerdown', (e) => { from = { x: e.clientX, y: e.clientY }; });
    slot.addEventListener('click', (e) => {
      e.stopPropagation();
      if (from && Math.hypot(e.clientX - from.x, e.clientY - from.y) > TAP_SLOP_PX) return;
      onTap();
    });
  } else {
    slot.classList.add('pm-map-slot--still');
  }
  const marker = new ml.Marker({ element: slot, anchor }).setLngLat([lng, lat]).addTo(map);
  return () => marker.remove();
}

const spaceId = (width, height) => `plads-${width}x${height}`;

/**
 * Fortæller kortet, hvor mærkerne står, og hvor meget de fylder, så byernes navne rykker sig for
 * dem. Hvert mærke får et usynligt billede på samme størrelse.
 */
export function setPinSpaces(view, spaces) {
  for (const { width, height } of spaces) {
    const id = spaceId(width, height);
    if (!view.map.hasImage(id)) view.map.addImage(id, { width, height, data: new Uint8Array(width * height * 4) });
  }
  view.pins = {
    type: 'FeatureCollection',
    features: spaces.map(({ lat, lng, width, height, anchor = 'center' }) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [lng, lat] },
      properties: { space: spaceId(width, height), anchor },
    })),
  };
  view.map.getSource(PIN_SOURCE)?.setData(view.pins);
}

/**
 * @param {{
 *   lat: number, lng: number, zoom: number, label: string, className?: string,
 *   still?: boolean, lazy?: boolean, zoomButtons?: '' | 'altid' | 'mus',
 *   onReady?: (view: { ml: any, map: any, pins: object }) => void | (() => void),
 *   onFail?: () => void, children?: import('react').ReactNode,
 * }} props
 */
export function PmMap({ lat, lng, zoom, label, className = '', still = false, lazy = false, zoomButtons = '', onReady, onFail, children }) {
  const stageRef = useRef(null);
  const latest = useRef({ onReady, onFail });
  useEffect(() => { latest.current = { onReady, onFail }; });

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return undefined;
    let gone = false;
    let map = null;
    let cleanup = null;
    let themeWatch = null;
    let timer = 0;

    (async () => {
      let ml;
      try {
        if (lazy) await nearScreen(stage);
        if (gone) return;
        [ml] = await Promise.all([loadMapLibrary(), afterPageSlide()]);
        if (gone) return;
        map = new ml.Map({
          container: stage,
          style: mapStyle(currentTheme()),
          center: [lng, lat],
          zoom,
          minZoom: 5,
          maxZoom: 17,
          interactive: !still,
          // Siden skal kunne rulles med musen hen over kortet.
          scrollZoom: false,
          dragRotate: false,
          pitchWithRotate: false,
          touchPitch: false,
          attributionControl: false,
          locale: TEXTS,
        });
      } catch {
        if (!gone) latest.current.onFail?.();
        return;
      }
      const view = { ml, map, pins: NO_PINS };
      map.touchZoomRotate.disableRotation();
      map.keyboard.disableRotation();
      // Uden net mangler et stykke af kortet. Det er ikke en fejl i appen.
      map.on('error', () => {});
      if (zoomButtons) map.addControl(new ml.NavigationControl({ showCompass: false }), 'top-right');

      const show = () => {
        window.clearTimeout(timer);
        stage.classList.add('is-ready');
      };
      timer = window.setTimeout(show, SHOW_ANYWAY_MS);
      map.once('load', show);

      themeWatch = new MutationObserver(() => map.setStyle(mapStyle(currentTheme(), view.pins)));
      themeWatch.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

      map.once('style.load', () => { if (!gone) cleanup = latest.current.onReady?.(view) || null; });
    })();

    return () => {
      gone = true;
      window.clearTimeout(timer);
      themeWatch?.disconnect();
      cleanup?.();
      map?.remove();
      stage.classList.remove('is-ready');
    };
  }, [lat, lng, zoom, still, lazy, zoomButtons]);

  return (
    <div className={`pm-map${zoomButtons === 'mus' ? ' pm-map--mus' : ''} ${className}`.trim()} role={still ? 'img' : 'group'} aria-label={label}>
      <div ref={stageRef} className="pm-map-stage" />
      {children}
      <p className="pm-map-source">
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap</a>
        {' · '}
        <a href="https://openmaptiles.org/" target="_blank" rel="noopener noreferrer">OpenMapTiles</a>
      </p>
    </div>
  );
}
