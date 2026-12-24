/**
 * Rundeplanen for Americano med 4–16 spillere.
 *
 * - alle får lige mange kampe (og sidder lige meget over), når rundetallet går op i fairRoundStep
 * - ingen sidder over to runder i træk
 * - man får nye makkere hver gang, så længe der er nogen tilbage, og modstanderne fordeles jævnt
 *
 * Før kunne planen kun laves i to længder, og ved 9–16 spillere mødte nogle hinanden 6–9 gange,
 * mens andre aldrig mødtes. Nu lægges den for lige det antal runder, der er tid til
 * (ejeren 24. dec. 2026).
 */

import type { AmericanoMatchInsert } from '../features/americano/types'
import { fnv1aHash, mulberry32 } from './seededRandom.js'

/** Fire spillere på en bane: de to første er makkere mod de to sidste. */
type Court = [number, number, number, number]

/** Klassisk cirkel-round-robin (ulige n → n runder, lige n → n−1). */
export function roundRobinTotalRounds(n: number): number {
  return n % 2 === 0 ? n - 1 : n
}

/** Baner pr. runde: 4-7 -> 1 bane, 8-11 -> 2, 12-15 -> 3, 16 -> 4. */
export function recommendedCourtsPerRound(n: number): number {
  return Math.max(1, Math.floor(n / 4))
}

/** Så mange sidder over i hver runde. */
export function benchCountPerRound(n: number): number {
  return n - recommendedCourtsPerRound(n) * 4
}

function gcd(a: number, b: number): number {
  return b === 0 ? a : gcd(b, a % b)
}

/** Mindste spring i runder, hvor alle når lige mange kampe. Sidder ingen over, er det 1. */
export function fairRoundStep(n: number): number {
  const bench = benchCountPerRound(n)
  return bench === 0 ? 1 : n / gcd(n, bench)
}

/** "Normal" længde: det færreste antal runder, hvor alle kan nå at være makker med alle. */
export function americanoBaseRounds(n: number): number {
  if (n < 4 || n > 16) throw new Error(`Americano kræver 4–16 spillere, fik ${n}`)
  const pairs = (n * (n - 1)) / 2
  const needed = Math.max(roundRobinTotalRounds(n), Math.ceil(pairs / (2 * recommendedCourtsPerRound(n))))
  const step = fairRoundStep(n)
  return Math.ceil(needed / step) * step
}

/** Holder styr på, hvor mange gange to spillere har mødt hinanden. */
function meetings(n: number) {
  const counts: number[] = Array(n * n).fill(0)
  return {
    get: (a: number, b: number) => counts[a * n + b],
    add: (a: number, b: number) => {
      counts[a * n + b] += 1
      counts[b * n + a] += 1
    },
    /** Summen af kvadraterne: lavest, når møderne er fordelt jævnt. */
    unevenness: () => counts.reduce((sum, count) => sum + count * count, 0) / 2,
  }
}
type Meetings = ReturnType<typeof meetings>

const PARTNER_WEIGHT = 20
const OPPONENT_WEIGHT = 3
const REST_TWICE_COST = 200
const TRIES_PER_ROUND = 8

const opponents = ([a, b, c, d]: Court) => [[a, c], [a, d], [b, c], [b, d]]

function courtCost(court: Court, partners: Meetings, foes: Meetings) {
  const [a, b, c, d] = court
  const again = 2 * partners.get(a, b) + 2 * partners.get(c, d)
  const foesAgain = opponents(court).reduce((sum, [x, y]) => sum + 2 * foes.get(x, y), 0)
  return PARTNER_WEIGHT * again + OPPONENT_WEIGHT * foesAgain
}

const courtAt = (players: number[], court: number) => players.slice(court * 4, court * 4 + 4) as Court

/** Fordel spillerne på banerne: start tilfældigt, og byt to og to, så længe det bliver bedre. */
function seatPlayers(onCourt: number[], partners: Meetings, foes: Meetings, random: () => number) {
  const courts = onCourt.length / 4
  let best: { players: number[]; cost: number } | null = null
  for (let attempt = 0; attempt < TRIES_PER_ROUND; attempt++) {
    const players = [...onCourt]
    for (let i = players.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1))
      ;[players[i], players[j]] = [players[j], players[i]]
    }
    const costs = Array.from({ length: courts }, (_, c) => courtCost(courtAt(players, c), partners, foes))
    for (let improved = true; improved;) {
      improved = false
      for (let i = 0; i < players.length; i++) {
        for (let j = i + 1; j < players.length; j++) {
          const [ci, cj] = [Math.floor(i / 4), Math.floor(j / 4)]
          ;[players[i], players[j]] = [players[j], players[i]]
          const next = [courtCost(courtAt(players, ci), partners, foes), courtCost(courtAt(players, cj), partners, foes)]
          const before = ci === cj ? costs[ci] : costs[ci] + costs[cj]
          if ((ci === cj ? next[0] : next[0] + next[1]) < before) {
            ;[costs[ci], costs[cj]] = next
            improved = true
          } else {
            ;[players[i], players[j]] = [players[j], players[i]]
          }
        }
      }
    }
    const cost = costs.reduce((sum, c) => sum + c, 0)
    if (!best || cost < best.cost) best = { players, cost }
    if (best.cost === 0) break
  }
  return best!.players
}

/** Ét forslag til en hel plan. Dem, der har siddet mindst over, sidder over først. */
function tryPlan(n: number, rounds: number, seed: number) {
  const random = mulberry32(seed)
  const courts = recommendedCourtsPerRound(n)
  const bench = benchCountPerRound(n)
  const partners = meetings(n)
  const foes = meetings(n)
  const rested = Array(n).fill(0)
  const lastRest = Array(n).fill(-2)
  const plan: Court[][] = []
  let cost = 0
  for (let round = 0; round < rounds; round++) {
    const draw = Array.from({ length: n }, () => random())
    const satLast = (player: number) => Number(lastRest[player] === round - 1)
    const order = Array.from({ length: n }, (_, i) => i)
      .sort((a, b) => rested[a] - rested[b] || satLast(a) - satLast(b) || draw[a] - draw[b])
    for (const player of order.slice(0, bench)) {
      cost += satLast(player) * REST_TWICE_COST
      rested[player] += 1
      lastRest[player] = round
    }
    const players = seatPlayers(order.slice(bench), partners, foes, random)
    const matches = Array.from({ length: courts }, (_, c) => courtAt(players, c))
    for (const match of matches) {
      partners.add(match[0], match[1])
      partners.add(match[2], match[3])
      for (const [x, y] of opponents(match)) foes.add(x, y)
    }
    plan.push(matches)
  }
  cost += PARTNER_WEIGHT * partners.unevenness() + OPPONENT_WEIGHT * foes.unevenness()
  return { plan, cost }
}

/** Så godt kan en plan højst blive: alle møder fordelt helt jævnt. */
function bestPossibleCost(n: number, rounds: number) {
  const pairs = (n * (n - 1)) / 2
  const spread = (meetings: number) => {
    const low = Math.floor(meetings / pairs)
    const over = meetings - low * pairs
    return over * (low + 1) ** 2 + (pairs - over) * low ** 2
  }
  const matches = rounds * recommendedCourtsPerRound(n)
  return PARTNER_WEIGHT * spread(2 * matches) + OPPONENT_WEIGHT * spread(4 * matches)
}

/** Flere forsøg giver en jævnere plan, men mange spillere tager længere tid på en telefon. */
const planTries = (n: number, rounds: number) => Math.max(3, Math.min(40, Math.round(3000 / (n * rounds))))

/** Samme antal spillere og runder giver altid samme plan. */
export function americanoPlan(n: number, rounds: number): Court[][] {
  const goal = bestPossibleCost(n, rounds)
  let best: ReturnType<typeof tryPlan> | null = null
  for (let i = 0; i < planTries(n, rounds); i++) {
    const next = tryPlan(n, rounds, fnv1aHash(`${n}|${rounds}|${i}`))
    if (!best || next.cost < best.cost) best = next
    if (best.cost <= goal) break
  }
  return best!.plan
}

/** Alle kampene i en Americano, klar til databasen. */
export function buildAmericanoMatchRows(
  tournamentId: string,
  /** Deltager-ids i schedule-rækkefølge (shuffle ved start — ikke join-rækkefølge). */
  participantIds: string[],
  rounds: number,
): AmericanoMatchInsert[] {
  const n = participantIds.length
  if (n < 4 || n > 16) throw new Error(`Americano kræver 4–16 spillere, fik ${n}`)
  return americanoPlan(n, rounds).flatMap((matches, round) =>
    matches.map(([a, b, c, d], court) => ({
      tournament_id: tournamentId,
      round_number: round + 1,
      court_index: court,
      team_a_p1: participantIds[a],
      team_a_p2: participantIds[b],
      team_b_p1: participantIds[c],
      team_b_p2: participantIds[d],
    })))
}
