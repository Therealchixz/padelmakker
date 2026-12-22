/**
 * Ledige tider hos ét center: én fælles vej for Halbooking, MATCHi og Bookli.
 * Bruges af Baner i appen og af de offentlige banesider.
 */
import {
  bookliSlotsUrl,
  copenhagenDateYmd,
  halbookingOpenUrl,
  halbookingOpenVenueUrl,
  halbookingSlotsUrl,
  matchiFacilityDeepUrl,
  matchiSlotsUrl,
  memberlinkBookingUrlWithDate,
} from './banerVenues.js';
import { copenhagenNowMinutes, slotTimeMinutes } from './banerPastSlots.js';

/** Centre, hvor vi kan hente ledige tider. Resten har kun et link til bookingen. */
const KINDS_WITH_TIMES = new Set(['halbooking', 'matchi', 'bookli']);

export function venueShowsTimes(venue) {
  return KINDS_WITH_TIMES.has(venue?.kind);
}

/** "Padel Nord (MATCHi)" → "Padel Nord": bookingsystemets navn siger ikke en spiller noget. */
export function venueDisplayName(venue) {
  return String(venue?.title || '')
    .replace(/\s*\((?:MATCHi|Halbooking|Playtomic|Bookli)\)\s*$/i, '')
    .trim();
}

/** Adressen uden tekniske haler ("Aalborg — se booking-link", "Frederikshavn — matchi.se"). */
export function venueDisplayAddress(venue) {
  return String(venue?.address || '')
    .replace(/\s+—\s+\S.*$/, '')
    .replace(/\s*\(se [^)]*\)\s*$/i, '')
    .trim();
}

export function venueSlotsUrl(venue, dateYmd) {
  if (venue.kind === 'halbooking') return halbookingSlotsUrl(venue.id, dateYmd);
  if (venue.kind === 'matchi') return matchiSlotsUrl(venue.id, dateYmd);
  if (venue.kind === 'bookli') return bookliSlotsUrl(venue.id, dateYmd);
  return null;
}

/** Link til centrets egen booking, helst på den rigtige dag, bane og tid. */
export function venueBookingUrl(venue, dateYmd, slot = null) {
  if (venue.kind === 'halbooking') {
    return slot?.court && slot?.time
      ? halbookingOpenUrl(venue.id, slot.court, slot.time, dateYmd)
      : halbookingOpenVenueUrl(venue.id, dateYmd);
  }
  if (venue.kind === 'matchi') return matchiFacilityDeepUrl(venue, dateYmd);
  if (venue.kind === 'link') return memberlinkBookingUrlWithDate(venue.bookingUrl, dateYmd);
  return venue.bookingUrl;
}

/**
 * Starttider, man reelt kan booke på banen. Kilder, der ved det præcist, sender
 * `starts`; ellers er hver ledig række en starttid.
 */
export function courtStartTimes(court) {
  const times = Array.isArray(court?.starts)
    ? court.starts
    : (court?.slots || []).filter((s) => s.status === 'free').map((s) => s.time);
  return [...new Set(times)].sort();
}

/** Fjern tider, der allerede er passeret, når det er i dag. */
export function upcomingTimes(times, dateYmd, { today = copenhagenDateYmd(), nowMinutes = copenhagenNowMinutes() } = {}) {
  if (dateYmd !== today) return times;
  return times.filter((t) => {
    const min = slotTimeMinutes(t);
    return !Number.isFinite(min) || min >= nowMinutes;
  });
}

/** Singlebaner er for to. De tæller ikke med, når fire skal finde en bane. */
export function isSingleCourt(court) {
  return /single/i.test(`${court?.label || ''} ${court?.name || ''}`);
}

/**
 * Tider på tværs af baner: "18:30 · 3 baner". Man vælger tid, ikke bane.
 * `court` er den første ledige bane, som booking-linket åbner på.
 */
export function venueTimeSummary(courts) {
  const byTime = new Map();
  for (const c of (courts || []).filter((x) => !isSingleCourt(x))) {
    for (const t of c.times) {
      const row = byTime.get(t) || { time: t, courts: 0, court: c.name };
      row.courts += 1;
      byTime.set(t, row);
    }
  }
  return [...byTime.values()].sort((a, b) => a.time.localeCompare(b.time));
}

export const VENUE_NOTICE_TEXT = {
  members_only: 'Her kan kun medlemmer booke. Log ind på centrets egen side for at se tiderne.',
  no_slots: 'Der er ingen tider den dag. Mange udendørs baner holder lukket om vinteren.',
};

export const VENUE_ERROR_TEXT = 'Vi kan ikke hente tiderne lige nu. Se dem på centrets egen side.';

/** Svaret fra vores API → det, siden viser. */
export function normalizeVenueSlots(data, dateYmd, clock) {
  const date = data?.scheduleDate || data?.date || dateYmd;
  const courts = (data?.courts || []).map((c, i) => ({
    key: String(c.id || c.headerName || c.name || i),
    name: String(c.name || 'Bane').trim(),
    label: String(c.headerName || c.name || 'Bane').trim(),
    times: upcomingTimes(courtStartTimes(c), date, clock),
  }));
  return { date, courts, notice: data?.notice || null, fetchedAt: data?.fetchedAt || new Date().toISOString() };
}

const CACHE_TTL_MS = 60_000;
const cache = new Map();

/** Hent centrets tider for én dag. Kaster en dansk fejl, brugeren kan forstå. */
export async function fetchVenueSlots(venue, dateYmd, { signal, force = false } = {}) {
  const url = venueSlotsUrl(venue, dateYmd);
  if (!url) return null;
  const hit = cache.get(url);
  if (!force && hit && Date.now() - hit.at < CACHE_TTL_MS) return normalizeVenueSlots(hit.data, dateYmd);

  let res;
  try {
    res = await fetch(url, { credentials: 'omit', signal });
  } catch (e) {
    if (e?.name === 'AbortError') throw e;
    throw new Error('Ingen forbindelse. Tjek dit netværk, og prøv igen.');
  }
  if (res.status === 429) throw new Error('Du har slået mange centre op på kort tid. Vent et minut, og prøv igen.');
  const data = res.ok ? await res.json().catch(() => null) : null;
  if (!data) throw new Error(VENUE_ERROR_TEXT);
  cache.set(url, { at: Date.now(), data });
  return normalizeVenueSlots(data, dateYmd);
}
