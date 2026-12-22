/**
 * Byer med egen side under /baner (fx /baner/aalborg). Koordinaterne er byens
 * midte. En by er med, når der er mindst ét padelcenter inden for 25 km.
 * Bruges også af serveren (padelmakker-server/routes/ledigeBaner.js).
 */
import { haversineKm } from './geoDistance.js';

/** [navn, breddegrad, længdegrad, landsdel] */
const ROWS = [
  ['Aabenraa', 55.0443, 9.4174, 'Sydjylland'],
  ['Aalborg', 57.0467, 9.9359, 'Nordjylland'],
  ['Aarhus', 56.1567, 10.2108, 'Østjylland'],
  ['Aars', 56.804, 9.5143, 'Nordjylland'],
  ['Assens', 55.2702, 9.9008, 'Fyn'],
  ['Ballerup', 55.7317, 12.3633, 'Hovedstaden'],
  ['Billund', 55.7308, 9.1153, 'Sydjylland'],
  ['Bogense', 55.5665, 10.0883, 'Fyn'],
  ['Brønderslev', 57.2702, 9.941, 'Nordjylland'],
  ['Esbjerg', 55.4765, 8.4594, 'Sydjylland'],
  ['Faaborg', 55.0951, 10.2423, 'Fyn'],
  ['Farum', 55.8085, 12.3606, 'Hovedstaden'],
  ['Fredericia', 55.5657, 9.7526, 'Sydjylland'],
  ['Frederikshavn', 57.4407, 10.5366, 'Nordjylland'],
  ['Frederikssund', 55.8396, 12.0689, 'Hovedstaden'],
  ['Grenaa', 56.4158, 10.8784, 'Østjylland'],
  ['Greve', 55.5836, 12.2969, 'Sjælland'],
  ['Haderslev', 55.2533, 9.4898, 'Sydjylland'],
  ['Hadsten', 56.3281, 10.0493, 'Østjylland'],
  ['Helsingør', 56.0361, 12.6136, 'Hovedstaden'],
  ['Herning', 56.1393, 8.9738, 'Vestjylland'],
  ['Hillerød', 55.9279, 12.3008, 'Hovedstaden'],
  ['Hjørring', 57.4642, 9.9823, 'Nordjylland'],
  ['Hobro', 56.6432, 9.7903, 'Nordjylland'],
  ['Holbæk', 55.7175, 11.7128, 'Sjælland'],
  ['Holstebro', 56.3601, 8.6161, 'Vestjylland'],
  ['Horsens', 55.8607, 9.8503, 'Østjylland'],
  ['Hørsholm', 55.8808, 12.5011, 'Hovedstaden'],
  ['Ikast', 56.1386, 9.1577, 'Vestjylland'],
  ['Kolding', 55.4904, 9.4722, 'Sydjylland'],
  ['København', 55.6761, 12.5683, 'Hovedstaden'],
  ['Køge', 55.458, 12.1821, 'Sjælland'],
  ['Lemvig', 56.5486, 8.3102, 'Vestjylland'],
  ['Middelfart', 55.5059, 9.7305, 'Fyn'],
  ['Nakskov', 54.8304, 11.1357, 'Sjælland'],
  ['Nyborg', 55.3127, 10.7896, 'Fyn'],
  ['Nykøbing Falster', 54.7691, 11.8743, 'Sjælland'],
  ['Nykøbing Mors', 56.7953, 8.8528, 'Nordjylland'],
  ['Nykøbing Sjælland', 55.9249, 11.6711, 'Sjælland'],
  ['Næstved', 55.2299, 11.7609, 'Sjælland'],
  ['Odder', 55.9731, 10.153, 'Østjylland'],
  ['Odense', 55.3997, 10.3854, 'Fyn'],
  ['Randers', 56.4607, 10.0364, 'Østjylland'],
  ['Ringkøbing', 56.0901, 8.244, 'Vestjylland'],
  ['Ringsted', 55.4427, 11.7901, 'Sjælland'],
  ['Roskilde', 55.6415, 12.0803, 'Sjælland'],
  ['Rønne', 55.1009, 14.7066, 'Bornholm'],
  ['Silkeborg', 56.1697, 9.5451, 'Østjylland'],
  ['Skagen', 57.7209, 10.5839, 'Nordjylland'],
  ['Skanderborg', 56.0396, 9.927, 'Østjylland'],
  ['Skive', 56.5664, 9.0271, 'Vestjylland'],
  ['Slagelse', 55.4028, 11.3546, 'Sjælland'],
  ['Struer', 56.4912, 8.5838, 'Vestjylland'],
  ['Svendborg', 55.0598, 10.6068, 'Fyn'],
  ['Sønderborg', 54.9138, 9.7922, 'Sydjylland'],
  ['Taastrup', 55.6517, 12.2922, 'Hovedstaden'],
  ['Thisted', 56.9552, 8.6949, 'Nordjylland'],
  ['Tønder', 54.938, 8.864, 'Sydjylland'],
  ['Varde', 55.6211, 8.4807, 'Sydjylland'],
  ['Vejle', 55.7113, 9.5364, 'Sydjylland'],
  ['Viborg', 56.4532, 9.402, 'Vestjylland'],
  ['Vordingborg', 55.008, 11.9106, 'Sjælland'],
];

export function citySlug(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/æ/g, 'ae')
    .replace(/ø/g, 'oe')
    .replace(/å/g, 'aa')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

export const PADEL_CITIES = ROWS.map(([name, lat, lng, region]) => ({ slug: citySlug(name), name, lat, lng, region }));

export const DEFAULT_CITY_SLUG = 'aalborg';
export const CITY_RADIUS_KM = 25;

const BY_SLUG = new Map(PADEL_CITIES.map((c) => [c.slug, c]));

export function cityBySlug(slug) {
  return BY_SLUG.get(String(slug || '').toLowerCase()) || null;
}

export function cityPath(slug) {
  return `/baner/${slug}`;
}

/** Nærmeste by på listen, højst `maxKm` væk. */
export function nearestCity(lat, lng, maxKm = 60) {
  const la = Number(lat);
  const lo = Number(lng);
  if (lat == null || lng == null || lat === '' || lng === '' || !Number.isFinite(la) || !Number.isFinite(lo)) return null;
  let best = null;
  for (const c of PADEL_CITIES) {
    const km = haversineKm(la, lo, c.lat, c.lng);
    if (km <= maxKm && (!best || km < best.km)) best = { city: c, km };
  }
  return best?.city || null;
}

/** De nærmeste andre byer, til "Se også" nederst på bysiden. */
export function neighbourCities(slug, limit = 6) {
  const me = cityBySlug(slug);
  if (!me) return [];
  return PADEL_CITIES
    .filter((c) => c.slug !== me.slug)
    .map((c) => ({ c, km: haversineKm(me.lat, me.lng, c.lat, c.lng) }))
    .sort((a, b) => a.km - b.km)
    .slice(0, limit)
    .map((x) => x.c);
}

/** Centre inden for radius, nærmeste først. `venues` er BANER_VENUES. */
export function venuesNearCity(city, venues, radiusKm = CITY_RADIUS_KM) {
  if (!city) return [];
  return (venues || [])
    .filter((v) => v.latitude != null && v.longitude != null)
    // Centre med kun singlebaner er ikke til fire.
    .filter((v) => !/singleban|\(single/i.test(String(v.title || '')))
    .map((venue) => ({ venue, km: haversineKm(city.lat, city.lng, venue.latitude, venue.longitude) }))
    .filter((x) => x.km <= radiusKm)
    .sort((a, b) => a.km - b.km);
}
