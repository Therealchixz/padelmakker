/**
 * Hvor mange runder en Mexicano har. Selve runderne laver databasen, når det sidste resultat i
 * runden før er skrevet ind (_americano_next_round), så ingen skal vente på en bestemt telefon.
 */

/**
 * Total antal runder for n spillere.
 *
 * Går spillerne op i hele baner (4, 8, 12, 16), spiller alle hver runde, og n−1 runder er nok.
 * Ellers sidder nogen over, og så er n runder det mindste, hvor alle når lige mange kampe.
 * Med n−1 runder fik nogle en kamp mere end andre ved 6, 10 og 14 spillere, og stillingen
 * tæller samlede point. Ved 6 spillere afviste databasen også at afslutte turneringen.
 *
 * @param {number} playerCount
 * @param {1 | 2} [passes]
 */
export function getMexicanoTotalRounds(playerCount, passes = 1) {
  const n = Math.max(4, playerCount)
  const base = n % 4 === 0 ? n - 1 : n
  const p = passes === 2 ? 2 : 1
  return base * p
}

/**
 * Runderne i en Mexicano: det antal, der er valgt, eller normal/dobbelt længde (før 24. dec. 2026).
 *
 * @param {{ rounds?: number | null, opponent_passes?: number | null }} tournament
 * @param {number} playerCount
 */
export function mexicanoRounds(tournament, playerCount) {
  const chosen = Number(tournament?.rounds)
  return chosen > 0 ? chosen : getMexicanoTotalRounds(playerCount, Number(tournament?.opponent_passes) === 2 ? 2 : 1)
}

/**
 * @param {string} format
 */
export function isMexicanoFormat(format) {
  return String(format || 'americano').toLowerCase() === 'mexicano'
}
