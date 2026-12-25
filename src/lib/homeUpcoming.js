/**
 * "Dine kommende" på Hjem: hvad skal der stå om en 2v2-kamp lige nu? Ren funktion, så den kan testes.
 *
 * En kamp, der er spillet, bliver stående, til resultatet er skrevet (højst to dage), også efter
 * midnat. En kamp, hvor tiden gik, uden at I blev fire, er ikke "din næste kamp".
 */
import { matchEndMs, matchPlayerActions } from './matchLifecycle.js';
import { copenhagenTodayYmd } from './matchDisplayUtils.js';

const DAY = 24 * 60 * 60 * 1000;
/** Så mange dage tilbage kan man skrive resultatet. */
export const RESULT_DAYS = 2;

/** Den ældste dato, Hjem skal hente kampe fra. */
export const homeFromYmd = (now = Date.now()) => copenhagenTodayYmd(new Date(now - RESULT_DAYS * DAY));

/** @returns {{ label: string, over: boolean } | null} null = kampen skal ikke stå på Hjem. */
export function homeMatchStep(match, now = Date.now()) {
  const status = String(match?.status || 'open').toLowerCase();
  const full = status === 'full' || (Number(match?.current_players) || 0) >= (Number(match?.max_players) || 4);
  // Uden klokkeslæt ved vi ikke, hvornår den er slut: så gælder dagen.
  const end = matchEndMs(match);
  const over = end != null ? end <= now : String(match?.date || '') < copenhagenTodayYmd(new Date(now));
  // PostgREST giver én række som objekt og flere som liste.
  const hasResult = [match?.match_results].flat().some(Boolean);
  if (status === 'in_progress' || full) {
    if (hasResult) return null;
    if (over) return { label: 'Tast resultat', over: true };
    if (status === 'in_progress') return { label: 'I gang', over: false };
    const can = matchPlayerActions({ match, status, joined: true, isFull: true }, now);
    return { label: can.start ? 'Start kamp' : 'Fuld', over: false };
  }
  return over ? null : { label: 'Åben', over: false };
}
