/**
 * En spillet Americano/Mexicano: vinderen, slutstillingen med ELO og alle kampene, i samme
 * rækkefølge og udseende som en spillet liga (ejeren 23. dec. 2026).
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Trophy } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { AvatarCircle } from '../../components/AvatarCircle'
import { ErrorState } from '../../components/ScreenState'
import { SkeletonRows } from '../../components/ScreenSkeleton'
import { ReportResultErrorButton } from '../../components/ReportResultErrorButton'
import { completionMsForAmericano } from '../../lib/resultErrorReports'
import { americanoPointsPerMatch, americanoStandings, americanoWinners, pointsPerGameText, sameGames } from '../../lib/americanoStandings.js'
import { totalRounds } from '../../lib/americanoRun.js'
import { isGuestPlayer } from '../../lib/matchGuests.js'
import {
  AmericanoMatchList,
  AmericanoStandings,
  SectionHead,
  type AmericanoPerson,
  type AmericanoStandingRow,
} from './AmericanoScoreParts'
import type { AmericanoMatchRow, AmericanoTournament } from './types'

type EloRow = { user_id: string; new_rating: number | null; change: number | null }

const signed = (n: number) => `${n > 0 ? '+' : ''}${n}`

export function AmericanoFinalResults({
  tournament,
  people,
  currentUserId,
  isCreator = false,
  onPlayer,
}: {
  tournament: AmericanoTournament
  people: AmericanoPerson[]
  currentUserId: string
  isCreator?: boolean
  onPlayer: (userId: string, name: string) => void
}) {
  const [matches, setMatches] = useState<AmericanoMatchRow[] | null>(null)
  const [elo, setElo] = useState<Record<string, EloRow>>({})
  const [failed, setFailed] = useState(false)
  const [showMatches, setShowMatches] = useState(false)
  const P = americanoPointsPerMatch(tournament)
  const tournamentId = tournament.id

  const load = useCallback(async () => {
    setFailed(false)
    try {
      const [mRes, eRes] = await Promise.all([
        supabase
          .from('americano_matches')
          .select('*')
          .eq('tournament_id', tournamentId)
          .order('round_number', { ascending: true })
          .order('court_index', { ascending: true }),
        supabase
          .from('americano_elo_history')
          .select('user_id, new_rating, change')
          .eq('tournament_id', tournamentId),
      ])
      if (mRes.error) throw mRes.error
      if (eRes.error) throw eRes.error
      setElo(Object.fromEntries(((eRes.data || []) as EloRow[]).map((row) => [String(row.user_id), row])))
      setMatches((mRes.data || []) as AmericanoMatchRow[])
    } catch (e) {
      console.warn('AmericanoFinalResults load:', e)
      setFailed(true)
    }
  }, [tournamentId])

  useEffect(() => {
    void load()
  }, [load])

  const peopleById = useMemo(() => new Map(people.map((p) => [p.id, p])), [people])
  const myId = people.find((p) => String(p.user_id) === String(currentUserId))?.id ?? null

  if (failed) return <ErrorState title="Resultaterne kunne ikke hentes" onRetry={() => void load()} />
  if (!matches) return <SkeletonRows label="Henter resultater…" rows={3} tall />

  const rows = americanoStandings(people, matches, P, { perGame: true }) as AmericanoStandingRow[]
  // Er tiden løbet ud, eller måtte en stoppe, har alle ikke spillet lige mange kampe.
  const perGame = !sameGames(rows)
  // Med spillere uden appen tæller turneringen ikke i ELO.
  const hasElo = Object.keys(elo).length > 0
  const winners = americanoWinners(rows) as AmericanoStandingRow[]
  const playedRounds = Math.max(0, ...matches.map((m) => m.round_number))

  return (
    <>
      {winners.length > 0 ? (
        <div className="pm-kd-card pm-ld-winner pm-ar-winner">
          <span className="pm-ld-avs" aria-hidden>
            {winners.slice(0, 2).map((row) => (
              <AvatarCircle key={row.id} avatar={peopleById.get(row.id)?.avatar} name={row.name} size={52} emojiSize="22px" guest={isGuestPlayer(peopleById.get(row.id))} />
            ))}
          </span>
          <span className="pm-ld-winner-copy">
            <small><Trophy size={14} aria-hidden /> {winners.length > 1 ? 'Delt førsteplads' : 'Vinder'}</small>
            <b>
              {winners.length > 2
                ? `${winners.length} spillere`
                : winners.map((row) => (row.id === myId ? 'Dig' : row.name)).join(' og ')}
            </b>
            <span>{perGame ? `${pointsPerGameText(winners[0])} point pr. kamp` : `${winners[0].points} point`}</span>
          </span>
        </div>
      ) : null}

      <SectionHead title="Slutstilling">
        {tournament.ended_early ? <span className="pm-ar-after">Efter {playedRounds} af {totalRounds(tournament, people.length, matches)} runder</span> : null}
      </SectionHead>
      <AmericanoStandings
        rows={rows}
        people={peopleById}
        myId={myId}
        column={hasElo ? 'ELO' : 'Kampe'}
        cell={(row) => {
          if (!hasElo) return row.played
          const change = elo[row.userId]?.change
          if (change == null) return '–'
          return <span className={`pm-ar-elo${change > 0 ? ' pm-ar-elo--up' : change < 0 ? ' pm-ar-elo--down' : ''}`}>{signed(change)}</span>
        }}
        note={(row) => {
          const rating = elo[row.userId]?.new_rating
          return rating == null ? '' : `ELO nu ${Math.round(rating)}`
        }}
        perGame={perGame}
        onPlayer={onPlayer}
      />
      {perGame ? <p className="pm-ld-caption">Alle har ikke spillet lige mange kampe, så det er snittet pr. kamp, der tæller.</p> : null}

      {matches.length > 0 ? (
        <button
          type="button"
          className="pm-kd-btn-ghost pm-ld-plan-btn"
          aria-expanded={showMatches}
          onClick={() => setShowMatches((v) => !v)}
        >
          {showMatches ? 'Skjul kampene' : 'Se alle kampe'}
        </button>
      ) : null}
      {showMatches ? (
        <div className="pm-ar-block">
          <AmericanoMatchList
            matches={matches}
            people={peopleById}
            myId={myId}
            pointsPerMatch={P}
            multiCourt={matches.some((m) => m.court_index > 0)}
          />
        </div>
      ) : null}

      {isCreator ? (
        <div className="pm-ld-report">
          <ReportResultErrorButton
            sourceType="americano"
            entityId={tournament.id}
            completedAtMs={completionMsForAmericano(tournament)}
            isCreator={isCreator}
            entityLabel={`Americano · ${tournament.name}`}
          />
        </div>
      ) : null}
    </>
  )
}
