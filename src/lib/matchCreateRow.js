/**
 * Fra opret-formularens valg til rækken i matches. Ligger for sig selv uden Supabase-klienten, så den
 * kan testes direkte fra node.
 */
import { buildMatchLevelRange, parseMatchLevelRange } from './matchLevelRange.js';
import { cleanCustomCourtName, courtIdFromVenueSelection, courtNameFromVenueSelection, isMatchVenueCustom, MATCH_VENUE_CUSTOM } from './matchVenueOptions.js';
import { priceNumber } from './opretPris.js';
import { endClock, hasStarted, nextStart } from './opretTid.js';
import { eloRangeToLevelRange, levelRangeForWindow, levelToElo, MATCH_DEFAULT_LEVEL_WINDOW, profilePlaytomicLevel } from './padelLevelUtils.js';

/** Spillerens eget niveau ± 0,5. */
export const myLevelRange = (user) => levelRangeForWindow(profilePlaytomicLevel(user), MATCH_DEFAULT_LEVEL_WINDOW);

/** Alt er udfyldt på forhånd, så man kan trykke sig igennem uden at vælge noget. */
export function newMatchForm(user, now = new Date()) {
  return {
    ...nextStart(now),
    duration: 120,
    where: { has: false, courtId: '', customCourt: '', booked: true },
    level: { way: 'mine', ...myLevelRange(user) },
    matchType: 'open',
    price: '',
    payment: 'mobilepay',
    description: '',
  };
}

/** "Revanche": samme bane og niveau som kampen, I lige har spillet, og en ny tid. */
export function rematchForm(match) {
  // En bane, man selv har skrevet, har et navn, men ikke noget id. Navnet "Padel" er en gammel standard.
  const typed = match.court_id ? '' : cleanCustomCourtName(match.court_name);
  const own = typed.toLowerCase() === 'padel' ? '' : typed;
  const { min, max } = parseMatchLevelRange(match.level_range);
  const level = eloRangeToLevelRange(min, max);
  return {
    where: { has: Boolean(match.court_id || own), courtId: match.court_id || (own ? MATCH_VENUE_CUSTOM : ''), customCourt: own, booked: Boolean(match.court_id || own) },
    ...(level ? { level: { way: 'own', ...level } } : {}),
    description: match.court_name ? `Revanche · ${match.court_name}` : 'Revanche',
  };
}

/** Er dagen og tiden stadig foran os? Formularen kan have stået åben et stykke tid. */
export const timeError = ({ date, time }, now = new Date()) => (hasStarted(date, time, now)
  ? 'Det tidspunkt er allerede gået. Vælg et senere.'
  : '');

/** Har man sagt, at man har en bane, skal den have et navn. */
export function venueError({ has, courtId, customCourt }) {
  if (!has) return '';
  if (!courtId) return 'Vælg, hvor I spiller.';
  return isMatchVenueCustom(courtId) && !cleanCustomCourtName(customCourt) ? 'Skriv navnet på banen.' : '';
}

/** @returns {{ id: string | null, name: string }} banens id, når den findes i databasen, og dens navn. */
export function chosenVenue({ has, courtId, customCourt }, venues) {
  if (!has) return { id: null, name: '' };
  if (isMatchVenueCustom(courtId)) return { id: null, name: cleanCustomCourtName(customCourt) };
  return { id: courtIdFromVenueSelection(courtId, venues), name: courtNameFromVenueSelection(courtId, venues) };
}

export function buildMatchRow({ user, form, venues }) {
  const venue = chosenVenue(form.where, venues);
  const price = priceNumber(form.price);
  return {
    creator_id: user.id,
    court_id: venue.id,
    court_name: venue.name,
    date: form.date,
    time: form.time,
    time_end: endClock(form.time, form.duration),
    level_range: buildMatchLevelRange(levelToElo(form.level.min), levelToElo(form.level.max), form.where.has && form.where.booked, user.elo_rating),
    status: 'open',
    max_players: 4,
    current_players: 0,
    // Vises som tekst i appen; < og > fjernes som i resten af appen (sanitizeText).
    description: form.description.replace(/[<>]/g, '').trim() || null,
    match_type: form.matchType,
    price_per_person: price,
    payment_method: price > 0 ? form.payment : 'free',
  };
}
