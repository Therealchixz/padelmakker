/**
 * Tallene i ét sæt, som de står på skærmen, mens man trykker plus og minus. Bruges både, når alle
 * sæt skrives på én gang (PadelMatchResultInput), og når 2v2 gemmer sæt for sæt (KampSaetModal).
 */
import {
  finishedSet, hasTiebreak, isUnfinishedSet, isValidTiebreak, padelSetError, padelSetWinner, superTiebreakSet,
} from './padelSetRules.js';

/** @typedef {{ games1: number, games2: number, tb1: number, tb2: number }} SetForm */
/** @typedef {import('./padelSetRules.js').PadelSet} PadelSet */

/** @returns {SetForm} */
export const emptySetForm = () => ({ games1: 0, games2: 0, tb1: 0, tb2: 0 });

const noPoints = (/** @type {SetForm} */ f) => f.tb1 === 0 && f.tb2 === 0;

/** Et sæt, der står på 0-0, er ikke skrevet ind, heller ikke når man har trykket plus og så minus. */
export const isSetEmpty = (/** @type {SetForm} */ f, superTiebreak = false) => (
  superTiebreak ? noPoints(f) : f.games1 === 0 && f.games2 === 0
);

/** @param {number} index 0, 1 eller 2 @param {SetForm} f @param {boolean} [superTiebreak] @returns {PadelSet} */
export function formToPadelSet(index, f, superTiebreak = false) {
  if (superTiebreak) return superTiebreakSet(f.tb1, f.tb2);
  // Rettes 7-6 til 6-4, tæller pointene fra tiebreaken ikke længere med.
  const points = hasTiebreak(f.games1, f.games2) && !noPoints(f) ? { tiebreakTeam1: f.tb1, tiebreakTeam2: f.tb2 } : {};
  return { setNumber: index + 1, gamesTeam1: f.games1, gamesTeam2: f.games2, ...points };
}

/** @param {PadelSet} [raw] @returns {SetForm} */
export function padelSetToForm(raw) {
  if (!raw) return emptySetForm();
  const s = raw.gamesTeam1 === 6 && raw.gamesTeam2 === 6 ? finishedSet(raw) : raw;
  return { games1: s.gamesTeam1, games2: s.gamesTeam2, tb1: raw.tiebreakTeam1 ?? 0, tb2: raw.tiebreakTeam2 ?? 0 };
}

/** Fejlen i det, der er skrevet, eller null. @param {number} index @param {SetForm} f @param {boolean} [superTiebreak] */
export function setFormError(index, f, superTiebreak = false) {
  if (!superTiebreak) return padelSetError(formToPadelSet(index, f));
  return isValidTiebreak(f.tb1, f.tb2, 10) ? null : 'En super tiebreak vindes med mindst 10 point og 2 points forspring.';
}

/**
 * Det sæt, man er ved at skrive: er det tomt, færdigt eller stoppet undervejs, og hvad bliver gemt?
 * @param {number} index @param {SetForm} f @param {boolean} [superTiebreak]
 */
export function readSetForm(index, f, superTiebreak = false) {
  const raw = formToPadelSet(index, f, superTiebreak);
  const empty = isSetEmpty(f, superTiebreak);
  const error = empty ? null : setFormError(index, f, superTiebreak);
  return {
    empty,
    error,
    done: !empty && !error,
    stopped: !empty && Boolean(error) && isUnfinishedSet(raw),
    winner: empty || error ? null : padelSetWinner(raw),
    set: superTiebreak ? raw : finishedSet(raw),
  };
}
