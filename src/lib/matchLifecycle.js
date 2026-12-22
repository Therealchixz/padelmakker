import { DateTime } from 'luxon';

const ZONE = 'Europe/Copenhagen';

/** Kampens starttidspunkt i dansk tid (ms), eller null når dato/tid mangler. */
export function matchStartMs(match) {
  const date = String(match?.date || '').slice(0, 10);
  const time = /^(\d{1,2}):(\d{2})/.exec(String(match?.time || ''));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !time) return null;
  const dt = DateTime.fromISO(`${date}T${time[1].padStart(2, '0')}:${time[2]}`, { zone: ZONE });
  return dt.isValid ? dt.toMillis() : null;
}

/**
 * Kampens status, som den skal vises. En fuld kamp går selv i gang ved
 * starttidspunktet (auto_start_full_matches i databasen kører hvert 15. minut;
 * her sker det med det samme), så ingen skal huske at trykke "Start kamp".
 */
export function effectiveMatchStatus(match, now = Date.now()) {
  const status = String(match?.status ?? 'open').toLowerCase();
  if (status !== 'full') return status;
  const start = matchStartMs(match);
  return start != null && start <= now ? 'in_progress' : status;
}

/**
 * Teksten over knappen på kampsiden: hvad sker der nu? Kun for dem, der er med.
 */
export function matchNextStepNote({ status, joined, left, isFull, time, canAddGuest = false }) {
  if (!joined) return '';
  const clock = String(time || '').slice(0, 5);
  if (status === 'open' && !isFull && left > 0) {
    const spillere = left === 1 ? '1 spiller' : `${left} spillere`;
    return canAddGuest
      ? `I mangler ${spillere}. Del linket, eller sæt en ven på som gæst.`
      : `I mangler ${spillere}. Del linket, så I bliver fire.`;
  }
  if (status === 'full' || (status === 'open' && isFull)) {
    return clock
      ? `I er fire. Efter kampen kl. ${clock} kan I alle taste resultatet her.`
      : 'I er fire. Efter kampen kan I alle taste resultatet her.';
  }
  return '';
}
