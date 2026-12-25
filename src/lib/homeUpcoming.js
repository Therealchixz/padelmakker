/**
 * "Dine kommende" på Hjem: hvad skal der stå om en 2v2-kamp lige nu? Ren funktion, så den kan testes.
 *
 * At tiden er gået, gør ikke en kamp ugyldig (ejeren 25. dec. 2026): den bliver stående, til
 * resultatet er skrevet (højst to uger). De første to dage står den øverst, derefter efter de
 * kampe, der kommer. En kamp, hvor tiden gik, uden at I blev fire, er ikke "din næste kamp".
 */
import { liveSetsOf } from './liveSets.js';
import { matchEndMs, matchPlayerActions, mayStillPlay } from './matchLifecycle.js';
import { copenhagenTodayYmd } from './matchDisplayUtils.js';

const DAY = 24 * 60 * 60 * 1000;
/** Så mange dage tilbage kan man skrive resultatet (expire_abandoned_in_progress_matches i databasen). */
export const RESULT_DAYS = 14;
/** Så mange dage står den øverst på Hjem. */
export const FIRST_DAYS = 2;

const NEXT = 'Din næste kamp';

/** Den ældste dato, Hjem skal hente fra. */
export const homeFromYmd = (days = RESULT_DAYS, now = Date.now()) => copenhagenTodayYmd(new Date(now - days * DAY));

/**
 * `kicker`: ordene over kampen, når den står øverst. `late`: den står efter de kampe, der kommer.
 * @returns {{ label: string, kicker: string, late: boolean } | null} null = kampen skal ikke stå på Hjem.
 */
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
    if (over) {
      return {
        // Har de gemt sæt undervejs, mangler de kun at afslutte kampen.
        label: liveSetsOf(match).length > 0 ? 'Afslut kampen' : 'Tast resultat',
        kicker: mayStillPlay(match, now) ? 'Spiller I stadig?' : 'Mangler resultat',
        late: String(match?.date || '') < homeFromYmd(FIRST_DAYS, now),
      };
    }
    if (status === 'in_progress') return { label: 'I gang', kicker: NEXT, late: false };
    const can = matchPlayerActions({ match, status, joined: true, isFull: true }, now);
    return { label: can.start ? 'Start kamp' : 'Fuld', kicker: NEXT, late: false };
  }
  return over ? null : { label: 'Åben', kicker: NEXT, late: false };
}
