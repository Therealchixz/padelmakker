import { shareWhenLabel } from './matchShareText.js';

/** "Anna" af "Anna Testesen". */
export function firstNameOf(name) {
  return String(name || '').trim().split(/\s+/)[0] || 'En spiller';
}

/**
 * Hvilken kamp drejer det sig om? "torsdag 24. dec kl. 19:00–20:30 · PadelPadel Aalborg".
 * En besked som "Anna har aflyst kampen" siger ikke noget, når man er med i flere.
 */
export function matchWhereWhen(match) {
  return [shareWhenLabel(match), String(match?.court_name || '').trim()].filter(Boolean).join(' · ') || 'jeres kamp';
}

/** Besked til opretteren, når en spiller beder om en plads eller skriver sig på ventelisten. */
export function joinAskNotice({ name, match, waitlist = false }) {
  const who = String(name || '').trim() || 'En spiller';
  return waitlist
    ? { title: 'Ny på ventelisten', body: `${who} står på ventelisten til ${matchWhereWhen(match)}.` }
    : {
        title: `${firstNameOf(who)} vil gerne være med 🎾`,
        body: `${who} beder om en plads: ${matchWhereWhen(match)}. Sig ja eller nej på kampens side.`,
      };
}

/** Besked til den, der spurgte om en plads (Kampe og Hjem siger det samme). */
export function joinAnswerNotice({ approved, creatorName, team = null, match }) {
  const when = matchWhereWhen(match);
  return approved
    ? {
        title: 'Du er med i kampen! 🎾',
        body: `${creatorName || 'Opretteren'} har givet dig en plads${team ? ` på Hold ${team}` : ''}: ${when}.`,
      }
    : {
        title: 'Du fik ikke en plads',
        body: `Kampen ${when} blev uden dig denne gang. Find en anden under Kampe.`,
      };
}
