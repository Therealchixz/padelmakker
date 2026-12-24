/** Hvor mange runder en Americano/Mexicano har, og hvilke antal man kan vælge imellem. */
import { americanoBaseRounds, fairRoundStep, recommendedCourtsPerRound } from './americanoRoundRobinSchedule.ts'
import { getMexicanoTotalRounds, isMexicanoFormat, mexicanoRounds } from './mexicanoSchedule.js'

/** Færre runder er ikke en turnering. */
const ROUNDS_MIN = 3

/** Groft skøn over minutter pr. runde med skift og pause. @param {number} pointsPerMatch */
export function minutesPerRound(pointsPerMatch) {
  if (pointsPerMatch === 32) return 16
  if (pointsPerMatch === 24) return 12
  return 9
}

/** "Normal" længde. @param {string | null | undefined} format @param {number} players */
const normalRounds = (format, players) =>
  (isMexicanoFormat(format || 'americano') ? getMexicanoTotalRounds(players) : americanoBaseRounds(players))

/**
 * Antal runder i turneringen. Turneringer fra før 24. dec. 2026 har ikke noget valgt antal, kun
 * normal eller dobbelt længde (opponent_passes).
 *
 * @param {{ format?: string | null, rounds?: number | null, opponent_passes?: number | null, player_slots?: number }} tournament
 * @param {number} [players] Så mange, der er med, hvis det ikke er alle pladserne.
 * @returns {number}
 */
export function plannedRounds(tournament, players = Number(tournament?.player_slots) || 4) {
  if (isMexicanoFormat(tournament?.format || 'americano')) return mexicanoRounds(tournament, players)
  const chosen = Number(tournament?.rounds)
  if (chosen > 0) return chosen
  return americanoBaseRounds(players) * (Number(tournament?.opponent_passes) === 2 ? 2 : 1)
}

/**
 * Runderne, når turneringen starter. Starter en admin den, før den er fuld, passer det valgte antal
 * måske ikke til dem, der er med, og så rettes det ned til et, hvor alle får lige mange kampe.
 *
 * @param {Parameters<typeof plannedRounds>[0]} tournament
 * @param {number} players
 */
export function roundsAtStart(tournament, players) {
  const rounds = plannedRounds(tournament, players)
  if (players === Number(tournament?.player_slots)) return rounds
  const step = fairRoundStep(players)
  return Math.max(step, Math.floor(rounds / step) * step)
}

/** Så mange kampe får hver spiller. @param {number} players @param {number} rounds */
export const gamesEach = (players, rounds) => (rounds * recommendedCourtsPerRound(players) * 4) / players

/**
 * De længder, man kan vælge imellem: det, der kan nås på tiden, normal og dobbelt. Alle spiller
 * altid lige mange kampe. `best` er flest runder, der kan nås, eller det mindste, hvis intet kan.
 * `normal` er planen spillet igennem én gang.
 *
 * @param {{ format?: string | null, players: number, points: number, duration: number }} input
 * @returns {{ options: number[], best: number, normal: number }}
 */
export function roundChoices({ format, players, points, duration }) {
  const normal = normalRounds(format, players)
  const step = fairRoundStep(players)
  // Sidder ingen over, er alle antal lige fair. Over normal længde er det pænest at spille planen helt igennem igen.
  const isFair = (rounds) => rounds % step === 0 && (step > 1 || rounds <= normal || rounds % normal === 0)
  const fair = Array.from({ length: Math.max(normal * 4, 40) }, (_, i) => i + 1).filter((r) => r >= ROUNDS_MIN && isFair(r))
  const best = fair.filter((r) => r * minutesPerRound(points) <= duration).pop() ?? fair[0]
  return { options: [...new Set([best, normal, normal * 2])].sort((a, b) => a - b), best, normal }
}
