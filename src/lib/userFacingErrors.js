/**
 * Map tekniske Supabase/fetch-fejl til korte danske toast-tekster.
 */

import { knownAuthError } from './authErrorMessages.js';
import { isOwnSentence } from './ownSentence.js';

/**
 * Når en skærm, der allerede viser noget, ikke kunne opdateres. Er der intet at vise, siger
 * skærmen det selv med ErrorState, og så vises der ikke også en besked øverst.
 */
export const REFRESH_FAILED_TOAST = 'Kunne ikke hente nyt. Tjek din forbindelse, og prøv igen.';

/** Korte fejlkoder fra databasens funktioner (fx approve_match_join_request). */
const RPC_CODE_MESSAGES = {
  match_not_found: 'Kampen findes ikke længere.',
  match_not_open: 'Kampen er i gang, spillet eller aflyst, så der kan ikke komme flere med.',
  match_full: 'Kampen er allerede fuld.',
  team_full: 'Holdet er fuldt.',
  not_creator: 'Kun kampens opretter kan gøre det.',
  invalid_request: 'Anmodningen findes ikke længere. Opdater siden.',
  request_not_pending: 'Anmodningen er allerede besvaret. Opdater siden.',
  insert_failed: 'Spilleren kunne ikke tilføjes. Prøv igen.',
  not_authenticated: 'Din session er udløbet. Log ind igen.',
  tournament_full: 'Turneringen er lige blevet fuld.',
  tournament_not_found: 'Turneringen findes ikke længere.',
  tournament_not_open: 'Tilmeldingen er lukket.',
  players_not_answered: 'Ikke alle har svaret endnu.',
  forbidden: 'Du har ikke adgang til den handling.',
};

/** Databasens egne sætninger, som en spiller ikke kan bruge til noget, som de står. */
const RAISED_MESSAGES = [
  [/^kampen er fuld/i, 'Kampen er allerede fuld.'],
  [/ikke player2 på dette hold/i, 'Det er kun den, der er spurgt, der kan svare.'],
  [/pending anmodning/i, 'Anmodningen er allerede besvaret. Opdater siden.'],
  [/ikke logget ind|skal være logget ind|authentication required/i, 'Din session er udløbet. Log ind igen.'],
  [/confirmed result is immutable/i, 'Resultatet er allerede bekræftet.'],
  [/must be confirmed by an opposing/i, 'Resultatet skal bekræftes af en fra det andet hold.'],
  [/^americano (har duplikerede|kraever)/i, 'Turneringen kan ikke afsluttes lige nu. Opdater siden, og prøv igen.'],
  [/ugyldig score ift/i, 'Et af resultaterne passer ikke med antallet af point. Ret det, og prøv igen.'],
  [/forkert antal americano-kampe|uden resultater/i, 'Der mangler et resultat. Skriv det ind, og prøv igen.'],
];

/**
 * @param {unknown} error
 * @param {string} [fallback]
 */
export function mapUserFacingError(error, fallback = 'Noget gik galt. Prøv igen.') {
  const raw = String(
    (error && typeof error === 'object' && 'message' in error && error.message) || error || '',
  ).trim();
  if (!raw) return fallback;
  if (Object.prototype.hasOwnProperty.call(RPC_CODE_MESSAGES, raw)) return RPC_CODE_MESSAGES[raw];
  const raised = RAISED_MESSAGES.find(([re]) => re.test(raw));
  if (raised) return raised[1];

  const m = raw.toLowerCase();
  // Før login-teksterne: "already exists" handler her om en række, ikke om en e-mail.
  if (m.includes('duplicate key') || m.includes('resource already exists')) {
    return 'Det findes allerede. Opdater siden og prøv igen.';
  }
  const auth = knownAuthError(raw, 'login');
  if (auth) return auth;

  if (m.includes('failed to fetch') || m.includes('network') || m.includes('load failed') || m.includes('offline') || m.includes('gateway')) {
    return 'Kunne ikke forbinde. Tjek dit netværk og prøv igen.';
  }
  if (m.includes('jwt') || m.includes('not authenticated') || m.includes('session')) {
    return 'Din session er udløbet. Log ind igen.';
  }
  if (m.includes('permission') || m.includes('not authorized') || m.includes('row-level') || m.includes('rls')) {
    return 'Du har ikke adgang til den handling.';
  }
  if (m.includes('unique') || m.includes('duplicate') || m.includes('already exists')) {
    return 'Det findes allerede. Opdater siden og prøv igen.';
  }
  if (m.includes('foreign key') || m.includes('violates')) {
    return 'Handlingen kunne ikke gennemføres. Prøv igen.';
  }
  if (m.includes('timeout') || m.includes('timed out')) {
    return 'Det tog for lang tid. Prøv igen.';
  }
  if (m.includes('rate limit') || m.includes('too many')) {
    return 'For mange forsøg. Vent et øjeblik og prøv igen.';
  }

  // Vores egne sætninger på dansk (fra appen eller databasen) vises, som de er.
  return isOwnSentence(raw) ? raw : fallback;
}
