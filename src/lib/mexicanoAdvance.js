import {
  buildNextMexicanoRoundIfReady,
  isMexicanoFormat,
  mexicanoRounds,
} from './mexicanoSchedule.js'

/**
 * Indsæt næste Mexicano-runde når forrige runde er færdig.
 * @returns {Promise<boolean>} true hvis ny runde blev oprettet
 */
export async function advanceMexicanoRoundIfReady({
  supabase,
  tournament,
  participantIdsInJoinOrder,
  matches,
  showToast,
}) {
  if (!isMexicanoFormat(tournament?.format)) return false
  if (tournament?.status !== 'playing') return false

  const ppm = Number(tournament.points_per_match)
  const P = ppm === 16 || ppm === 24 || ppm === 32 ? ppm : 16
  const next = buildNextMexicanoRoundIfReady(
    tournament,
    participantIdsInJoinOrder,
    matches,
    P,
  )
  if (!next) return false

  const rows = Array.isArray(next) ? next : [next]
  const { error } = await supabase.from('americano_matches').insert(rows)
  if (error) throw error

  const total = mexicanoRounds(tournament, participantIdsInJoinOrder.length)
  showToast?.(`Runde ${rows[0]?.round_number ?? '?'} af ${total} er klar.`)
  return true
}
