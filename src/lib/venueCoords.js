/** Et centers placering ud fra navnet på banen (samme navne som i bane-oversigten). */
import { BANER_VENUES } from './banerVenues.js';
import { formatApproxKm, haversineKm, parseGeoCoords } from './geoDistance.js';

/** Samme normalisering som bane-søgningen (små bogstaver, uden accenter), plus trim. */
export function normalizeVenueName(text) {
  return String(text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const VENUE_BY_NAME = (() => {
  const map = new Map();
  for (const v of BANER_VENUES) {
    const coords = parseGeoCoords(v.latitude, v.longitude);
    const key = normalizeVenueName(v.title);
    if (coords && key && !map.has(key)) map.set(key, { coords, approx: !!v.coordsApprox });
  }
  return map;
})();

/** Centrets placering, eller null når banen ikke er i oversigten. */
export function venueCoordsByName(name) {
  const key = normalizeVenueName(name);
  return (key && VENUE_BY_NAME.get(key)?.coords) || null;
}

/**
 * "3 km" fra spilleren til banen, eller '' når vi ikke kender begge steder. Kender vi kun
 * byen og ikke den præcise adresse, står der "ca. 3 km".
 */
export function venueDistanceLabel(name, me) {
  const venue = VENUE_BY_NAME.get(normalizeVenueName(name));
  const mine = parseGeoCoords(me?.latitude, me?.longitude);
  if (!venue || !mine) return '';
  const km = formatApproxKm(haversineKm(mine.latitude, mine.longitude, venue.coords.latitude, venue.coords.longitude));
  return km ? `${venue.approx ? 'ca. ' : ''}${km}` : '';
}
