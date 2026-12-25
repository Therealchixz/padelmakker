/**
 * En Americano/Mexicano, der er i gang: din kamp i runden først, så stillingen og til sidst
 * kampene. Samme rækkefølge og udseende som en liga, der er i gang (ejeren 23. dec. 2026).
 *
 * Alt, der gemmes, går gennem americanoRun.js, så det tåler dårligt net og to tryk (ejeren 24. dec. 2026).
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import '../../styles/kampe-liste.css'
import { supabase } from '../../lib/supabase'
import { useConfirm } from '../../lib/ConfirmDialogProvider'
import { ErrorState } from '../../components/ScreenState'
import { SkeletonRows } from '../../components/ScreenSkeleton'
import { benchText, completeAmericano, reportAmericanoScore, totalRounds } from '../../lib/americanoRun.js'
import { countLabel } from '../../lib/danishCount'
import { notifyAmericanoTournamentCompleted } from '../../lib/notifyKampeEntityComplete'
import { TOURNAMENT_ELO_LABEL } from '../../lib/tournamentCopy'
import { useLiveRefetch } from '../../lib/useLiveRefetch'
import { withTimeout } from '../../lib/withTimeout.js'
import { hasGuest } from '../../lib/matchGuests.js'
import { shortNames } from '../../lib/americanoPlayers.js'
import {
  americanoPointsPerMatch,
  americanoStandings,
  currentAmericanoRound,
  isAmericanoMatchDone,
} from '../../lib/americanoStandings.js'
import { getTournamentFormatLabel } from './americanoDisplayUtils'
import { AmericanoHostTools } from './AmericanoHostTools'
import {
  AmericanoMatchList,
  AmericanoMyMatch,
  AmericanoScoreModal,
  AmericanoStandings,
  SectionHead,
  isOnCourt,
  matchTeams,
  type AmericanoPerson,
  type AmericanoStandingRow,
} from './AmericanoScoreParts'
import type { AmericanoMatchRow, AmericanoTournament } from './types'

type Props = {
  tournament: AmericanoTournament
  /** Deltagerne med navn og billede. */
  people: AmericanoPerson[]
  currentUserId: string
  /** Opretteren eller en admin: må rette resultater, slutte før tid og lægge runderne om. */
  isHost: boolean
  /** Noget er gemt. `now`: det, der er ændret på selve turneringen. */
  onSaved: (now?: Partial<AmericanoTournament>) => void
  showToast: (msg: string, type?: 'success' | 'error' | 'info') => void
  onProfileStatsRefresh?: () => void
  onPlayer: (userId: string, name: string) => void
  /** Runden, der spilles nu, så mærket øverst på siden siger det samme som kampene. */
  onRound: (round: number) => void
  /** Vises lige under din kamp (beskederne). */
  afterMatch?: ReactNode
}

/** Så tit hentes kampene, også når ændringerne ikke kommer af sig selv på nettet i hallen. */
const REFRESH_MS = 20000

export function AmericanoResultsPanel({
  tournament,
  people,
  currentUserId,
  isHost,
  onSaved,
  showToast,
  onProfileStatsRefresh,
  onPlayer,
  onRound,
  afterMatch = null,
}: Props) {
  const [stopped, setStopped] = useState<Set<string>>(new Set())
  const [matches, setMatches] = useState<AmericanoMatchRow[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [saving, setSaving] = useState(false)
  const [editing, setEditing] = useState<AmericanoMatchRow | null>(null)
  const [problem, setProblem] = useState('')
  const [scope, setScope] = useState<'mine' | 'alle'>('mine')
  const ask = useConfirm()
  /** Et langsomt svar må ikke lægge sig oven i et nyere. */
  const asked = useRef(0)
  const shown = useRef(0)

  const P = americanoPointsPerMatch(tournament)
  const formatLabel = getTournamentFormatLabel(tournament.format)
  const tournamentId = tournament.id

  const load = useCallback(async () => {
    asked.current += 1
    const turn = asked.current
    try {
      const [pRes, mRes] = await withTimeout(Promise.all([
        supabase.from('americano_participants').select('id, stopped').eq('tournament_id', tournamentId),
        supabase
          .from('americano_matches')
          .select('*')
          .eq('tournament_id', tournamentId)
          .order('round_number', { ascending: true })
          .order('court_index', { ascending: true }),
      ]), 15000)
      if (pRes.error) throw pRes.error
      if (mRes.error) throw mRes.error
      if (turn < shown.current) return
      shown.current = turn
      setStopped(new Set((pRes.data || []).filter((p) => p.stopped).map((p) => String(p.id))))
      setMatches((mRes.data || []) as AmericanoMatchRow[])
      setFailed(false)
    } catch (e) {
      console.warn('AmericanoResultsPanel load:', e)
      setFailed(true)
    }
  }, [tournamentId])

  useEffect(() => {
    void load()
  }, [load])

  // Resultatet fra den anden bane (og næste runde) dukker op af sig selv.
  useLiveRefetch({
    name: `americano-kampe-${tournament.id}`,
    tables: [{ table: 'americano_matches', filter: `tournament_id=eq.${tournament.id}` }],
    onChange: () => void load(),
    everyMs: REFRESH_MS,
  })

  const everyone = useMemo(() => people.map((p) => ({ ...p, stopped: stopped.has(p.id) })), [people, stopped])
  const peopleById = useMemo(() => new Map(everyone.map((p) => [p.id, p])), [everyone])
  const short = useMemo(() => shortNames(everyone), [everyone])

  const nowRound = matches?.length ? currentAmericanoRound(matches) ?? Math.max(...matches.map((m) => m.round_number)) : null
  const tellRound = useRef(onRound)
  useEffect(() => {
    tellRound.current = onRound
  })
  useEffect(() => {
    if (nowRound != null) tellRound.current(nowRound)
  }, [nowRound])

  const openScore = (match: AmericanoMatchRow) => {
    setProblem('')
    setEditing(match)
  }

  const saveScore = async (m: AmericanoMatchRow, a: number, b: number) => {
    setSaving(true)
    setProblem('')
    try {
      await reportAmericanoScore(supabase, m.id, a, b)
      // Resultatet står der med det samme, og et svar, der er på vej fra før, tæller ikke.
      asked.current += 1
      shown.current = asked.current
      setMatches((prev) => prev?.map((x) => (
        x.id === m.id ? { ...x, team_a_score: a, team_b_score: b, results_locked: true } : x
      )) ?? prev)
      setEditing(null)
      showToast('Resultatet er gemt.', 'success')
      onProfileStatsRefresh?.()
      onSaved()
    } catch (e: unknown) {
      const { message, code } = e as { message: string; code: string }
      if (!code || code === 'net') {
        setProblem(message)
      } else {
        // En anden nåede det først, eller kampene er lagt om: vis, hvordan det ser ud nu.
        setEditing(null)
        showToast(message, 'error')
        if (code === 'tournament_not_playing') onSaved()
      }
    } finally {
      setSaving(false)
      void load()
    }
  }

  const noElo = hasGuest(everyone)

  /** `question`: tiden er gået, og turneringen slutter før den sidste runde. */
  const complete = async (question = '') => {
    const okConfirm = await ask({
      message: question || (noElo
        ? `Afslut ${formatLabel}? Den tæller ikke i ELO, fordi der er spillere uden appen. Det kan ikke fortrydes.`
        : `Afslut ${formatLabel}? ${TOURNAMENT_ELO_LABEL} bliver regnet ud for alle spillere, og det kan ikke fortrydes.`),
      confirmLabel: 'Afslut',
      danger: true,
    })
    if (!okConfirm) return
    setSaving(true)
    try {
      const done = await completeAmericano(supabase, tournament.id, question !== '')
      showToast(
        done.no_elo
          ? `${formatLabel} er afsluttet.`
          : `${formatLabel} er afsluttet, og ${TOURNAMENT_ELO_LABEL} er regnet ud.`,
        'success',
      )
      onProfileStatsRefresh?.()
      if (done.status_updated) void notifyAmericanoTournamentCompleted(tournament, currentUserId, { noElo: Boolean(done.no_elo) })
      onSaved({ status: 'completed', ended_early: question !== '', completed_at: new Date().toISOString() })
    } catch (e: unknown) {
      showToast((e as Error).message, 'error')
      void load()
    } finally {
      setSaving(false)
    }
  }

  if (failed && !matches) {
    return <ErrorState title="Kampene kunne ikke hentes" onRetry={() => void load()} />
  }
  if (!matches) return <SkeletonRows label="Henter kampe…" rows={3} tall />

  const myId = everyone.find((p) => String(p.user_id) === String(currentUserId))?.id ?? null
  const iStopped = myId != null && stopped.has(myId)
  const lastRound = Math.max(0, ...matches.map((m) => Number(m.round_number)))
  const total = totalRounds(tournament, everyone.length, matches)
  const round = currentAmericanoRound(matches)
  const allPlayed = matches.length > 0 && round == null && lastRound >= total
  const roundMatches = matches.filter((m) => m.round_number === round)
  const myMatch = roundMatches.find((m) => isOnCourt(m, myId)) ?? null
  const myMatchDone = myMatch != null && isAmericanoMatchDone(myMatch)
  const othersInRound = roundMatches.filter((m) => m !== myMatch)
  const missing = roundMatches.filter((m) => !isAmericanoMatchDone(m)).length
  const multiCourt = matches.some((m) => m.court_index > 0)
  const mine = matches.filter((m) => isOnCourt(m, myId))
  const canChoose = mine.length > 0 && mine.length < matches.length
  const listed = canChoose && scope === 'mine' ? mine : matches
  const rows = americanoStandings(everyone, matches, P, { perGame: stopped.size > 0 }) as AmericanoStandingRow[]
  const lastDone = Math.max(0, ...matches.filter(isAmericanoMatchDone).map((m) => m.round_number))
  const playedRounds = round == null ? lastRound : round - 1

  const canEdit = (m: AmericanoMatchRow) => {
    if (isAmericanoMatchDone(m)) return isHost
    if (m.round_number !== round) return false
    // Er ingen på banen på appen, kan en af de andre skrive resultatet ind.
    return isHost || isOnCourt(m, myId) || (myId != null && !matchTeams(m).flat().some((id) => peopleById.get(id)?.user_id))
  }

  const bench = everyone.filter((p) => p.id !== myId)
  const sitting = roundMatches.length > 0
    ? benchText(myId && !iStopped ? [{ id: myId }, ...bench] : bench, roundMatches, (id: string) => (id === myId ? 'dig' : short.get(id) || '?'))
    : ''
  const waitForOthers = multiCourt
    ? 'Næste runde går i gang, når alle baner har et resultat.'
    : 'Næste runde går i gang, når kampen har et resultat.'
  const lead = (() => {
    if (matches.length === 0) return 'Kampene er ikke lagt endnu.'
    if (allPlayed) {
      if (!isHost && !myId) return ''
      return noElo ? 'Afslut turneringen, så alle kan se, hvem der vandt.' : 'Afslut turneringen, så ELO bliver regnet ud.'
    }
    if (round == null) return 'Kampene er på vej.'
    if (myMatch && !myMatchDone) return ''
    const next = round < total ? waitForOthers : ''
    if (myMatch) return next || 'Det var den sidste runde. Nu mangler kun de andre baner.'
    if (!myId || iStopped) return ''
    return `Du sidder over i denne runde. ${next}`.trim()
  })()

  return (
    <>
      <SectionHead
        title={round == null ? (allPlayed ? 'Alle runder er spillet' : `Runde ${lastRound + 1}`) : myMatch ? `Din kamp i runde ${round}` : `Runde ${round}`}
      >
        {myMatch && multiCourt ? <span className="pm-kd-tag pm-kd-tag--navy">Bane {myMatch.court_index + 1}</span> : null}
      </SectionHead>
      {myMatch ? <AmericanoMyMatch match={myMatch} people={peopleById} myId={myId} pointsPerMatch={P} /> : null}
      {lead ? <p className={`pm-kd-next-step ${myMatch ? 'pm-ld-next-step' : 'pm-ar-wait'}`}>{lead}</p> : null}
      {myMatch && !myMatchDone ? (
        <button type="button" className="pm-kd-primary pm-ar-block" disabled={saving} onClick={() => openScore(myMatch)}>
          Indtast resultat
        </button>
      ) : null}
      {allPlayed && (isHost || myId) ? (
        <button type="button" className="pm-kd-primary" disabled={saving} onClick={() => void complete()}>
          Afslut turneringen
        </button>
      ) : null}

      {othersInRound.length > 0 ? (
        <>
          <SectionHead title={myMatch ? 'Resten af runden' : othersInRound.length > 1 ? 'Kampene i runden' : 'Kampen i runden'}>
            {missing > 0 && multiCourt ? <span className="pm-kd-tag pm-kd-tag--amber">{countLabel(missing, 'resultat', 'resultater')} mangler</span> : null}
          </SectionHead>
          <AmericanoMatchList
            matches={othersInRound}
            people={peopleById}
            myId={myId}
            pointsPerMatch={P}
            multiCourt={multiCourt}
            showRounds={false}
            canEdit={canEdit}
            onEdit={openScore}
          />
        </>
      ) : null}
      {sitting && sitting !== 'dig' ? <p className="pm-ld-caption">Sidder over: {sitting}</p> : null}

      {afterMatch ? <div className="pm-ar-block">{afterMatch}</div> : null}

      <SectionHead title="Stilling">
        {playedRounds > 0 ? <span className="pm-ar-after">Efter {playedRounds} af {total} runder</span> : null}
      </SectionHead>
      <AmericanoStandings
        rows={rows}
        people={peopleById}
        myId={myId}
        column="Kampe"
        cell={(row) => row.played}
        note={(row) => (row.lastRound == null ? '' : `+${row.lastRound} i runde ${lastDone}`)}
        perGame={stopped.size > 0}
        onPlayer={onPlayer}
      />
      <p className="pm-ld-caption">
        {stopped.size > 0 ? 'Alle spiller ikke lige mange kampe, så det er snittet pr. kamp, der tæller.' : 'Man får alle de point, ens hold vinder i kampene.'}
      </p>

      {isHost ? (
        <AmericanoHostTools
          tournament={tournament}
          people={everyone}
          matches={matches}
          total={total}
          allPlayed={allPlayed}
          myId={myId}
          busy={saving}
          setBusy={setSaving}
          onEndEarly={(question) => void complete(question)}
          onChanged={(now) => {
            void load()
            onSaved(now)
          }}
          showToast={showToast}
        />
      ) : null}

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
            matches={listed}
            people={peopleById}
            myId={myId}
            pointsPerMatch={P}
            currentRound={round}
            multiCourt={multiCourt}
            highlight={listed !== mine && canChoose}
            canEdit={canEdit}
            onEdit={openScore}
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
          problem={problem}
          onSave={(a, b) => void saveScore(editing, a, b)}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </>
  )
}
