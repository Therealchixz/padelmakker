/**
 * Lille kort i toppen af kampdetaljen (H-designet): banens sted med navnet paa en
 * lime naal, og "ca. X km fra dig", naar vi kender spillerens omraade.
 *
 * Stedet findes via banens navn (samme navne som i bane-oversigten). Kender vi ikke
 * banen, returnerer `venueCoordsByName` (lib/venueCoords.js) null, og toppen viser banen set oppefra i stedet.
 *
 * En liga spilles ikke på én bestemt bane. Der er `area` sat, og kortet viser landsdelen med
 * navnet midt på, uden nål og afstand, fordi det ikke er et præcist sted.
 */
import { haversineKm, parseGeoCoords, formatApproxKm } from '../../lib/geoDistance';
import { PmMap, addPin, setPinSpaces } from '../PmMap';

function namePin(name, area) {
  const el = document.createElement('span');
  el.className = 'pm-kd-map-pin';
  const head = document.createElement('span');
  head.className = 'pm-kd-map-pin-head';
  head.textContent = name;
  el.append(head);
  if (!area) {
    for (const part of ['stem', 'dot']) {
      const line = document.createElement('span');
      line.className = `pm-kd-map-pin-${part}`;
      el.append(line);
    }
  }
  return el;
}

const STRIP_PX = 60;

/** En stribe på tværs af kortet, hvor der ikke må stå bynavne: der ligger mærker og tekst ovenpå. */
function strip(map, width, y, height) {
  return Array.from({ length: Math.ceil(width / STRIP_PX) }, (_, i) => {
    const { lat, lng } = map.unproject([(i + 0.5) * STRIP_PX, y]);
    return { lat, lng, width: STRIP_PX, height };
  });
}

/**
 * @param {{ venue: string, coords: { latitude: number, longitude: number }, me?: { latitude?: unknown, longitude?: unknown } | null, zoom?: number, area?: boolean, onFail?: () => void }} props
 */
export function VenueHeroMap({ venue, coords, me = null, zoom = 13, area = false, onFail = undefined }) {
  const myCoords = area ? null : parseGeoCoords(me?.latitude, me?.longitude);
  const km = myCoords ? haversineKm(myCoords.latitude, myCoords.longitude, coords.latitude, coords.longitude) : null;
  const kmLabel = km != null ? formatApproxKm(km) : null;
  const { latitude: lat, longitude: lng } = coords;
  const name = String(venue || '').trim();

  return (
    <>
      {/* Kortet er et billede af stedet, ikke noget man skal trække rundt i (det ville tage fat
          i siden, når man ruller). "Vis på kort" åbner det rigtige kort. */}
      <PmMap
        key={`${name}|${area}`}
        className="pm-kd-hero-map"
        lat={lat}
        lng={lng}
        zoom={zoom}
        still
        label={kmLabel ? `Kort: ${venue}, ca. ${kmLabel} fra dig` : `Kort: ${venue}`}
        onReady={(view) => {
          const el = namePin(name, area);
          const anchor = area ? 'center' : 'bottom';
          addPin(view, { lat, lng, el, anchor });
          const pin = { lat, lng, anchor, width: Math.max(40, el.offsetWidth), height: Math.max(20, el.offsetHeight) };
          // Naalen staar i den nederste del, saa navnet ikke ligger under maerkerne i toppen.
          const place = () => {
            const { clientWidth: w, clientHeight: h } = view.map.getContainer();
            view.map.jumpTo({ center: [lng, lat], zoom, padding: { top: area ? 0 : h * 0.4, bottom: 0, left: 0, right: 0 } });
            setPinSpaces(view, [pin, ...strip(view.map, w, 22, 44), ...strip(view.map, w, h - 30, 60)]);
          };
          place();
          view.map.on('resize', place);
        }}
        onFail={onFail}
      />
      {kmLabel ? <span className="pm-kd-hero-km">Ca. {kmLabel} fra dig</span> : null}
    </>
  );
}
