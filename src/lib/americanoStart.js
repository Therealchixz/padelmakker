import { courtsText } from './americanoRun.js'
import { countLabel } from './danishCount.js'
import { copenhagenTodayYmd, formatMatchDateHeadlineDa } from './matchDisplayUtils.js'
import { minutesPerRound, roundsAtStart } from './turneringRunder.js'

/**
 * @typedef {{ name?: string | null, tournament_date?: string | null, player_slots?: number | null, format?: string | null,
 *   rounds?: number | null, points_per_match?: number | null, duration_minutes?: number | null }} Tournament
 */

/** Er dagen kommet, så man kan starte med dem, der er der? */
export const isStartDay = (tournament, today = copenhagenTodayYmd()) => {
  const date = String(tournament?.tournament_date || '').slice(0, 10)
  return date !== '' && date <= today
}

/**
 * Er der kommet færre, end der er pladser til, kan både baner og runder blive andre, end man regnede
 * med: 9 spillere skal have 9 runder, før alle har spillet lige mange kampe.
 *
 * @param {Tournament} tournament
 * @param {number} players
 */
function fewerText(tournament, players) {
  if (players >= Number(tournament?.player_slots)) return ''
  const rounds = roundsAtStart(/** @type {any} */ (tournament), players)
  const minutes = rounds * minutesPerRound(Number(tournament?.points_per_match))
  const late = Number(tournament?.duration_minutes) > 0 && minutes > Number(tournament?.duration_minutes)
  return ` I bliver ${courtsText(players)}. Det giver ${countLabel(rounds, 'runde', 'runder')} på ca. ${minutes} min.${late ? ' Når I det ikke, kan du slutte før tid.' : ''}`
}

/**
 * Når turneringen starter, låses tilmeldingen, og alle får besked. Der spørges altid, og er det for
 * tidligt, eller mangler der nogen, står det først.
 *
 * @param {Tournament} tournament
 * @param {number} players Så mange, der er med nu.
 */
export function americanoStartQuestion(tournament, players, today = copenhagenTodayYmd()) {
  const name = String(tournament?.name || 'turneringen').trim()
  const undo = 'Du kan fortryde, indtil det første resultat er skrevet ind.'
  const few = fewerText(tournament, players)
  if (!isStartDay(tournament, today)) {
    const day = formatMatchDateHeadlineDa(String(tournament?.tournament_date || '').slice(0, 10)).toLowerCase().replace(/\.$/, '')
    return `"${name}" skal først spilles ${day}. Vil du starte den allerede nu?${few} ${undo}`
  }
  if (few) return `Vil du starte med dem, der er her?${few} ${undo}`
  return `Er alle klar? Når "${name}" starter, bliver kampene lagt, og alle får besked. ${undo}`
}
