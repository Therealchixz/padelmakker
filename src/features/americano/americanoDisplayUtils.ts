import { isAmericanoMatchDone } from '../../lib/americanoStandings.js'
import type { AmericanoTournament } from './types'
import { formatAmericanoDurationLabel } from '../../lib/americanoPlayedDuration.js'

export {
  computeAmericanoPlayedDurationMinutes,
  formatAmericanoDurationLabel,
} from '../../lib/americanoPlayedDuration.js'

import { getMexicanoTotalRounds } from '../../lib/mexicanoSchedule.js'
import {
  americanoBaseRounds,
  americanoTotalRounds,
  benchCountPerRound,
  recommendedCourtsPerRound,
} from '../../lib/americanoRoundRobinSchedule'
export { benchCountPerRound, americanoBaseRounds, americanoTotalRounds, recommendedCourtsPerRound }

/** Legacy default — brug estimateMinutesPerRound(points) til nye estimater. */
export const MIN_PER_ROUND = 12

/** Grov minutter pr. runde efter pointformat (inkl. skift/pause). */
export function estimateMinutesPerRound(pointsPerMatch: number): number {
  if (pointsPerMatch === 32) return 16
  if (pointsPerMatch === 24) return 12
  return 9
}

export function formatEstimatedDuration(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes <= 0) return '—'
  if (minutes >= 60) {
    const h = Math.floor(minutes / 60)
    const m = minutes % 60
    return m > 0 ? `ca. ${h} t ${m} min` : `ca. ${h} t`
  }
  return `ca. ${minutes} min`
}

export type CreateFormSchedulePreview = {
  format: AmericanoTournament['format']
  effectiveCourts: number
  normalRounds: number
  longRounds: number
  selectedRounds: number
  bench: number
  minPerRound: number
  estNormalMin: number
  estLongMin: number
  estSelectedMin: number
  estSelectedLabel: string
  lengthLabel: 'Normal' | 'Lang'
}

/** Forhåndsvisning i opret-form: runder + tid ud fra alle valg. */
export function getCreateFormSchedulePreview(input: {
  format: AmericanoTournament['format']
  playerSlots: number
  courtsPerRound: number
  opponentPasses: number
  pointsPerMatch: number
}): CreateFormSchedulePreview {
  const format = input.format ?? 'americano'
  const playerSlots = Math.max(4, Number(input.playerSlots) || 6)
  const courts = Math.max(1, Number(input.courtsPerRound) || 1)
  const effectiveCourts = Math.max(recommendedCourtsPerRound(playerSlots), courts)
  const passes = Number(input.opponentPasses) === 2 ? 2 : 1
  const points = Number(input.pointsPerMatch) || 16
  const minPerRound = estimateMinutesPerRound(points)
  const bench = benchCountPerRound(playerSlots, effectiveCourts)

  const normalRounds =
    format === 'mexicano'
      ? getMexicanoTotalRounds(playerSlots, 1)
      : americanoBaseRounds(playerSlots, effectiveCourts)
  const longRounds =
    format === 'mexicano'
      ? getMexicanoTotalRounds(playerSlots, 2)
      : americanoTotalRounds(playerSlots, effectiveCourts, 2)
  const selectedRounds = passes === 2 ? longRounds : normalRounds

  const estSelectedMin = selectedRounds * minPerRound
  return {
    format,
    effectiveCourts,
    normalRounds,
    longRounds,
    selectedRounds,
    bench,
    minPerRound,
    estNormalMin: normalRounds * minPerRound,
    estLongMin: longRounds * minPerRound,
    estSelectedMin,
    estSelectedLabel: formatEstimatedDuration(estSelectedMin),
    lengthLabel: passes === 2 ? 'Lang' : 'Normal',
  }
}

export function getAmericanoTournamentMeta(
  tournament: Pick<
    AmericanoTournament,
    'player_slots' | 'opponent_passes' | 'courts_per_round' | 'points_per_match' | 'format'
  >,
) {
  const preview = getCreateFormSchedulePreview({
    format: tournament.format ?? 'americano',
    playerSlots: Number(tournament.player_slots) || 5,
    courtsPerRound: Number(tournament.courts_per_round) || 1,
    opponentPasses: Number(tournament.opponent_passes) || 1,
    pointsPerMatch: Number(tournament.points_per_match) || 16,
  })
  const maxPlayers = Number(tournament.player_slots) || 5
  return {
    maxPlayers,
    totalRounds: preview.selectedRounds,
    estMinutes: preview.estSelectedMin,
    courts: preview.effectiveCourts,
    bench: preview.bench,
  }
}

function courtsLabel(courts: number) {
  return courts === 1 ? '1 bane' : `${courts} baner`
}

function benchLabel(bench: number) {
  if (bench <= 0) return null
  return bench === 1 ? '1 spiller sidder over' : `${bench} spillere sidder over`
}

/** Detail-sheet: tydelig hovedlinje + undertekst for bænk. */
export function formatCourtsBenchDetail(courts: number, bench: number) {
  const benchPart = benchLabel(bench)
  if (!benchPart) {
    return {
      primary: courtsLabel(courts),
      secondary: 'Alle spillere er på banen',
      ariaLabel: `${courtsLabel(courts)} pr. runde — alle spillere er på banen (4 spillere pr. bane)`,
    }
  }
  return {
    primary: courtsLabel(courts),
    secondary: `${benchPart} · 4 spillere pr. bane (2v2)`,
    ariaLabel: `${courtsLabel(courts)} pr. runde — ${benchPart} · 4 spillere pr. bane (2v2)`,
  }
}

export function getAmericanoDurationLabel(
  status: 'registration' | 'playing' | 'completed',
  playedDurationMinutes: number | null | undefined,
  estMinutes: number,
) {
  if (status === 'completed') {
    return formatAmericanoDurationLabel(playedDurationMinutes ?? null, estMinutes)
  }
  return formatAmericanoDurationLabel(null, estMinutes)
}

export function getTournamentFormatLabel(
  format: AmericanoTournament['format'] | null | undefined,
) {
  return format === 'mexicano' ? 'Mexicano' : 'Americano'
}

export function resolveAmericanoCourtName(
  courtId: string | null | undefined,
  courts: { id: string; name: string }[],
  /** Navnet, når banen ikke er i courts (center fra listen eller skrevet selv). */
  courtName?: string | null
) {
  const hit = courtId ? courts.find((c) => String(c.id) === String(courtId)) : null
  const name = hit?.name?.trim() || String(courtName || '').trim()
  if (name) return name
  return courtId ? 'Padelbane' : 'Bane ikke valgt'
}

/** "13:30–15:30" ud fra starttid og varighed — samme tidsrum som på 2v2-kampe. */
export function tournamentTimeLabel(timeSlot?: string | null, durationMinutes?: number | null): string | null {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(timeSlot || ''))
  if (!m) return null
  const start = Number(m[1]) * 60 + Number(m[2])
  const startLabel = `${m[1].padStart(2, '0')}:${m[2]}`
  const dur = Number(durationMinutes)
  if (!Number.isFinite(dur) || dur <= 0) return `Kl. ${startLabel}`
  const end = start + dur
  const endLabel = `${String(Math.floor(end / 60) % 24).padStart(2, '0')}:${String(end % 60).padStart(2, '0')}`
  return `${startLabel}–${endLabel}`
}

export function playerInitials(name: string) {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((s) => s[0]?.toUpperCase() || '')
      .join('') || '?'
  )
}

type MatchRow = {
  round_number: number
  team_a_score: number | null
  team_b_score: number | null
  results_locked?: boolean | null
}

/** Antal planlagte runder + gennemførte runder ud fra faktiske kampe i DB. */
export function getAmericanoRoundProgressFromMatches(matches: MatchRow[]) {
  if (!matches.length) return null
  const byRound = new Map<number, MatchRow[]>()
  for (const m of matches) {
    const rn = Number(m.round_number) || 0
    if (rn <= 0) continue
    const list = byRound.get(rn) || []
    list.push(m)
    byRound.set(rn, list)
  }
  if (byRound.size === 0) return null
  const totalRounds = Math.max(...byRound.keys())
  let completedRounds = 0
  for (const roundMatches of byRound.values()) {
    if (roundMatches.length > 0 && roundMatches.every((m) => isAmericanoMatchDone(m))) {
      completedRounds += 1
    }
  }
  return {
    totalRounds,
    completedRounds,
    liveRound: computeAmericanoActiveRound(matches),
  }
}

/**
 * Hvor mange runder turneringen har. Americano lægger alle runder fra start, men Mexicano
 * laver én ad gangen, så dér er antallet af runder i databasen ikke det planlagte.
 */
export function shownTotalRounds(
  format: AmericanoTournament['format'],
  plannedRounds: number,
  progress: { totalRounds: number } | null | undefined,
): number {
  if (!progress) return plannedRounds
  return format === 'mexicano' ? Math.max(plannedRounds, progress.totalRounds) : progress.totalRounds
}

/** Kompakt live-badge (undgår overlap med statusbar på små skærme). */
export function formatAmericanoLiveRoundLabel(liveRound: number, totalRounds: number): string {
  return `Runde ${liveRound}/${totalRounds}`
}

/** Turnerings-ELO til visning: profilfelt er sandheden; historik er fallback. */
export function resolveAmericanoEloDisplay(
  profileRating: unknown,
  historyRows: Array<{ new_rating?: unknown }> | null | undefined,
): number {
  if (profileRating != null && Number.isFinite(Number(profileRating))) {
    return Math.round(Number(profileRating))
  }
  const rows = historyRows ?? []
  if (rows.length > 0) {
    const last = rows[rows.length - 1]
    if (last?.new_rating != null && Number.isFinite(Number(last.new_rating))) {
      return Math.round(Number(last.new_rating))
    }
  }
  return 1000
}

/** Første runde uden låst resultat — bruges til live-badge på listekort. */
export function computeAmericanoActiveRound(matches: MatchRow[]) {
  const sorted = [...matches].sort((a, b) => {
    if (a.round_number !== b.round_number) return a.round_number - b.round_number
    return 0
  })
  for (const m of sorted) {
    if (!isAmericanoMatchDone(m)) return m.round_number
  }
  if (sorted.length === 0) return null
  return sorted[sorted.length - 1]?.round_number ?? null
}
