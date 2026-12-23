import { copenhagenTodayYmd, formatMatchDateHeadlineDa } from './matchDisplayUtils.js'

/**
 * Når turneringen starter, låses tilmeldingen, og alle får besked. Et fejltryk tre dage før kan
 * ikke fortrydes, så der spørges altid, og er det for tidligt, står det først.
 */
export function americanoStartQuestion(tournament, today = copenhagenTodayYmd()) {
  const date = String(tournament?.tournament_date || '').slice(0, 10)
  const name = String(tournament?.name || 'turneringen').trim()
  if (date && date > today) {
    const day = formatMatchDateHeadlineDa(date).toLowerCase().replace(/\.$/, '')
    return `"${name}" skal først spilles ${day}. Vil du starte den allerede nu? Det kan ikke fortrydes.`
  }
  return `Er alle klar? Når "${name}" starter, bliver kampene lagt, og alle får besked.`
}
