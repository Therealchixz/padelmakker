/**
 * Halvtimes-tidspunkter til kamp- og turneringsoprettelse.
 *
 * Fandtes i to identiske udgaver - i KampeTab og i
 * CreateAmericanoTournamentForm - saa en aendring ét sted ville have efterladt
 * det andet sted bagud. Nu ét sted.
 */

/** 06:00 til 23:30 i spring paa 30 minutter. */
export const TIME_OPTIONS = [];
for (let h = 6; h <= 23; h++) {
  TIME_OPTIONS.push(`${String(h).padStart(2, '0')}:00`);
  TIME_OPTIONS.push(`${String(h).padStart(2, '0')}:30`);
}
