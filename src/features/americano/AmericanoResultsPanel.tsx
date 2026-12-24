/**
 * En Americano/Mexicano, der er i gang: din kamp i runden først, så stillingen og til sidst
 * kampene. Samme rækkefølge og udseende som en liga, der er i gang (ejeren 23. dec. 2026).
 */
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import '../../styles/kampe-liste.css'
import { supabase } from '../../lib/supabase'
import { useConfirm } from '../../lib/ConfirmDialogProvider'
import { ErrorState } from '../../components/ScreenState'
import { SkeletonRows } from '../../components/ScreenSkeleton'
import { countLabel } from '../../lib/danishCount'
import { notifyAmericanoTournamentCompleted } from '../../lib/notifyKampeEntityComplete'
import { TOURNAMENT_ELO_LABEL } from '../../lib/tournamentCopy'
import { useLiveRefetch } from '../../lib/useLiveRefetch'
import { advanceMexicanoRoundIfReady } from '../../lib/mexicanoAdvance.js'
import {
  buildNextMexicanoRoundIfReady,
  getMaxRoundNumber,
  isMexicanoFormat,
  mexicanoRounds,
} from '../../lib/mexicanoSchedule.js'
import { hasGuest } from '../../lib/matchGuests.js'
import { orderParticipantsForSchedule } from '../../lib/americanoParticipantOrder'
import {
  americanoPointsPerMatch,
  americanoStandings,
  currentAmericanoRound,
  isAmericanoMatchDone,
} from '../../lib/americanoStandings.js'
import { getTournamentFormatLabel } from './americanoDisplayUtils'
import {
  AmericanoMatchList,
  AmericanoMyMatch,
  AmericanoScoreModal,
  AmericanoStandings,
  SectionHead,
  isOnCourt,
  type AmericanoPerson,
  type AmericanoStandingRow,
} from './AmericanoScoreParts'
import type { AmericanoMatchRow, AmericanoParticipant, AmericanoTournament } from './types'

type Props = {
  tournament: AmericanoTournament
  /** Deltagerne med navn og billede. */
  people: AmericanoPerson[]
  currentUserId: string
  onSaved: () => void
  showToast: (msg: string) => void
  onProfileStatsRefresh?: () => void
  onPlayer: (userId: string, name: string) => void
  /** Vises lige under din kamp (beskederne). */
  afterMatch?: ReactNode
}

const SAVE_ERRORS: Record<string, string> = {
  already_locked: 'Resultatet er allerede skrevet ind.',
  not_on_court: 'Du spiller ikke i den kamp.',
  tournament_not_playing: 'Turneringen er ikke i gang.',
  not_authenticated: 'Du skal være logget ind.',
  match_not_found: 'Kampen blev ikke fundet.',
  earlier_round_open: 'Runden før skal være færdig først.',
}

function isMissingRpcFunctionError(message: string): boolean {
  return /could not find the function|function .* does not exist|schema cache/i.test(message || '')
}

type AmericanoEloRpcData = {
  success?: boolean
  error?: string
  already_applied?: boolean
  players_updated?: number
  status_updated?: boolean
  /** Med spillere uden appen tæller turneringen ikke i ELO. */
  no_elo?: boolean
}

export function AmericanoResultsPanel({
  tournament,
  people,
  currentUserId,
  onSaved,
  showToast,
  onProfileStatsRefresh,
  onPlayer,
  afterMatch = null,
}: Props) {
  const [participants, setParticipants] = useState<AmericanoParticipant[]>([])
  const [matches, setMatches] = useState<AmericanoMatchRow[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [saving, setSaving] = useState(false)
  const [editing, setEditing] = useState<AmericanoMatchRow | null>(null)
  const [scope, setScope] = useState<'mine' | 'alle'>('mine')
  const ask = useConfirm()

  const P = americanoPointsPerMatch(tournament)
  // Skrivninger til americano_matches/-tournaments er kun for opretteren på RLS-niveau.
  // Admin-redning sker via dedikerede admin-RPC'er, ikke via dette panel.
  const isCreator = String(tournament.creator_id) === String(currentUserId)
  const isMexicano = isMexicanoFormat(tournament.format ?? 'americano')
  const formatLabel = getTournamentFormatLabel(tournament.format)

  const load = useCallback(async () => {
    try {
      const fetchMatches = () =>
        supabase
          .from('americano_matches')
          .select('*')
          .eq('tournament_id', tournament.id)
          .order('round_number', { ascending: true })
          .order('court_index', { ascending: true })
      const [pRes, mRes] = await Promise.all([
        supabase.from('americano_participants').select('*').eq('tournament_id', tournament.id),
        fetchMatches(),
      ])
      if (pRes.error) throw pRes.error
      if (mRes.error) throw mRes.error
      const plist = (pRes.data || []) as AmericanoParticipant[]
      let mlist = (mRes.data || []) as AmericanoMatchRow[]

      if (isCreator && isMexicano) {
        try {
          const advanced = await advanceMexicanoRoundIfReady({
            supabase,
            tournament,
            participantIdsInJoinOrder: orderParticipantsForSchedule(plist, tournament.id),
            matches: mlist,
            showToast,
          })
          if (advanced) {
            const again = await fetchMatches()
            if (!again.error) mlist = (again.data || []) as AmericanoMatchRow[]
          }
        } catch (e) {
          // Resultaterne skal stadig vises. "Start runde N" lader opretteren prøve igen.
          console.warn('advanceMexicanoRoundIfReady:', e)
        }
      }
      setParticipants(plist)
      setMatches(mlist)
      setFailed(false)
    } catch (e) {
      console.warn('AmericanoResultsPanel load:', e)
      setFailed(true)
    }
  }, [tournament, isCreator, isMexicano, showToast])

  useEffect(() => {
    void load()
  }, [load])

  // Resultatet fra den anden bane (og næste runde) dukker op af sig selv.
  useLiveRefetch({
    name: `americano-kampe-${tournament.id}`,
    tables: [{ table: 'americano_matches', filter: `tournament_id=eq.${tournament.id}` }],
    onChange: () => void load(),
  })

  const participantIdsOrdered = useMemo(
    () => orderParticipantsForSchedule(participants, tournament.id),
    [participants, tournament.id],
  )
  const pendingNextMexicanoRound = useMemo(() => {
    if (!isMexicano || !isCreator || !matches) return null
    return buildNextMexicanoRoundIfReady(tournament, participantIdsOrdered, matches, P)
  }, [isMexicano, isCreator, tournament, participantIdsOrdered, matches, P])
  const peopleById = useMemo(() => new Map(people.map((p) => [p.id, p])), [people])

  const saveScore = async (m: AmericanoMatchRow, a: number, b: number) => {
    setSaving(true)
    try {
      if (isCreator) {
        const { error } = await supabase
          .from('americano_matches')
          .update({
            team_a_score: a,
            team_b_score: b,
            results_locked: true,
            updated_at: new Date().toISOString(),
          })
          .eq('id', m.id)
        if (error) throw error
      } else {
        const { data, error } = await supabase.rpc('report_americano_match_score', {
          p_match_id: m.id,
          p_score_a: a,
          p_score_b: b,
        })
        if (error) throw error
        const res = data as { success?: boolean; error?: string } | null
        if (!res?.success) {
          showToast(SAVE_ERRORS[res?.error || ''] || 'Resultatet blev ikke gemt. Prøv igen.')
          await load()
          return
        }
      }
      setEditing(null)
      showToast('Resultatet er gemt.')
      await load()
      onProfileStatsRefresh?.()
      onSaved()
    } catch (e: unknown) {
      console.warn('saveScore:', e)
      showToast('Resultatet blev ikke gemt. Prøv igen.')
    } finally {
      setSaving(false)
    }
  }

  const startNextRound = async () => {
    const rows = pendingNextMexicanoRound
    if (!rows) return
    setSaving(true)
    try {
      const { error } = await supabase.from('americano_matches').insert(rows)
      if (error) throw error
      showToast(`Runde ${rows[0]?.round_number} er klar.`)
      await load()
      onSaved()
    } catch (e: unknown) {
      console.warn('startNextRound:', e)
      showToast('Runden blev ikke startet. Prøv igen.')
    } finally {
      setSaving(false)
    }
  }

  const noElo = hasGuest(participants)

  const completeTournament = async () => {
    const okConfirm = await ask({
      message: noElo
        ? `Afslut ${formatLabel}? Den tæller ikke i ELO, fordi der er spillere uden appen. Det kan ikke fortrydes.`
        : `Afslut ${formatLabel}? ${TOURNAMENT_ELO_LABEL} bliver regnet ud for alle spillere, og det kan ikke fortrydes.`,
      confirmLabel: 'Afslut',
      danger: true,
    })
    if (!okConfirm) return
    setSaving(true)
    try {
      let eloData: AmericanoEloRpcData | null = null
      let eloErrorMessage: string | null = null
      let usedLegacyFallback = false

      const atomicRes = await supabase.rpc('complete_americano_tournament', {
        p_tournament_id: tournament.id,
      })

      if (atomicRes.error && isMissingRpcFunctionError(String(atomicRes.error.message || ''))) {
        usedLegacyFallback = true
        // Backward-compatible fallback if DB migration is not applied yet.
        const nowIso = new Date().toISOString()
        const { error } = await supabase
          .from('americano_tournaments')
          .update({ status: 'completed', updated_at: nowIso, completed_at: nowIso })
          .eq('id', tournament.id)
        if (error) throw error

        const legacyRes = await supabase.rpc('apply_americano_elo_for_tournament', {
          p_tournament_id: tournament.id,
        })
        eloData = legacyRes.data as AmericanoEloRpcData | null
        eloErrorMessage = legacyRes.error?.message ?? null
      } else {
        eloData = atomicRes.data as AmericanoEloRpcData | null
        eloErrorMessage = atomicRes.error?.message ?? null
      }

      if (eloErrorMessage) {
        console.warn('Americano ELO rpc error:', eloErrorMessage)
        if (usedLegacyFallback) {
          showToast(`Americano/Mexicano afsluttet. ${TOURNAMENT_ELO_LABEL} kunne ikke opdateres endnu. Prøv igen senere.`)
        } else {
          throw new Error(eloErrorMessage)
        }
      } else if (eloData?.error) {
        console.warn('Americano ELO:', eloData.error)
        showToast(`Americano/Mexicano afsluttet. ${TOURNAMENT_ELO_LABEL} kunne ikke beregnes endnu. Prøv igen senere.`)
      } else if (eloData?.success && !eloData.no_elo) {
        const playersUpdated = Number(eloData.players_updated) || 0
        if (eloData.already_applied) {
          showToast(`Americano/Mexicano afsluttet. ${TOURNAMENT_ELO_LABEL} var allerede beregnet.`)
        } else {
          showToast(`Americano/Mexicano afsluttet. ${TOURNAMENT_ELO_LABEL} opdateret for ${playersUpdated} spillere.`)
        }
      } else {
        showToast(`${formatLabel} er afsluttet.`)
      }
      onProfileStatsRefresh?.()
      void notifyAmericanoTournamentCompleted(tournament, currentUserId, { noElo })
      onSaved()
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e)
      console.warn('completeTournament:', msg)
      showToast('Turneringen blev ikke afsluttet. Prøv igen.')
    } finally {
      setSaving(false)
    }
  }

  if (failed && !matches) {
    return <ErrorState title="Kampene kunne ikke hentes" onRetry={() => void load()} />
  }
  if (!matches) return <SkeletonRows label="Henter kampe…" rows={3} tall />

  const myId = people.find((p) => String(p.user_id) === String(currentUserId))?.id ?? null
  const round = currentAmericanoRound(matches)
  const roundMatches = matches.filter((m) => m.round_number === round)
  const myMatch = roundMatches.find((m) => isOnCourt(m, myId)) ?? null
  const myMatchDone = myMatch != null && isAmericanoMatchDone(myMatch)
  const othersInRound = roundMatches.filter((m) => m !== myMatch)
  const missing = roundMatches.filter((m) => !isAmericanoMatchDone(m)).length
  const multiCourt = matches.some((m) => m.court_index > 0)
  const mine = matches.filter((m) => isOnCourt(m, myId))
  const canChoose = mine.length > 0 && mine.length < matches.length
  const shown = canChoose && scope === 'mine' ? mine : matches
  const rows = americanoStandings(people, matches, P) as AmericanoStandingRow[]
  const lastDone = Math.max(0, ...matches.filter(isAmericanoMatchDone).map((m) => m.round_number))

  // Mexicano laver én runde ad gangen, så "ingen åbne kampe" er ikke det samme som færdig.
  const plannedRounds = isMexicano
    ? mexicanoRounds(tournament, participantIdsOrdered.length)
    : getMaxRoundNumber(matches)
  const allPlayed = matches.length > 0 && round == null && getMaxRoundNumber(matches) >= plannedRounds
  const nextRound = getMaxRoundNumber(matches) + 1
  const playedRounds = (round ?? nextRound) - 1

  const waitForOthers = multiCourt
    ? 'Næste runde går i gang, når alle baner har et resultat.'
    : 'Næste runde går i gang, når kampen har et resultat.'
  const lead = (() => {
    if (matches.length === 0) return 'Kampene er ikke lagt endnu.'
    if (allPlayed) {
      return isCreator
        ? noElo ? 'Afslut turneringen, så alle kan se, hvem der vandt.' : 'Afslut turneringen, så ELO bliver regnet ud.'
        : 'Den, der har oprettet turneringen, afslutter den.'
    }
    if (round == null) {
      return isCreator
        ? `Runde ${nextRound - 1} er spillet.`
        : `Runde ${nextRound} kommer, når den, der har oprettet turneringen, åbner siden.`
    }
    if (myMatch && !myMatchDone) return ''
    if (myMatch) return waitForOthers
    return myId ? `Du sidder over i denne runde. ${waitForOthers}` : ''
  })()

  return (
    <>
      <SectionHead
        title={round == null ? (allPlayed ? 'Alle runder er spillet' : `Runde ${nextRound}`) : myMatch ? `Din kamp i runde ${round}` : `Runde ${round}`}
      >
        {myMatch && multiCourt ? <span className="pm-kd-tag pm-kd-tag--navy">Bane {myMatch.court_index + 1}</span> : null}
      </SectionHead>
      {myMatch ? <AmericanoMyMatch match={myMatch} people={peopleById} myId={myId} pointsPerMatch={P} /> : null}
      {lead ? <p className={`pm-kd-next-step ${myMatch ? 'pm-ld-next-step' : 'pm-ar-wait'}`}>{lead}</p> : null}
      {myMatch && !myMatchDone ? (
        <button type="button" className="pm-kd-primary pm-ar-block" disabled={saving} onClick={() => setEditing(myMatch)}>
          Indtast resultat
        </button>
      ) : null}
      {isCreator && allPlayed ? (
        <button type="button" className="pm-kd-primary" disabled={saving} onClick={() => void completeTournament()}>
          Afslut turneringen
        </button>
      ) : null}
      {pendingNextMexicanoRound ? (
        <button type="button" className="pm-kd-primary" disabled={saving} onClick={() => void startNextRound()}>
          Start runde {pendingNextMexicanoRound[0]?.round_number}
        </button>
      ) : null}

      {isCreator && othersInRound.length > 0 ? (
        <>
          <SectionHead title={myMatch ? 'Resten af runden' : 'Kampene i runden'}>
            {missing > 0 ? <span className="pm-kd-tag pm-kd-tag--amber">{countLabel(missing, 'resultat', 'resultater')} mangler</span> : null}
          </SectionHead>
          <AmericanoMatchList
            matches={othersInRound}
            people={peopleById}
            myId={myId}
            pointsPerMatch={P}
            multiCourt={multiCourt}
            showRounds={false}
            onEdit={setEditing}
          />
        </>
      ) : null}

      {afterMatch ? <div className="pm-ar-block">{afterMatch}</div> : null}

      <SectionHead title="Stilling">
        {playedRounds > 0 ? <span className="pm-ar-after">Efter {playedRounds} af {plannedRounds} runder</span> : null}
      </SectionHead>
      <AmericanoStandings
        rows={rows}
        people={peopleById}
        myId={myId}
        column="Kampe"
        cell={(row) => row.played}
        note={(row) => (row.lastRound == null ? '' : `+${row.lastRound} i runde ${lastDone}`)}
        onPlayer={onPlayer}
      />
      <p className="pm-ld-caption">Man får alle de point, ens hold vinder i kampene.</p>

      {matches.length > 0 ? (
        <>
          <SectionHead title="Kampe" />
          {canChoose ? (
            <div className="pm-kampe-seg pm-ar-seg" role="group" aria-label="Hvilke kampe">
              <button type="button" aria-pressed={scope === 'mine'} onClick={() => setScope('mine')}>Mine kampe</button>
              <button type="button" aria-pressed={scope === 'alle'} onClick={() => setScope('alle')}>Alle kampe</button>
            </div>
          ) : null}
          <AmericanoMatchList
            matches={shown}
            people={peopleById}
            myId={myId}
            pointsPerMatch={P}
            currentRound={round}
            multiCourt={multiCourt}
            highlight={shown !== mine && canChoose}
            onEdit={isCreator ? setEditing : undefined}
          />
        </>
      ) : null}

      {editing ? (
        <AmericanoScoreModal
          key={editing.id}
          match={editing}
          people={peopleById}
          myId={myId}
          pointsPerMatch={P}
          multiCourt={multiCourt}
          busy={saving}
          onSave={(a, b) => void saveScore(editing, a, b)}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </>
  )
}
