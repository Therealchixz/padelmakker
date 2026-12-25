/**
 * Hvornår et sæt padel er slut. Bruges både, når man skriver et resultat ind (PadelMatchResultInput),
 * og når det tjekkes, før det gemmes (padelResultGuards).
 *
 * Point i tiebreak er valgfri: sættet er 7-6, også når ingen husker, om det endte 7-4 eller 7-5.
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
 * En super tiebreak til 10 i stedet for et tredje sæt gemmes som 7-6 med pointene ved siden af, for
 * den tæller som ét parti i ELO og i ligaen. Den vises som "10-8".
 *
 * @param {number} setNumber @param {number | null | undefined} t1 @param {number | null | undefined} t2
 */
export const isSuperTiebreak = (setNumber, t1, t2) => (
  setNumber === 3 && t1 != null && t2 != null && Math.max(Number(t1), Number(t2)) >= 10
);

/** @param {number} points1 @param {number} points2 @returns {PadelSet} */
export const superTiebreakSet = (points1, points2) => ({
  setNumber: 3,
  gamesTeam1: points1 > points2 ? 7 : 6,
  gamesTeam2: points1 > points2 ? 6 : 7,
  tiebreakTeam1: points1,
  tiebreakTeam2: points2,
});

/**
 * 6-6 med point bliver til 7-6. Gik tiebreaken i et rigtigt tredje sæt til 10 eller mere, gemmes
 * pointene ikke, for så ville sættet blive vist som en super tiebreak.
 * @param {PadelSet} set @returns {PadelSet}
 */
export function finishedSet(set) {
  const { gamesTeam1, gamesTeam2, tiebreakTeam1, tiebreakTeam2, setNumber } = set;
  const oneWon = padelSetWinner(set) === 'team1';
  const games = gamesTeam1 === 6 && gamesTeam2 === 6
    ? { gamesTeam1: oneWon ? 7 : 6, gamesTeam2: oneWon ? 6 : 7 }
    : { gamesTeam1, gamesTeam2 };
  const keepPoints = tiebreakTeam1 != null && !isSuperTiebreak(Number(setNumber), tiebreakTeam1, tiebreakTeam2);
  return { setNumber, ...games, ...(keepPoints ? { tiebreakTeam1, tiebreakTeam2 } : {}) };
}
