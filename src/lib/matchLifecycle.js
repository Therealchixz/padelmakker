import { DateTime } from 'luxon';
import { isDecided, liveSetsOf } from './liveSets.js';

const ZONE = 'Europe/Copenhagen';
const MINUTE = 60_000;
/** "Start kamp" kan trykkes fra en time før (samme regel som start_full_match i databasen). */
export const START_WINDOW_MS = 60 * MINUTE;
const DEFAULT_LENGTH_MS = 90 * MINUTE;

function clockMs(date, clock) {
  const day = String(date || '').slice(0, 10);
  const t = /^(\d{1,2}):(\d{2})/.exec(String(clock || ''));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !t) return null;
  const dt = DateTime.fromISO(`${day}T${t[1].padStart(2, '0')}:${t[2]}`, { zone: ZONE });
  return dt.isValid ? dt.toMillis() : null;
}

/** Kampens starttidspunkt i dansk tid (ms), eller null når dato/tid mangler. */
export function matchStartMs(match) {
  return clockMs(match?.date, match?.time);
}

/** Kampens sluttidspunkt (ms). Slutter den efter midnat, er det dagen efter. */
export function matchEndMs(match) {
  const start = matchStartMs(match);
  if (start == null) return null;
  const end = clockMs(match?.date, match?.time_end);
  if (end == null) return start + DEFAULT_LENGTH_MS;
  return end > start ? end : end + 24 * 60 * MINUTE;
}

/** Er tiden gået for kampen, uanset om nogen trykkede "Start kamp"? */
export function isMatchOver(match, now = Date.now()) {
  const end = matchEndMs(match);
  return end != null && end <= now;
}

/** Så længe efter den aftalte tid regner appen med, at I kan være i gang endnu. */
const STILL_PLAYING_MS = 2 * 60 * MINUTE;

/**
 * Tiden er gået, men I kan sagtens spille videre: så spørger appen "Spiller I stadig?" i stedet for
 * at rykke for resultatet (ejeren 25. dec. 2026). Bagefter mangler resultatet bare.
 */
export function mayStillPlay(match, now = Date.now()) {
  const end = matchEndMs(match);
  return end != null && end <= now && now < end + STILL_PLAYING_MS;
}

function isWaitingStatus(status) {
  return status === 'open' || status === 'full';
}

/**
 * Hvad kan en spiller gøre ved kampen lige nu? (ejeren 22. dec. 2026)
 *
 *  - start: "Start kamp", for alle fire, fra en time før og til kampen er slut
 *  - result: gem sæt og afslut kampen, når den er startet, eller når den er slut, også selvom
 *    ingen huskede at starte den
 *  - notPlayed: "Luk kampen uden resultat", fra starttidspunktet og til der er et resultat
 */
export function matchPlayerActions({ match, status, joined, isFull, hasResult = false }, now = Date.now()) {
  const none = { start: false, result: false, notPlayed: false };
  if (!joined || hasResult) return none;
  const started = status === 'in_progress';
  if (!started && !(isWaitingStatus(status) && isFull)) return none;
  const startMs = matchStartMs(match);
  const over = isMatchOver(match, now);
  return {
    start: !started && !over && (startMs == null || now >= startMs - START_WINDOW_MS),
    result: started || over,
    notPlayed: startMs == null ? started : now >= startMs,
  };
}

/**
 * Teksten over knappen på kampsiden: hvad sker der nu? Kun for dem, der er med.
 */
export function matchNextStepNote({ match, status, joined, left, isFull, hasResult = false, canAddGuest = false }, now = Date.now()) {
  if (!joined || hasResult) return '';
  if (status === 'open' && !isFull && left > 0) {
    const spillere = left === 1 ? '1 spiller' : `${left} spillere`;
    return canAddGuest
      ? `I mangler ${spillere}. Del linket, eller sæt en makker på som gæst.`
      : `I mangler ${spillere}. Del linket, så I bliver fire.`;
  }
  const can = matchPlayerActions({ match, status, joined, isFull }, now);
  const sets = liveSetsOf(match);
  if (can.result && isDecided(sets)) return 'Kampen er afgjort. Afslut den, så resultatet bliver sendt.';
  if (can.result && isMatchOver(match, now)) {
    if (mayStillPlay(match, now)) return 'Spiller I stadig? Afslut kampen, når I er færdige.';
    return sets.length > 0
      ? 'Afslut kampen, så resultatet tæller med.'
      : 'Hvem vandt? Nåede I ikke at spille færdig, så skriv, hvor langt I kom.';
  }
  if (status === 'in_progress') return 'Kampen er i gang. Gem hvert sæt, når det er slut.';
  if (can.start) return 'I er fire. Tryk, når I går i gang. Alle fire kan gøre det.';
  if (isWaitingStatus(status) && isFull) {
    return 'I er fire. Knappen "Start kamp" kommer her en time før kampen.';
  }
  return '';
}
