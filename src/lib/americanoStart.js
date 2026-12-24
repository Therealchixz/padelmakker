import { courtsText } from './americanoRun.js'
import { copenhagenTodayYmd, formatMatchDateHeadlineDa } from './matchDisplayUtils.js'

/** Er dagen kommet, så man kan starte med dem, der er der? */
export const isStartDay = (tournament, today = copenhagenTodayYmd()) => {
  const date = String(tournament?.tournament_date || '').slice(0, 10)
  return date !== '' && date <= today
}

/**
 * Når turneringen starter, låses tilmeldingen, og alle får besked. Der spørges altid, og er det for
 * tidligt, eller mangler der nogen, står det først.
 *
 * @param {{ name?: string | null, tournament_date?: string | null, player_slots?: number | null }} tournament
 * @param {number} players Så mange, der er med nu.
 */
export function americanoStartQuestion(tournament, players, today = copenhagenTodayYmd()) {
  const name = String(tournament?.name || 'turneringen').trim()
  const undo = 'Du kan fortryde, indtil det første resultat er skrevet ind.'
  const few = players < Number(tournament?.player_slots) ? ` I bliver ${courtsText(players)}.` : ''
  if (!isStartDay(tournament, today)) {
    const day = formatMatchDateHeadlineDa(String(tournament?.tournament_date || '').slice(0, 10)).toLowerCase().replace(/\.$/, '')
    return `"${name}" skal først spilles ${day}. Vil du starte den allerede nu?${few} ${undo}`
  }
  if (few) return `Vil du starte med dem, der er her?${few} ${undo}`
  return `Er alle klar? Når "${name}" starter, bliver kampene lagt, og alle får besked. ${undo}`
}
