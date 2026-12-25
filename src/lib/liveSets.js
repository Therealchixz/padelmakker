/**
 * Stillingen i en 2v2-kamp, der er i gang: de sæt, spillerne har gemt undervejs (ejeren
 * 25. dec. 2026). De ligger på kampen (matches.live_sets) og skrives kun af save_match_set().
 * Først når én trykker "Afslut kampen" og sender, bliver de til et resultat.
 */
import { formatSubmittedPadelScore, scoreSeenFrom, setsFromSubmitted, toFiniteNumber } from './matchResultScore.js';
import { padelSetWinner } from './padelSetRules.js';

/** @typedef {import('./padelSetRules.js').PadelSet} PadelSet */

/** De gemte sæt i samme form som et resultat. @returns {PadelSet[]} */
export function liveSetsOf(match) {
  const raw = Array.isArray(match?.live_sets) ? match.live_sets : [];
  const sets = [];
  for (const row of raw.slice(0, 3)) {
    const tb1 = toFiniteNumber(row?.tb1);
    const tb2 = toFiniteNumber(row?.tb2);
    const set = {
      setNumber: sets.length + 1,
      gamesTeam1: toFiniteNumber(row?.team1) ?? -1,
      gamesTeam2: toFiniteNumber(row?.team2) ?? -1,
      ...(tb1 != null && tb2 != null ? { tiebreakTeam1: tb1, tiebreakTeam2: tb2 } : {}),
    };
    // Et sæt, der ikke giver mening, og dem efter tæller ikke med.
    if (!padelSetWinner(set)) break;
    sets.push(set);
  }
  return sets;
}

/** Er der ikke mere at spille om: to sæt til samme hold, eller tre sæt? @param {PadelSet[]} sets */
export function isDecided(sets) {
  if (sets.length >= 3) return true;
  return sets.length === 2 && padelSetWinner(sets[0]) === padelSetWinner(sets[1]);
}

/** Stillingen til tavlen (ResultatTavle) på kampens side, eller null, når der ikke er gemt noget. */
export function liveScoreboard(match) {
  const sets = liveSetsOf(match);
  return sets.length > 0 ? setsFromSubmitted(sets) : null;
}

/** "6–3 · 2–6" set fra ens eget hold. */
export function liveScoreText(match, team = null) {
  const sets = liveSetsOf(match);
  if (sets.length === 0) return '';
  return scoreSeenFrom(formatSubmittedPadelScore(sets).replace(/ \(TB [^)]*\)/g, ''), team).replace(/-/g, '–').replace(/, /g, ' · ');
}

/** Ordet på den lime knap: "Skriv sæt 1", "Skriv sæt 2" … eller "Afslut kampen", når den er afgjort. */
export function nextSetLabel(match) {
  const sets = liveSetsOf(match);
  return isDecided(sets) ? 'Afslut kampen' : `Skriv sæt ${sets.length + 1}`;
}
