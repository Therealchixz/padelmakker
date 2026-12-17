/**
 * "Hvornår kan du spille?" spørges kun i profilen (ejeren 16. dec. 2026). Før stod
 * spørgsmålet tre steder: Rediger profil, Makkerfilter og Kampfilter, og svarene kunne
 * være forskellige. Nu bruger filtrene profilens svar.
 *
 * Databasen læser stadig tider og dage fra filtrene (makker_search_prefs og
 * match_search_prefs), så de holdes ens med profilen:
 *  - når profilen gemmes (Rediger profil), og
 *  - én gang, når appen åbnes, for profiler fra før ændringen.
 *
 * Har profilen intet svar endnu, bruges et tidligere valg fra makker- eller kampfiltret,
 * så ingen mister det, de har valgt.
 */
import { AVAILABILITY, DAYS_OF_WEEK, availabilityLabel } from './platformConstants.js';
import { normalizeStringArrayField } from './profileUtils.js';

const DAY_KEYS = DAYS_OF_WEEK.map((d) => d.key);
const SLOT_SET = new Set(AVAILABILITY);
const FLEXIBLE = 'Flexibel';

/** Kun kendte tidsrum ("Aftener", "Weekender", "Flexibel" …). */
export function cleanSlots(value) {
  return normalizeStringArrayField(value).filter((x) => SLOT_SET.has(x));
}

/** Kun kendte dage ("mon" … "sun"). */
export function cleanDays(value) {
  return normalizeStringArrayField(value).filter((x) => DAY_KEYS.includes(x));
}

/** Filtrets form: "Fleksibel" eller intet valg betyder alle tidsrum (tom liste). */
export function slotsForFilter(slots) {
  const s = cleanSlots(slots);
  return !s.length || s.includes(FLEXIBLE) ? [] : s;
}

function rawPrefs(value) {
  if (typeof value === 'string' && value.trim()) {
    try {
      const parsed = JSON.parse(value);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }
  return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
}

function sameSet(a, b) {
  if (a.length !== b.length) return false;
  const s = new Set(a);
  return b.every((x) => s.has(x));
}

/** Svaret på "Hvornår kan du spille?": profilens, ellers et tidligere valg i et filter. */
export function resolveSharedAvailability(user) {
  const ownSlots = cleanSlots(user?.availability);
  const ownDays = cleanDays(user?.available_days);
  const makker = rawPrefs(user?.makker_search_prefs) || {};
  const kamp = rawPrefs(user?.match_search_prefs) || {};
  const pick = (own, first, second) => (own.length ? own : first.length ? first : second);
  return {
    availability: pick(ownSlots, cleanSlots(makker.availability), cleanSlots(kamp.availability)),
    days: pick(ownDays, cleanDays(makker.days), cleanDays(kamp.days)),
  };
}

/**
 * Ændringer, der gør profil, makkerfilter og kampfilter ens. null hvis de allerede er det.
 * `override` er de nye svar fra Rediger profil (så et bevidst tomt svar også gælder filtrene).
 */
export function buildSharedAvailabilityPatch(user, override = null) {
  if (!user) return null;
  const { availability, days } = override
    ? { availability: cleanSlots(override.availability), days: cleanDays(override.days) }
    : resolveSharedAvailability(user);
  const patch = {};
  if (!sameSet(cleanSlots(user.availability), availability)) patch.availability = availability;
  if (!sameSet(cleanDays(user.available_days), days)) patch.available_days = days;
  const filterSlots = slotsForFilter(availability);
  for (const col of ['makker_search_prefs', 'match_search_prefs']) {
    const prefs = rawPrefs(user[col]);
    // Et filter, man aldrig har sat op, oprettes ikke her.
    if (!prefs) continue;
    if (sameSet(slotsForFilter(prefs.availability), filterSlots) && sameSet(cleanDays(prefs.days), days)) continue;
    patch[col] = { ...prefs, availability: filterSlots, days };
  }
  return Object.keys(patch).length ? patch : null;
}

/** Fx "Aftener, Weekender · Lør, Søn" eller "Alle tider · alle dage". */
export function sharedAvailabilityLabel(user) {
  const { availability, days } = resolveSharedAvailability(user);
  const slots = slotsForFilter(availability);
  const times = slots.length ? slots.map(availabilityLabel).join(', ') : 'Alle tider';
  const dayText = days.length
    ? DAYS_OF_WEEK.filter((d) => days.includes(d.key)).map((d) => d.label).join(', ')
    : 'alle dage';
  return `${times} · ${dayText}`;
}
