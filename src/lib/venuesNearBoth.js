import { BANER_VENUES } from './banerVenues.js';
import { formatApproxKm, haversineKm, parseGeoCoords } from './geoDistance.js';
import { venueDisplayName } from './venueSlots.js';

/** Længere end det er en bane ikke "tæt på". */
const NEAR_KM = 25;
const SHOWN = 2;

/** Vi kender kun midten af byen, så under en kilometer er bare "tæt på". */
const kmText = (km) => (km < 1 ? '' : formatApproxKm(km));

/** "3 km fra dig · 2 km fra Sofie", "3 km fra jer begge" eller "tæt på jer begge". */
function awayText(mine, theirs, name) {
  const a = kmText(mine);
  const b = kmText(theirs);
  if (a === b) return a ? `${a} fra jer begge` : 'Tæt på jer begge';
  return `${a ? `${a} fra` : 'Tæt på'} dig · ${b ? `${b} fra` : 'tæt på'} ${name}`;
}

/**
 * Banerne, der er tættest på to spillere: den, der skal køre længst, skal køre mindst muligt.
 * Tom, når vi ikke ved, hvor en af dem bor, eller når der ingen bane er i nærheden af begge.
 */
export function venuesNearBoth(me, other, otherName, venues = BANER_VENUES) {
  const a = parseGeoCoords(me?.latitude, me?.longitude);
  const b = parseGeoCoords(other?.latitude, other?.longitude);
  if (!a || !b) return [];
  return venues
    .map((venue) => ({
      venue,
      mine: haversineKm(a.latitude, a.longitude, venue.latitude, venue.longitude),
      theirs: haversineKm(b.latitude, b.longitude, venue.latitude, venue.longitude),
    }))
    .filter(({ mine, theirs }) => mine != null && theirs != null && Math.max(mine, theirs) <= NEAR_KM)
    .sort((x, y) => Math.max(x.mine, x.theirs) - Math.max(y.mine, y.theirs) || x.mine + x.theirs - y.mine - y.theirs)
    .slice(0, SHOWN)
    .map(({ venue, mine, theirs }) => ({ id: String(venue.id), name: venueDisplayName(venue), away: awayText(mine, theirs, otherName) }));
}
