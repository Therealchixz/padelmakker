/** "Hvordan regnes et sæt?" Reglerne står ellers ingen steder, så en afvist score (fx 6-5) gav ingen forklaring. */
const SET_RULES = 'Et sæt vindes med 6 partier og mindst 2 partiers forspring (6-0 til 6-4) eller 7-5. Ved 6-6 spilles tiebreak, og sættet ender 7-6.';
const ONE_SET_OR_THREE = 'Spillede I kun ét sæt, så skriv bare det. Ellers er det bedst af 3.';
const BEST_OF_THREE = 'I spiller bedst af 3. Først til 2 sæt vinder.';
const SUPER_TIEBREAK = 'Ved 1-1 kan tredje sæt også være en super tiebreak til 10 point.';
const STOPPED_EARLY = 'Nåede I ikke at blive færdige, så skriv, hvor langt I kom. Det hold, der fører i det sidste sæt, får sættet. Står det lige i sæt, er kampen uafgjort.';

/** @param {{ allowOneSet?: boolean, mayStopEarly?: boolean }} [opts] */
export const setRulesText = ({ allowOneSet = true, mayStopEarly = false } = {}) => (
  [SET_RULES, allowOneSet ? ONE_SET_OR_THREE : BEST_OF_THREE, SUPER_TIEBREAK, mayStopEarly ? STOPPED_EARLY : ''].filter(Boolean).join(' ')
);
