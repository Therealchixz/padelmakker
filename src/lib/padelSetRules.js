/**
 * Hvornår et sæt padel er slut. Bruges både, når man skriver et resultat ind (PadelMatchResultInput),
 * og når det tjekkes, før det gemmes (padelResultGuards).
 *
 * Point i tiebreak er valgfri: sættet er 7-6, også når ingen husker, om det endte 7-4 eller 7-5.
 *
 * En 2v2-kamp må gerne stoppe midt i det sidste sæt, fx fordi tiden på banen er gået (ejeren
 * 25. dec. 2026). Det hold, der fører, får sættet, og står det lige, er kampen uafgjort
 * (padelOutcome). I en liga skal alle sæt spilles færdigt.
 */

/**
 * @typedef {{ setNumber?: number, gamesTeam1: number, gamesTeam2: number,
 *   tiebreakTeam1?: number | null, tiebreakTeam2?: number | null }} PadelSet
 */

/** @param {number} a @param {number} b @param {number} [target] 7 i en tiebreak, 10 i en super tiebreak */
export const isValidTiebreak = (a, b, target = 7) => (
  Math.min(a, b) >= 0 && Math.max(a, b) >= target && Math.abs(a - b) >= 2
);

const isSevenSix = (a, b) => Math.max(a, b) === 7 && Math.min(a, b) === 6;
const isPlainSet = (a, b) => {
  const hi = Math.max(a, b);
  const lo = Math.min(a, b);
  return (hi === 6 && lo <= 4) || (hi === 7 && lo === 5);
};

/** Spilles der tiebreak ved den stilling? @param {number} a @param {number} b */
export const hasTiebreak = (a, b) => (a === 6 && b === 6) || isSevenSix(a, b);

/** Fejlen i sættet på dansk, eller null, når det er i orden. @param {PadelSet} set @returns {string | null} */
export function padelSetError(set) {
  const a = Number(set?.gamesTeam1);
  const b = Number(set?.gamesTeam2);
  if (!Number.isInteger(a) || !Number.isInteger(b) || a < 0 || b < 0) return 'Ugyldigt sæt. Skriv et tal til begge hold.';

  const [t1, t2] = [set.tiebreakTeam1, set.tiebreakTeam2].map((t) => (t == null ? null : Number(t)));
  const noPoints = t1 === null && t2 === null;

  if (!hasTiebreak(a, b)) {
    if (!isPlainSet(a, b)) return 'Ugyldigt sæt. Et sæt slutter 6-0 til 6-4, 7-5 eller 7-6.';
    return noPoints ? null : 'Ugyldigt sæt. Der er kun tiebreak ved 7-6.';
  }

  if (noPoints) return a === b ? 'Ugyldigt sæt. Skriv 7-6 til dem, der vandt tiebreaken.' : null;
  if (t1 === null || t2 === null || !isValidTiebreak(t1, t2)) {
    return 'Ugyldig tiebreak. Den vindes med mindst 7 point og 2 points forspring.';
  }
  if (a !== b && (a > b) !== (t1 > t2)) return 'Ugyldig tiebreak. Pointene passer ikke til, hvem der vandt sættet.';
  return null;
}

/** @param {PadelSet} set @returns {'team1' | 'team2' | null} null, når sættet ikke er gyldigt */
export function padelSetWinner(set) {
  if (padelSetError(set)) return null;
  const a = Number(set.gamesTeam1);
  const b = Number(set.gamesTeam2);
  const oneWon = a === b ? Number(set.tiebreakTeam1) > Number(set.tiebreakTeam2) : a > b;
  return oneWon ? 'team1' : 'team2';
}

/**
 * Hvem står bedst i sættet, også når det ikke er spillet færdigt?
 * @param {PadelSet} set @returns {'team1' | 'team2' | null} null, når det står lige
 */
export function padelSetLeader(set) {
  const games = Number(set?.gamesTeam1) - Number(set?.gamesTeam2);
  const lead = games || Number(set?.tiebreakTeam1 ?? 0) - Number(set?.tiebreakTeam2 ?? 0);
  if (!lead) return null;
  return lead > 0 ? 'team1' : 'team2';
}

/** Et sæt, man kan være stoppet midt i: 2-1, 5-5, 6-5, 6-6 (også midt i tiebreaken). @param {PadelSet} set */
export function isUnfinishedSet(set) {
  const a = Number(set?.gamesTeam1);
  const b = Number(set?.gamesTeam2);
  if (![a, b].every((n) => Number.isInteger(n) && n >= 0) || a + b === 0) return false;
  if (isSuperTiebreak(Number(set.setNumber), set.tiebreakTeam1, set.tiebreakTeam2, a, b)) return a + b <= 2;
  if (!padelSetError(set)) return false;
  const points = set.tiebreakTeam1 != null || set.tiebreakTeam2 != null;
  if (a === 6 && b === 6) return true;
  return !points && Math.max(a, b) <= 6 && Math.min(a, b) <= 5 && !(Math.max(a, b) === 6 && Math.min(a, b) < 5);
}

export const ONLY_LAST_SET = 'Kun det sidste sæt må være stoppet undervejs.';

/**
 * Hvordan endte kampen? Bruges både på skærmen, når man taster, og når resultatet gemmes.
 *
 * @param {PadelSet[]} sets De sæt, der er spillet.
 * @returns {{ error: string } | { error: null, winner: 'team1' | 'team2' | 'draw', team1Sets: number, team2Sets: number, unfinished: boolean }}
 */
export function padelOutcome(sets) {
  const list = Array.isArray(sets) ? sets : [];
  if (list.length < 1 || list.length > 3) return { error: 'Resultatet skal indeholde 1 til 3 gyldige sæt.' };
  const last = list.length - 1;
  for (const [i, set] of list.entries()) {
    const open = isUnfinishedSet(set);
    if (open && i < last) return { error: ONLY_LAST_SET };
    const error = open ? null : padelSetError(set);
    if (error) return { error };
  }
  const won = (/** @type {PadelSet[]} */ some, /** @type {string} */ team) => some.filter((s) => padelSetLeader(s) === team).length;
  if (last === 2 && (won(list.slice(0, 2), 'team1') === 2 || won(list.slice(0, 2), 'team2') === 2)) {
    return { error: 'Kampen var afgjort efter to sæt, så der skal ikke være et tredje.' };
  }
  const team1Sets = won(list, 'team1');
  const team2Sets = won(list, 'team2');
  return {
    error: null,
    winner: team1Sets === team2Sets ? 'draw' : team1Sets > team2Sets ? 'team1' : 'team2',
    team1Sets,
    team2Sets,
    unfinished: isUnfinishedSet(list[last]),
  };
}

/**
 * En super tiebreak til 10 i stedet for et tredje sæt gemmes som 7-6 med pointene ved siden af, for
 * den tæller som ét parti i ELO og i ligaen. Den vises som "10-8".
 *
 * Blev den stoppet undervejs, gemmes den som 1-0 (eller 1-1, når det står lige): den stilling kan
 * et almindeligt sæt ikke have sammen med point, så den kan kendes igen, også under 10 point.
 *
 * @param {number} setNumber @param {number | null | undefined} t1 @param {number | null | undefined} t2
 * @param {number | null} [g1] @param {number | null} [g2]
 */
export const isSuperTiebreak = (setNumber, t1, t2, g1 = null, g2 = null) => (
  setNumber === 3 && t1 != null && t2 != null
  && (Math.max(Number(t1), Number(t2)) >= 10 || (g1 != null && g2 != null && Number(g1) + Number(g2) <= 2))
);

/** @param {number} points1 @param {number} points2 @returns {PadelSet} */
export function superTiebreakSet(points1, points2) {
  const [high, low] = isValidTiebreak(points1, points2, 10) ? [7, 6] : [1, 0];
  const even = points1 === points2;
  return {
    setNumber: 3,
    gamesTeam1: even || points1 > points2 ? high : low,
    gamesTeam2: even || points1 < points2 ? high : low,
    tiebreakTeam1: points1,
    tiebreakTeam2: points2,
  };
}

/**
 * 6-6 med point bliver til 7-6. Gik tiebreaken i et rigtigt tredje sæt til 10 eller mere, gemmes
 * pointene ikke, for så ville sættet blive vist som en super tiebreak.
 * Er tiebreaken ikke spillet færdig, bliver sættet på 6-6.
 * @param {PadelSet} set @returns {PadelSet}
 */
export function finishedSet(set) {
  const { gamesTeam1, gamesTeam2, tiebreakTeam1, tiebreakTeam2, setNumber } = set;
  const setWinner = padelSetWinner(set);
  const oneWon = setWinner === 'team1';
  const games = setWinner && gamesTeam1 === 6 && gamesTeam2 === 6
    ? { gamesTeam1: oneWon ? 7 : 6, gamesTeam2: oneWon ? 6 : 7 }
    : { gamesTeam1, gamesTeam2 };
  const keepPoints = tiebreakTeam1 != null && !isSuperTiebreak(Number(setNumber), tiebreakTeam1, tiebreakTeam2);
  return { setNumber, ...games, ...(keepPoints ? { tiebreakTeam1, tiebreakTeam2 } : {}) };
}
