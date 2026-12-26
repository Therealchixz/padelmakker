import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { ChevronDown, ChevronUp, Trash2, Pencil } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../lib/AuthContext'
import { useConfirm } from '../../lib/ConfirmDialogProvider'
import { levelWarning } from '../../lib/matchLevelWarning.js'
import { leaveForm, useGoBack } from '../../lib/useCloseOnBack'
import { fetchCourtsCached } from '../../lib/courtsCache'
import { isScreenLoaded, markScreenLoaded, useScreenState } from '../../lib/screenCache.js'
import { fetchProfilesByIdMap } from '../../lib/profileQueries'
import { fetchRowsInChunks } from '../../lib/supabaseChunkFetch'
import { CreateAmericanoTournamentForm } from './CreateAmericanoTournamentForm'
import { CreatedTournamentReceipt } from './CreatedTournamentReceipt'
import { AddPlayersModal } from './AddPlayersModal'
import { AmericanoChatPanel } from './AmericanoChatPanel'
import { EditAmericanoModal } from './EditAmericanoModal'
import { canEditTournament, tournamentEditChatMessage, tournamentEditNotificationBody } from '../../lib/americanoEdit.js'
import { getMatchVenueOptions } from '../../lib/matchVenueOptions'
import { sendAmericanoMessage } from '../../lib/americanoChatUtils'
import { createNotificationsForUsers } from '../../lib/notifications'
import { AmericanoFinalResults } from './AmericanoFinalResults'
import { AmericanoResultsPanel } from './AmericanoResultsPanel'
import { AmericanoListCard } from './AmericanoListCard'
import { AmericanoDetailSheet, type AmericanoDetailPlayer } from './AmericanoDetailSheet'
import {
  getAmericanoRoundProgressFromMatches,
  getTournamentFormatLabel,
  resolveAmericanoCourtName,
} from './americanoDisplayUtils'
import { computeAmericanoPlayedDurationMinutes } from '../../lib/americanoPlayedDuration.js'
import { isMexicanoFormat } from '../../lib/mexicanoSchedule.js'
import { startAmericano } from '../../lib/americanoRun.js'
import {
  addAmericanoPlayers,
  answerAmericanoSeat,
  isWaitingPlayer,
  playerNote,
  tellApart,
  type NewPlayer,
} from '../../lib/americanoPlayers.js'
import { firstNameOrDeleted } from '../../lib/deletedPlayer.js'
import { isGuestPlayer } from '../../lib/matchGuests.js'
import type { AmericanoTournament } from './types'
import { formatMatchDateDa, formatTimeSlotDa, copenhagenTodayYmd } from '../../lib/matchDisplayUtils'
import {
  KampeDayList,
  KampeFilterEmpty,
  KampeListHead,
  KampeListSkeleton,
  KampeOwn,
  KampeSection,
} from '../../components/kampe/KampeListParts'
import { KampeDetailState } from '../../components/kampe/KampeDetailState'
import { EmptyState, ErrorState, HelpBox } from '../../components/ScreenState'
import { REFRESH_FAILED_TOAST, mapUserFacingError } from '../../lib/userFacingErrors'
import { useLiveRefetch } from '../../lib/useLiveRefetch'
import { americanoStartQuestion, isStartDay } from '../../lib/americanoStart.js'
import { countLabel } from '../../lib/danishCount'
import { whenKey } from '../../lib/kampeDayGroups.js'
import { venueDistanceLabel } from '../../lib/venueCoords.js'
import { btn, theme } from '../../lib/platformTheme'
import { notifyAmericanoTournamentFull } from '../../lib/notifyKampeEntityFull'
import { notifyAmericanoTournamentStarted } from '../../lib/notifyKampeEntityStarted'
import {
  notifyAmericanoSpotOpened,
  notifyAmericanoTournamentCancelled,
} from '../../lib/notifyKampeEntityRoster'
import {
  AMERICANO_RULES,
  TOURNAMENT_EMPTY,
  TOURNAMENT_LOAD_ERROR_TITLE,
  TOURNAMENT_LOADING,
  TOURNAMENT_LOGIN_REQUIRED,
  TOURNAMENT_SECTION_LABEL,
  tournamentNextStepNote,
} from '../../lib/tournamentCopy'
import { PlayerStatsModal } from '../../components/PlayerStatsModal'
import { tournamentPassesKampeRegionFilter } from '../../lib/kampeListFilterCore'
import {
  parseKampeDetailRoute,
  buildKampeAmericanoDetailPath,
  buildKampeListPath,
  KAMPE_FORMAT_PADEL,
} from '../../lib/kampeDetailRoutes'
import { absoluteUrl } from '../../lib/siteMeta'
import { buildPublicTournamentPath } from '../../lib/publicShareRoutes'
import { shareAmericanoTournament, shareResultToastMessage } from '../../lib/shareUtils'
import { addTournamentToCalendar, calendarResultText } from '../../lib/calendarExport'

const font = 'var(--pm-font)'

/** Står man og venter på, at turneringen starter, hentes den så tit, også når nettet driller. */
const WAITING_REFRESH_MS = 20000

const AMERICANO_LIVE_TABLES = [{ table: 'americano_tournaments' }, { table: 'americano_participants' }]

/** Man kan melde sig til: den er ikke startet, og dagen er ikke gået. */
const isOpenTournament = (t: AmericanoTournament) =>
  t.status === 'registration' && String(t.tournament_date || '') >= copenhagenTodayYmd()

type ProfileLike = {
  id: string
  full_name?: string | null
  name?: string | null
  email?: string | null
  role?: string | null
  avatar?: string | null
  level?: number | null
}

/** Fra EditAmericanoModal (buildTournamentEditPatch). */
type TournamentEditPatch = {
  date: string
  time_slot: string
  duration_minutes: number
  court_id: string | null
  court_name: string
  player_slots: number
  /** Kun når pladserne eller tiden er ændret. */
  rounds: number | null
}

type Props = {
  profile?: ProfileLike | null
  showToast: (msg: string, type?: 'success' | 'error' | 'info') => void
  /** Indlejret under Kampe — skjul egen top-række; "Opret turnering" styres udefra */
  embedInKampe?: boolean
  /** Kampe-fanen er aktiv (til notifikations-deep-link) */
  tabActive?: boolean
  /** Styret opret-formular (sammen med onCreateOpenChange) */
  createOpen?: boolean
  onCreateOpenChange?: (open: boolean, options?: { created?: boolean }) => Promise<void> | void
  /** Filtrering fra overordnet Kampe-fane */
  scope?: 'mine' | 'alle'
  searchQuery?: string
  listRegionFilter?: string
  onFilteredCountChange?: (count: number) => void
  /** Nulstiller filter og søgning (fra Kampe). */
  onFilterReset?: () => void
  /** Filter-knappen og de aktive filtre til overskriften over listen (fra Kampe). */
  listHead?: {
    onFilterOpen?: () => void
    filterCount?: number
    filterChips?: { id: string; label: string; ariaLabel?: string; onClick: () => void }[]
  }
  /** Spillerens sted, til afstanden på kortene. */
  me?: { latitude?: number | null; longitude?: number | null } | null
}

type ParticipantListRow = {
  id: string
  tournament_id: string
  /** Tom, når det er en ven uden appen eller en slettet spiller. */
  user_id: string
  display_name: string
  joined_at: string
  is_guest: boolean
  /** false: sat på af opretteren og har ikke svaret. */
  accepted: boolean
  /** Måtte stoppe undervejs. */
  stopped: boolean
}

const asParticipantRow = (raw: Record<string, unknown>): ParticipantListRow => ({
  id: String(raw.id),
  tournament_id: String(raw.tournament_id),
  user_id: raw.user_id ? String(raw.user_id) : '',
  display_name: String(raw.display_name || 'Spiller').trim() || 'Spiller',
  joined_at: String(raw.joined_at || ''),
  is_guest: raw.is_guest === true,
  accepted: raw.accepted !== false,
  stopped: raw.stopped === true,
})

type ProfileSnippet = {
  avatar?: string | null
  full_name?: string | null
  name?: string | null
  americano_elo_rating?: number | null
}

type AmericanoListMeta = {
  myEloChange: Record<string, number>
  liveRound: Record<string, number>
  playedDurationMinutes: Record<string, number>
  roundProgress: Record<
    string,
    { totalRounds: number; completedRounds: number; liveRound: number | null }
  >
}

const EMPTY_AMERICANO_LIST_META: AmericanoListMeta = {
  myEloChange: {},
  liveRound: {},
  playedDurationMinutes: {},
  roundProgress: {},
}

const AMERICANO_OPEN_LIMIT = 150
const AMERICANO_PLAYING_LIMIT = 150
const AMERICANO_COMPLETED_LIMIT = 80
const AMERICANO_PARTICIPANT_LIST_SELECT = 'id, tournament_id, user_id, display_name, joined_at, is_guest, accepted, stopped'
const AMERICANO_SNIPPET_SELECT = 'id, avatar, full_name, name, americano_elo_rating'

/** Så mange spillede turneringer står der under listen, før man trykker "Vis alle". */
const PLAYED_PREVIEW = 3

function groupAmericanoParticipants(rawRows: Record<string, unknown>[]): Record<string, ParticipantListRow[]> {
  const grouped: Record<string, ParticipantListRow[]> = {}
  for (const raw of rawRows) {
    const tid = String(raw.tournament_id)
    if (!grouped[tid]) grouped[tid] = []
    grouped[tid].push(asParticipantRow(raw))
  }
  Object.keys(grouped).forEach((tid) => {
    grouped[tid].sort((a, b) => {
      const c = a.joined_at.localeCompare(b.joined_at)
      if (c !== 0) return c
      return String(a.id).localeCompare(String(b.id))
    })
  })
  return grouped
}

function mergeAmericanoListMeta(prev: AmericanoListMeta, extra: AmericanoListMeta): AmericanoListMeta {
  return {
    myEloChange: { ...prev.myEloChange, ...extra.myEloChange },
    liveRound: { ...prev.liveRound, ...extra.liveRound },
    playedDurationMinutes: { ...prev.playedDurationMinutes, ...extra.playedDurationMinutes },
    roundProgress: { ...prev.roundProgress, ...extra.roundProgress },
  }
}

function snippetsFromProfiles(profiles: Record<string, object>): Record<string, ProfileSnippet> {
  const snippets: Record<string, ProfileSnippet> = {}
  for (const [id, raw] of Object.entries(profiles)) {
    const p = raw as ProfileSnippet
    snippets[id] = {
      avatar: p.avatar,
      full_name: p.full_name,
      name: p.name,
      americano_elo_rating: p.americano_elo_rating,
    }
  }
  return snippets
}

function sortAmericanoTournaments(list: AmericanoTournament[]): AmericanoTournament[] {
  return [...list].sort((a, b) => {
    const da = String(a.tournament_date || '')
    const db = String(b.tournament_date || '')
    if (da !== db) return db.localeCompare(da)
    return String(b.created_at || '').localeCompare(String(a.created_at || ''))
  })
}

async function fetchAmericanoListMeta(
  viewTournaments: AmericanoTournament[],
  profileId: string,
  joinedIds: Set<string>,
): Promise<AmericanoListMeta> {
  const myEloChange: Record<string, number> = {}
  const liveRound: Record<string, number> = {}
  const playedDurationMinutes: Record<string, number> = {}
  const roundProgress: Record<
    string,
    { totalRounds: number; completedRounds: number; liveRound: number | null }
  > = {}

  const completedJoined = viewTournaments.filter((t) => t.status === 'completed' && joinedIds.has(t.id))
  const completedInView = viewTournaments.filter((t) => t.status === 'completed')
  const playing = viewTournaments.filter((t) => t.status === 'playing')

  if (completedJoined.length > 0) {
    const eloRows = await fetchRowsInChunks(
      supabase,
      'americano_elo_history',
      'tournament_id',
      completedJoined.map((t) => t.id),
      'tournament_id, user_id, change',
    )
    for (const row of eloRows as { tournament_id: string; user_id: string; change: number | null }[]) {
      if (String(row.user_id) !== String(profileId)) continue
      myEloChange[String(row.tournament_id)] = Number(row.change) || 0
    }
  }

  if (completedInView.length > 0) {
    const matchRows = await fetchRowsInChunks(
      supabase,
      'americano_matches',
      'tournament_id',
      completedInView.map((t) => t.id),
      'tournament_id, round_number, created_at, updated_at, team_a_score, team_b_score, results_locked',
    )
    const byTournament: Record<string, typeof matchRows> = {}
    for (const m of matchRows) {
      const tid = String((m as { tournament_id: string }).tournament_id)
      if (!byTournament[tid]) byTournament[tid] = []
      byTournament[tid].push(m)
    }
    completedInView.forEach((t) => {
      const ms = byTournament[t.id] || []
      const mins = computeAmericanoPlayedDurationMinutes(t, ms)
      if (mins != null) playedDurationMinutes[t.id] = mins
      const prog = getAmericanoRoundProgressFromMatches(ms)
      if (prog) roundProgress[t.id] = prog
    })
  }

  if (playing.length > 0) {
    const matchRows = await fetchRowsInChunks(
      supabase,
      'americano_matches',
      'tournament_id',
      playing.map((t) => t.id),
      'tournament_id, round_number, team_a_score, team_b_score, results_locked',
    )
    const byTournament: Record<string, typeof matchRows> = {}
    for (const m of matchRows) {
      const tid = String((m as { tournament_id: string }).tournament_id)
      if (!byTournament[tid]) byTournament[tid] = []
      byTournament[tid].push(m)
    }
    playing.forEach((t) => {
      const ms = byTournament[t.id] || []
      const prog = getAmericanoRoundProgressFromMatches(ms)
      if (prog) {
        roundProgress[t.id] = prog
        if (prog.liveRound != null) liveRound[t.id] = prog.liveRound
      }
    })
  }

  return { myEloChange, liveRound, playedDurationMinutes, roundProgress }
}

async function hydrateAmericanoViewRoster(
  viewTournaments: AmericanoTournament[],
  profileId: string,
  joinedIds: Set<string>,
): Promise<{
  grouped: Record<string, ParticipantListRow[]>
  snippets: Record<string, ProfileSnippet>
  listMeta: AmericanoListMeta
  tids: string[]
}> {
  const tids = viewTournaments.map((t) => t.id)
  let grouped: Record<string, ParticipantListRow[]> = {}
  if (tids.length > 0) {
    const partRows = await fetchRowsInChunks(
      supabase,
      'americano_participants',
      'tournament_id',
      tids,
      AMERICANO_PARTICIPANT_LIST_SELECT,
    )
    grouped = groupAmericanoParticipants((partRows || []) as Record<string, unknown>[])
  }

  const uidSet = new Set<string>()
  for (const list of Object.values(grouped)) {
    for (const p of list) if (p.user_id) uidSet.add(p.user_id)
  }
  const snippets =
    uidSet.size > 0
      ? snippetsFromProfiles(await fetchProfilesByIdMap([...uidSet], AMERICANO_SNIPPET_SELECT))
      : {}

  const listMeta =
    tids.length > 0
      ? await fetchAmericanoListMeta(viewTournaments, profileId, joinedIds)
      : EMPTY_AMERICANO_LIST_META

  return { grouped, snippets, listMeta, tids }
}

function resolveName(p: ProfileLike | null | undefined, authEmail?: string | null) {
  if (!p) {
    if (authEmail) return authEmail.split('@')[0]
    return 'Spiller'
  }
  const n = (p.full_name || p.name || '').trim()
  if (n) return n
  if (authEmail) return authEmail.split('@')[0]
  return 'Spiller'
}

export function AmericanoTab({
  profile,
  showToast,
  embedInKampe,
  tabActive = true,
  createOpen,
  onCreateOpenChange,
  scope = 'mine',
  searchQuery = '',
  listRegionFilter = '',
  onFilteredCountChange,
  listHead = {},
  onFilterReset = undefined,
  me = null,
}: Props) {
  const navigate = useNavigate()
  const location = useLocation()
  const embedDetailRoute = embedInKampe ? parseKampeDetailRoute(location.pathname) : null
  const embedDetailId = embedDetailRoute?.kind === 'americano' ? embedDetailRoute.id : null
  const embedDetailIdRef = useRef(embedDetailId)
  embedDetailIdRef.current = embedDetailId
  const goBack = useGoBack()
  // Pilen: samme sted hen som telefonens tilbage. Åbnet direkte: listen, og Kampe husker selv,
  // om det var "Alle" eller Americano.
  const closeAmericanoDetail = useCallback(() => {
    goBack(buildKampeListPath(KAMPE_FORMAT_PADEL))
  }, [goBack])
  /** Turneringen er slettet eller lukket: forlad siden. */
  const leaveAmericanoDetail = useCallback(() => {
    goBack(buildKampeListPath(KAMPE_FORMAT_PADEL), { leavePage: true })
  }, [goBack])
  const openAmericanoDetail = useCallback((id: string) => {
    navigate(buildKampeAmericanoDetailPath(id))
  }, [navigate])
  const { user: authUser, refreshProfileQuiet } = useAuth()
  const ask = useConfirm()
  const authEmail =
    authUser && typeof authUser === 'object' && 'email' in authUser
      ? String((authUser as { email?: string }).email || '')
      : ''
  const authUserId =
    authUser && typeof authUser === 'object' && 'id' in authUser
      ? String((authUser as { id?: string }).id || '')
      : ''
  const profileId = profile?.id ?? authUserId
  const isAdmin = profile?.role === 'admin'
  const displayName = resolveName(profile, authEmail || null)
  // Listen huskes (screenCache), så den står der med det samme, når man kommer tilbage.
  const cacheKey = `americano:${profileId || ''}`
  const [courts, setCourts] = useScreenState<{ id: string; name: string }[]>(`${cacheKey}:courts`, [])
  const [rows, setRows] = useScreenState<AmericanoTournament[]>(`${cacheKey}:rows`, [])
  const [joinedIds, setJoinedIds] = useScreenState<Set<string>>(`${cacheKey}:joined`, new Set())
  const [loading, setLoading] = useState(() => !isScreenLoaded(cacheKey))
  const hasListRef = useRef(isScreenLoaded(cacheKey))
  const [loadError, setLoadError] = useState(false)
  const [detailFetchStatus, setDetailFetchStatus] = useState<'idle' | 'loading' | 'ready' | 'missing' | 'error'>('idle')
  /** Turneringer, der er lukket uden resultat. Dem viser vi ikke, men står man på siden, får man det at vide. */
  const [closedIds, setClosedIds] = useState<Set<string>>(() => new Set())
  const [detailHydrateNonce, setDetailHydrateNonce] = useState(0)
  /** Runden i den turnering, der er åben, som kampene på siden viser den. */
  const [openedRound, setOpenedRound] = useState<{ id: string; round: number } | null>(null)
  const [createOpenInternal, setCreateOpenInternal] = useState(false)
  const createControlled = typeof createOpen === 'boolean'
  const showCreate = createControlled ? createOpen : createOpenInternal
  const setShowCreate = async (open: boolean, options?: { created?: boolean }) => {
    if (!createControlled) setCreateOpenInternal(open)
    await onCreateOpenChange?.(open, options)
  }

  const [busyId, setBusyId] = useState<string | null>(null)
  const [showAllPlayed, setShowAllPlayed] = useState(false)
  const [playedLoading, setPlayedLoading] = useState(false)
  const [loadedRosterIds, setLoadedRosterIds] = useScreenState<Set<string>>(`${cacheKey}:roster-ids`, new Set())
  const loadedRosterIdsRef = useRef(loadedRosterIds)
  loadedRosterIdsRef.current = loadedRosterIds
  const [rosterLoading, setRosterLoading] = useState(false)
  const [detailTournamentId, setDetailTournamentId] = useState<string | null>(null)
  const [listMeta, setListMeta] = useScreenState<AmericanoListMeta>(`${cacheKey}:meta`, EMPTY_AMERICANO_LIST_META)
  const [completedDetailCache, setCompletedDetailCache] = useState<
    Record<
      string,
      {
        pointsByPartId: Record<string, number>
        eloByUserId: Record<string, { change: number }>
        playedDurationMinutes: number | null
      }
    >
  >({})
  const [participantsByTournament, setParticipantsByTournament] = useScreenState<
    Record<string, ParticipantListRow[]>
  >(`${cacheKey}:participants`, {})
  const [openManageTools, setOpenManageTools] = useState<Set<string>>(() => new Set())
  const [participantSnippets, setParticipantSnippets] = useScreenState<Record<string, ProfileSnippet>>(`${cacheKey}:snippets`, {})
  const [creatorAreasByUserId, setCreatorAreasByUserId] = useScreenState<Record<string, string>>(`${cacheKey}:areas`, {})
  const [participantStatsPick, setParticipantStatsPick] = useState<{
    userId: string
    name: string
    avatar?: string | null
  } | null>(null)

  const openParticipantProfile = useCallback((userId: string, displayName: string) => {
    const snap = participantSnippets[userId]
    const name = String(snap?.full_name || snap?.name || displayName).trim() || displayName
    setParticipantStatsPick({
      userId,
      name,
      avatar: snap?.avatar ?? null,
    })
  }, [participantSnippets])
  const [created, setCreated] = useState<{ tournament: AmericanoTournament; people: NewPlayer[] } | null>(null)
  /** Turneringen, der er ved at få sat flere spillere på. */
  const [addPlayersTo, setAddPlayersTo] = useState<string | null>(null)
  const [editTournament, setEditTournament] = useState<AmericanoTournament | null>(null)
  const [savingTournamentEdit, setSavingTournamentEdit] = useState(false)
  const editVenueOptions = useMemo(() => getMatchVenueOptions(courts), [courts])

  const load = useCallback(async () => {
    // Kun første gang vises "Indlæser…". Bagefter bliver listen stående, mens der hentes nyt.
    if (!hasListRef.current) setLoading(true)
    setRosterLoading(false)
    setLoadError(false)
    try {
      if (!profileId) {
        setCourts([])
        setRows([])
        setJoinedIds(new Set())
        setParticipantsByTournament({})
        setParticipantSnippets({})
        setListMeta(EMPTY_AMERICANO_LIST_META)
        return
      }
      const todayCph = copenhagenTodayYmd()
      const [cd, regRes, playRes, doneRes, myRes] = await Promise.all([
        fetchCourtsCached(),
        supabase
          .from('americano_tournaments')
          .select('*')
          .eq('status', 'registration')
          .gte('tournament_date', todayCph)
          .order('tournament_date', { ascending: false })
          .order('created_at', { ascending: false })
          .limit(AMERICANO_OPEN_LIMIT),
        supabase
          .from('americano_tournaments')
          .select('*')
          .eq('status', 'playing')
          .order('tournament_date', { ascending: false })
          .order('created_at', { ascending: false })
          .limit(AMERICANO_PLAYING_LIMIT),
        supabase
          .from('americano_tournaments')
          .select('*')
          .eq('status', 'completed')
          .order('tournament_date', { ascending: false })
          .order('created_at', { ascending: false })
          .limit(AMERICANO_COMPLETED_LIMIT),
        supabase.from('americano_participants').select('tournament_id').eq('user_id', profileId),
      ])
      setCourts(
        (cd || []).map((c: { id: string; name?: string | null }) => ({
          id: c.id,
          name: c.name || 'Bane',
        }))
      )
      if (regRes.error) throw regRes.error
      if (playRes.error) throw playRes.error
      if (doneRes.error) throw doneRes.error
      if (myRes.error) throw myRes.error

      const byId = new Map<string, AmericanoTournament>()
      for (const t of [
        ...((regRes.data || []) as AmericanoTournament[]),
        ...((playRes.data || []) as AmericanoTournament[]),
        ...((doneRes.data || []) as AmericanoTournament[]),
      ]) {
        if (t?.id) byId.set(String(t.id), t)
      }

      const joinedSet = new Set<string>(
        ((myRes.data || []) as { tournament_id?: unknown }[])
          .map((r) => String(r.tournament_id || ''))
          .filter(Boolean),
      )
      const focusId = embedDetailIdRef.current
      const extraIds = [...joinedSet].filter((id) => !byId.has(id))
      if (focusId && !byId.has(String(focusId))) extraIds.push(String(focusId))
      if (extraIds.length > 0) {
        const extraRows = await fetchRowsInChunks(
          supabase,
          'americano_tournaments',
          'id',
          [...new Set(extraIds)],
        )
        for (const t of extraRows as AmericanoTournament[]) {
          if (t?.id && t.status !== 'cancelled') byId.set(String(t.id), t)
        }
        setClosedIds(new Set((extraRows as AmericanoTournament[]).filter((t) => t.status === 'cancelled').map((t) => String(t.id))))
      }

      const tournamentList = sortAmericanoTournaments([...byId.values()])
      setRows(tournamentList)
      setJoinedIds(joinedSet)

      const creatorIds = [...new Set(tournamentList.map((t) => t.creator_id).filter(Boolean))]
      if (creatorIds.length > 0) {
        const creatorProfiles = await fetchProfilesByIdMap(creatorIds.map(String))
        const areaMap: Record<string, string> = {}
        for (const [id, profile] of Object.entries(creatorProfiles)) {
          areaMap[id] = String((profile as { area?: string | null }).area || '')
        }
        setCreatorAreasByUserId(areaMap)
      } else {
        setCreatorAreasByUserId({})
      }

      // Alt det, der står på siden fra start, og det, der allerede er hentet (så en opdatering
      // ikke tømmer kortene). Resten af de spillede hentes først ved "Vis alle".
      const wanted = new Set([
        ...tournamentList.filter((t) => t.status === 'completed').slice(0, PLAYED_PREVIEW).map((t) => String(t.id)),
        ...loadedRosterIdsRef.current,
        String(focusId || ''),
      ])
      const viewTournaments = tournamentList.filter(
        (t) => t.status === 'registration' || t.status === 'playing' || wanted.has(String(t.id)),
      )
      try {
        const roster = await hydrateAmericanoViewRoster(viewTournaments, profileId, joinedSet)
        setParticipantsByTournament(roster.grouped)
        setParticipantSnippets(roster.snippets)
        setListMeta(roster.listMeta)
        setLoadedRosterIds(new Set(roster.tids))
        hasListRef.current = true
        markScreenLoaded(cacheKey)
      } catch (partErr) {
        console.warn(
          'americano list roster:',
          partErr instanceof Error ? partErr.message : partErr,
        )
        if (!hasListRef.current) {
          setParticipantsByTournament({})
          setParticipantSnippets({})
          setListMeta(EMPTY_AMERICANO_LIST_META)
        }
      }
    } catch (e) {
      console.warn(e)
      if (hasListRef.current) {
        // Listen, vi allerede har, bliver stående.
        showToast(REFRESH_FAILED_TOAST)
        return
      }
      setLoadError(true)
      setRows([])
      setParticipantsByTournament({})
      setParticipantSnippets({})
      setListMeta(EMPTY_AMERICANO_LIST_META)
    } finally {
      setLoading(false)
    }
  }, [
    profileId, showToast, cacheKey, setCourts, setRows, setJoinedIds, setParticipantsByTournament,
    setParticipantSnippets, setListMeta, setCreatorAreasByUserId, setLoadedRosterIds,
  ])

  useEffect(() => {
    load()
  }, [load])

  /* Andre melder sig til eller fra, eller turneringen går i gang: listen og siden følger med. */
  useLiveRefetch({
    name: 'americano-liste',
    enabled: tabActive && Boolean(profileId),
    tables: AMERICANO_LIVE_TABLES,
    onChange: () => void load(),
  })

  const openedStatus = rows.find((t) => String(t.id) === String(embedDetailId))?.status
  useEffect(() => {
    if (!tabActive || !embedDetailId || (openedStatus !== 'registration' && openedStatus !== 'playing')) return undefined
    const timer = setInterval(() => {
      if (document.visibilityState !== 'hidden') setDetailHydrateNonce((n) => n + 1)
    }, WAITING_REFRESH_MS)
    return () => clearInterval(timer)
  }, [tabActive, embedDetailId, openedStatus])

  /* Hurtig fetch af én turnering til detail-rute (chat/notifikation). */
  useEffect(() => {
    if (!embedInKampe || !tabActive || !embedDetailId) {
      setDetailFetchStatus('idle')
      return undefined
    }

    let cancelled = false
    setDetailFetchStatus('loading')

    const hydrateDetailTournament = async () => {
      try {
        const { data: tournament, error: tErr } = await supabase
          .from('americano_tournaments')
          .select('*')
          .eq('id', embedDetailId)
          .maybeSingle()
        if (cancelled) return
        if (tErr) throw tErr
        if (!tournament || tournament.status === 'cancelled') {
          setRows((prev) => prev.filter((x) => String(x.id) !== String(embedDetailId)))
          if (tournament) setClosedIds((prev) => new Set(prev).add(String(tournament.id)))
          setDetailFetchStatus('missing')
          return
        }

        const tRow = tournament as AmericanoTournament
        setRows((prev) => {
          if (prev.some((x) => String(x.id) === String(tRow.id))) {
            return prev.map((x) => (String(x.id) === String(tRow.id) ? tRow : x))
          }
          return [tRow, ...prev]
        })

        const { data: parts, error: pErr } = await supabase
          .from('americano_participants')
          .select(AMERICANO_PARTICIPANT_LIST_SELECT)
          .eq('tournament_id', tRow.id)
        if (cancelled) return
        if (pErr) throw pErr

        const partRows = (parts || []).map(asParticipantRow)
        partRows.sort((a, b) => {
          const c = a.joined_at.localeCompare(b.joined_at)
          if (c !== 0) return c
          return String(a.id).localeCompare(String(b.id))
        })
        setParticipantsByTournament((prev) => ({ ...prev, [tRow.id]: partRows }))
        setLoadedRosterIds((prev) => new Set(prev).add(String(tRow.id)))
        if (partRows.length > 0) {
          const extraSnippets = snippetsFromProfiles(
            await fetchProfilesByIdMap(partRows.map((p) => p.user_id), AMERICANO_SNIPPET_SELECT),
          )
          if (cancelled) return
          setParticipantSnippets((prev) => ({ ...prev, ...extraSnippets }))
        }

        if (profileId && partRows.some((p) => String(p.user_id) === String(profileId))) {
          setJoinedIds((prev) => {
            if (prev.has(tRow.id)) return prev
            const next = new Set(prev)
            next.add(tRow.id)
            return next
          })
        }

        if (tRow.creator_id) {
          const creatorProfiles = await fetchProfilesByIdMap([String(tRow.creator_id)])
          if (cancelled) return
          const creator = creatorProfiles[String(tRow.creator_id)] as { area?: string | null } | undefined
          if (creator) {
            setCreatorAreasByUserId((prev) => ({
              ...prev,
              [String(tRow.creator_id)]: String(creator.area || ''),
            }))
          }
        }

        if (!cancelled) setDetailFetchStatus('ready')
      } catch (e) {
        console.warn('americano detail hydrate:', e instanceof Error ? e.message : e)
        if (!cancelled) setDetailFetchStatus('error')
      }
    }

    void hydrateDetailTournament()
    return () => {
      cancelled = true
    }
  }, [embedInKampe, tabActive, embedDetailId, detailHydrateNonce, profileId, setCreatorAreasByUserId, setJoinedIds, setLoadedRosterIds, setParticipantSnippets, setParticipantsByTournament, setRows])

  useEffect(() => {
    const tid = embedDetailId
    if (!tid || !tabActive || !embedInKampe) return
    if (detailFetchStatus === 'loading' || detailFetchStatus === 'error') return
    if (loading && detailFetchStatus !== 'ready' && detailFetchStatus !== 'missing') return

    const t = rows.find((x) => String(x.id) === String(tid))
    if (!t) {
      if (detailFetchStatus === 'idle') return // hentningen er lige ved at starte
      if (detailFetchStatus !== 'missing') setDetailFetchStatus('missing')
      return
    }

    if (detailFetchStatus !== 'ready') setDetailFetchStatus('ready')
  }, [embedDetailId, tabActive, embedInKampe, loading, rows, detailFetchStatus])

  useEffect(() => {
    const uidSet = new Set<string>()
    for (const t of rows) {
      if (t.status !== 'playing' && t.status !== 'registration' && t.status !== 'completed') continue
      for (const p of participantsByTournament[t.id] || []) {
        if (p.user_id) uidSet.add(p.user_id)
      }
    }
    const missing = [...uidSet].filter((id) => !participantSnippets[id])
    if (missing.length === 0) return undefined
    let cancelled = false
    void (async () => {
      try {
        const extra = snippetsFromProfiles(await fetchProfilesByIdMap(missing, AMERICANO_SNIPPET_SELECT))
        if (!cancelled) setParticipantSnippets((prev) => ({ ...prev, ...extra }))
      } catch (e) {
        console.warn('americano participant profiles:', e instanceof Error ? e.message : e)
      }
    })()
    return () => {
      cancelled = true
    }
    // participantSnippets laeses kun for at finde ud af hvad der MANGLER, og
    // skrives med en funktionel opdatering. Stod den i listen, ville hver skrivning
    // starte effekten forfra - en uendelig hentning.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, participantsByTournament])

  useEffect(() => {
    const openDetailId = embedInKampe ? embedDetailId : detailTournamentId
    if (!openDetailId || !profileId) return undefined
    const t = rows.find((x) => x.id === openDetailId)
    if (!t || t.status !== 'completed') return undefined
    if (completedDetailCache[openDetailId]) return undefined

    let cancelled = false
    ;(async () => {
      const ppm = Number(t.points_per_match)
      const P = ppm === 16 || ppm === 24 || ppm === 32 ? ppm : 16
      const parts = participantsByTournament[t.id] || []
      const [matchesRes, eloRes] = await Promise.all([
        supabase.from('americano_matches').select('*').eq('tournament_id', t.id),
        supabase.from('americano_elo_history').select('user_id, change').eq('tournament_id', t.id),
      ])
      if (cancelled) return
      const pointsByPartId: Record<string, number> = {}
      parts.forEach((p) => {
        pointsByPartId[p.id] = 0
      })
      ;(matchesRes.data || []).forEach((m) => {
        if (m.team_a_score == null || m.team_b_score == null) return
        const a = m.team_a_score
        const b = m.team_b_score
        if (a + b !== P) return
        const add = (partId: string, pts: number) => {
          if (partId in pointsByPartId) pointsByPartId[partId] += pts
        }
        add(m.team_a_p1, a)
        add(m.team_a_p2, a)
        add(m.team_b_p1, b)
        add(m.team_b_p2, b)
      })
      const eloByUserId: Record<string, { change: number }> = {}
      ;(eloRes.data || []).forEach((row: { user_id: string; change: number | null }) => {
        eloByUserId[String(row.user_id)] = { change: Number(row.change) || 0 }
      })
      const playedDurationMinutes = computeAmericanoPlayedDurationMinutes(
        t,
        matchesRes.data || [],
      )
      if (!cancelled) {
        setCompletedDetailCache((prev) => ({
          ...prev,
          [t.id]: { pointsByPartId, eloByUserId, playedDurationMinutes },
        }))
      }
    })()

    return () => {
      cancelled = true
    }
    // Samme moenster: completedDetailCache er cachen effekten fylder. Den laeses kun
    // som "har vi den allerede?" (linje 738) og maa derfor ikke udloese effekten.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [embedInKampe, embedDetailId, detailTournamentId, rows, profileId, participantsByTournament])

  /** Private turneringer skjules for andre end opretteren og deltagerne. */
  const canSeeTournament = useCallback(
    (t: AmericanoTournament) =>
      (scope !== 'mine' || joinedIds.has(t.id))
      && (t.is_public !== false || String(t.creator_id) === String(profileId) || joinedIds.has(t.id)),
    [scope, joinedIds, profileId],
  )

  const filterTournamentRow = useCallback(
    (t: AmericanoTournament) => {
      if (!canSeeTournament(t)) return false
      if (listRegionFilter) {
        const creatorArea = creatorAreasByUserId[String(t.creator_id)] || ''
        const courtName = resolveAmericanoCourtName(t.court_id, courts, t.court_name)
        if (!tournamentPassesKampeRegionFilter(t, listRegionFilter, creatorArea, courtName)) return false
      }
      if (searchQuery && searchQuery.trim()) {
        const q = searchQuery.toLowerCase()
        if ((t.name || '').toLowerCase().includes(q)) return true
        const parts = participantsByTournament[t.id] || []
        return parts.some((p) => (p.display_name || '').toLowerCase().includes(q))
      }
      return true
    },
    [canSeeTournament, listRegionFilter, creatorAreasByUserId, courts, searchQuery, participantsByTournament],
  )

  const filteredRows = useMemo(
    () => (loading || !profileId ? [] : rows.filter(filterTournamentRow)),
    [loading, profileId, rows, filterTournamentRow],
  )

  const openAmericanos = useMemo(() => {
    // Den næste turnering først, som i en kalender (de spillede står nyeste først).
    return filteredRows
      .filter(isOpenTournament)
      .sort((a, b) => whenKey(a.tournament_date, a.time_slot).localeCompare(whenKey(b.tournament_date, b.time_slot)))
  }, [filteredRows])
  const playingAmericanosFiltered = useMemo(
    () => filteredRows.filter((t) => t.status === 'playing'),
    [filteredRows],
  )
  const completedAmericanosFiltered = useMemo(
    () => filteredRows.filter((t) => t.status === 'completed'),
    [filteredRows],
  )

  // Turneringer, hvis deltagere skal hentes: det, der vises, og den turnering, der er åbnet.
  const rosterTargets = useMemo(() => {
    const shown = [
      ...openAmericanos,
      ...playingAmericanosFiltered,
      ...(showAllPlayed ? completedAmericanosFiltered : completedAmericanosFiltered.slice(0, PLAYED_PREVIEW)),
    ]
    const opened = embedDetailId ? rows.find((t) => String(t.id) === String(embedDetailId)) : undefined
    return opened && !shown.includes(opened) ? [...shown, opened] : shown
  }, [openAmericanos, playingAmericanosFiltered, completedAmericanosFiltered, showAllPlayed, embedDetailId, rows])

  useEffect(() => {
    if (!profileId || loading) return undefined
    const missing = rosterTargets.filter((t) => !loadedRosterIdsRef.current.has(t.id))
    if (missing.length === 0) {
      setRosterLoading(false)
      setPlayedLoading(false)
      return undefined
    }

    let cancelled = false
    // Kun de åbne turneringer holder listen tilbage; de spillede fyldes stille på nedenunder.
    setRosterLoading(missing.some((t) => t.status === 'registration'))
    void (async () => {
      try {
        const roster = await hydrateAmericanoViewRoster(missing, profileId, joinedIds)
        if (cancelled) return
        setParticipantsByTournament((prev) => ({ ...prev, ...roster.grouped }))
        setParticipantSnippets((prev) => ({ ...prev, ...roster.snippets }))
        setListMeta((prev) => mergeAmericanoListMeta(prev, roster.listMeta))
        setLoadedRosterIds((prev) => new Set([...prev, ...roster.tids]))
      } catch (e) {
        console.warn('americano view roster:', e instanceof Error ? e.message : e)
      } finally {
        if (!cancelled) {
          setRosterLoading(false)
          setPlayedLoading(false)
        }
      }
    })()
    return () => {
      cancelled = true
    }
  }, [rosterTargets, loading, profileId, joinedIds, setListMeta, setLoadedRosterIds, setParticipantSnippets, setParticipantsByTournament])

  const openSeatCount = openAmericanos.filter(
    (t) => (participantsByTournament[t.id] || []).length < Number(t.player_slots),
  ).length
  // Samme antal som i overskriften over listen.
  const openCount = openSeatCount || openAmericanos.length

  useEffect(() => {
    onFilteredCountChange?.(openCount)
  }, [openCount, onFilteredCountChange])

  /** Det, vi lige har gemt, står der med det samme, og resten hentes bagefter. */
  const patchTournament = (id: string, now: Partial<AmericanoTournament>) => {
    setRows((prev) => prev.map((x) => (x.id === id ? { ...x, ...now } : x)))
    void load()
  }

  /** Noget er gemt på siden for en turnering, der er i gang. Er den lukket, er der ikke mere at se. */
  const afterSave = (id: string, now: Partial<AmericanoTournament> = {}) => {
    if (now.status !== 'cancelled') return patchTournament(id, now)
    if (embedInKampe) leaveAmericanoDetail()
    else setDetailTournamentId(null)
    void load()
  }

  const startTournament = async (t: AmericanoTournament) => {
    const players = (participantsByTournament[t.id] || []).length
    if (!(await ask({ message: americanoStartQuestion(t, players), confirmLabel: 'Ja, start' }))) return
    setBusyId(t.id)
    try {
      const started = await startAmericano(supabase, t, players)
      if (!started.already) void notifyAmericanoTournamentStarted(t, profileId)
      showToast(`${getTournamentFormatLabel(t.format)} er startet.`, 'success')
      patchTournament(t.id, {
        status: 'playing',
        ...(started.already ? {} : { player_slots: started.players, rounds: started.rounds }),
      })
    } catch (e: unknown) {
      showToast((e as Error).message, 'error')
      void load()
    } finally {
      setBusyId(null)
    }
  }

  const joinTournament = async (tournament: AmericanoTournament) => {
    const tournamentId = tournament.id
    const maxSlots = tournament.player_slots
    if (String(tournament.tournament_date || '') < copenhagenTodayYmd()) {
      showToast('Tilmeldingen er lukket.')
      return
    }
    // Er turneringen kun for ét niveau, siger den selv nej længere nede.
    const question = tournament.enforce_level_interval ? null : levelWarning(
      { min: tournament.level_min, max: tournament.level_max },
      profile?.level,
      { what: 'Turneringen' },
    )
    if (question && !(await ask(question))) return
    setBusyId(tournamentId)
    try {
      const { count, error: cErr } = await supabase
        .from('americano_participants')
        .select('*', { count: 'exact', head: true })
        .eq('tournament_id', tournamentId)
      if (cErr) throw cErr
      if ((count ?? 0) >= maxSlots) {
        showToast('Turneringen er lige blevet fuld.')
        await load()
        return
      }
      // Håndhæv niveau-interval hvis opretteren har slået det til
      if (tournament.enforce_level_interval && tournament.level_min != null && tournament.level_max != null) {
        const { data: prof } = await supabase.from('profiles').select('level').eq('id', profileId).single()
        const lvl = Number(prof?.level)
        const range = `${Number(tournament.level_min).toFixed(1).replace('.', ',')}–${Number(tournament.level_max).toFixed(1).replace('.', ',')}`
        if (!Number.isFinite(lvl)) {
          showToast(`Denne turnering kræver niveau ${range}. Sæt dit niveau på din profil for at tilmelde dig.`)
          return
        }
        if (lvl < Number(tournament.level_min) || lvl > Number(tournament.level_max)) {
          showToast(`Denne turnering er for niveau ${range}. Dit niveau er ${lvl.toFixed(1).replace('.', ',')}.`)
          return
        }
      }
      const { error } = await supabase.from('americano_participants').insert({
        tournament_id: tournamentId,
        user_id: profileId,
        display_name: displayName,
      })
      if (error) throw error
      const newCount = (count ?? 0) + 1
      if (newCount >= maxSlots) {
        void notifyAmericanoTournamentFull(tournament, profileId)
      }
      showToast('Du er tilmeldt!', 'success')
      await load()
    } catch (e: unknown) {
      const msg = String((e as { message?: string } | null)?.message || e)
      if (/tournament_full/i.test(msg)) {
        showToast('Turneringen er lige blevet fuld.')
      } else if (/tournament_not_open/i.test(msg)) {
        showToast('Tilmeldingen er lukket.')
      } else {
        showToast(mapUserFacingError(e, 'Du blev ikke tilmeldt. Prøv igen.'), 'error')
      }
      // Kortet stod stadig og sagde, at der var plads.
      await load()
    } finally {
      setBusyId(null)
    }
  }

  const shareTournament = async (t: AmericanoTournament) => {
    const result = await shareAmericanoTournament({
      tournament: t,
      hostName: String(profile?.full_name || profile?.name || ''),
      // Opretteren er meldt til ved oprettelse.
      participantCount: Math.max(1, (participantsByTournament[t.id] || []).length),
    })
    const msg = shareResultToastMessage(result)
    if (msg) showToast(msg, result.ok ? 'success' : 'error')
  }

  const addToCalendar = (t: AmericanoTournament) => {
    const courtName = resolveAmericanoCourtName(t.court_id, courts, t.court_name)
    const result = addTournamentToCalendar({
      id: t.id,
      name: `${getTournamentFormatLabel(t.format)} - ${courtName}`,
      date: t.tournament_date,
      time: t.time_slot,
      location: courtName,
      durationHours: (Number(t.duration_minutes) || 120) / 60,
      url: absoluteUrl(buildPublicTournamentPath(t.id)),
    })
    showToast(calendarResultText(result, 'turneringen'), result ? 'success' : 'error')
  }

  /** "Ja, jeg er med" eller "Meld fra". Opretteren får besked fra databasen. */
  const answerSeat = async (t: AmericanoTournament, yes: boolean) => {
    setBusyId(t.id)
    try {
      await answerAmericanoSeat(supabase, t.id, yes)
      showToast(yes ? 'Du er med!' : 'Du er meldt fra.', yes ? 'success' : 'info')
    } catch (e: unknown) {
      showToast(mapUserFacingError(e, 'Dit svar blev ikke gemt. Prøv igen.'), 'error')
    } finally {
      await load()
      setBusyId(null)
    }
  }

  /** Opretteren sætter en ven uden appen på eller spørger en spiller fra appen. */
  const addPlayer = async (t: AmericanoTournament, player: NewPlayer) => {
    setBusyId(t.id + '-add')
    try {
      const added = await addAmericanoPlayers(supabase, t.id, [player])
      if (player.user_id) showToast(`${firstNameOrDeleted(player.name)} har fået besked og skal selv sige ja.`, 'success')
      if (added.is_full) setAddPlayersTo(null)
      return true
    } catch (e: unknown) {
      showToast(mapUserFacingError(e, `${player.name} blev ikke sat på. Prøv igen.`), 'error')
      return false
    } finally {
      await load()
      setBusyId(null)
    }
  }

  const kickParticipant = async (tournamentId: string, participantId: string) => {
    const tournament = rows.find((x) => x.id === tournamentId)
    if (String(tournament?.status || '').toLowerCase() !== 'registration') {
      showToast('Spillere kan kun fjernes mens tilmeldingen er åben.')
      return
    }
    const countBefore = (participantsByTournament[tournamentId] || []).length
    setBusyId(tournamentId + '-kick-' + participantId)
    try {
      const { error } = await supabase
        .from('americano_participants')
        .delete()
        .eq('id', participantId)
        .eq('tournament_id', tournamentId)
      if (error) throw error
      if (tournament) {
        void notifyAmericanoSpotOpened(tournament, profileId, {
          countBeforeLeave: countBefore,
          maxSlots: tournament.player_slots,
        })
      }
      showToast('Spiller fjernet.')
      await load()
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e)
      console.warn('kickParticipant:', msg)
      showToast('Spilleren blev ikke fjernet. Prøv igen.', 'error')
    } finally {
      setBusyId(null)
    }
  }

  /** Opretteren retter bane, dato og tid. De tilmeldte får notifikation + besked i chatten. */
  const saveTournamentEdit = async (t: AmericanoTournament, patch: TournamentEditPatch) => {
    setSavingTournamentEdit(true)
    try {
      const { error } = await supabase.rpc('update_americano_details', {
        p_tournament_id: t.id,
        p_date: patch.date,
        p_time_slot: patch.time_slot,
        p_duration_minutes: patch.duration_minutes,
        p_court_id: patch.court_id,
        p_court_name: patch.court_name,
        p_player_slots: patch.player_slots,
        p_rounds: patch.rounds,
      })
      if (error) throw error
      const myName = String(profile?.full_name || profile?.name || displayName || '')
      try {
        await sendAmericanoMessage({
          tournamentId: t.id,
          senderId: profileId,
          senderName: myName || 'Spiller',
          senderAvatar: profile?.avatar || null,
          content: tournamentEditChatMessage(patch, t),
        })
      } catch (chatErr) {
        console.warn('americano edit chat:', chatErr)
      }
      const recipients = [...new Set(
        (participantsByTournament[t.id] || [])
          .map((p) => String(p.user_id))
          .filter((uid) => uid && uid !== String(profileId)),
      )]
      if (recipients.length) {
        const formatLabel = isMexicanoFormat(t.format || '') ? 'Mexicano' : 'Americano'
        const notifyErr = await createNotificationsForUsers(
          recipients,
          'match_updated',
          `${formatLabel} er ændret 📅`,
          tournamentEditNotificationBody(patch, myName, formatLabel, t),
          null,
          { entityType: 'americano', entityId: t.id },
        )
        if (notifyErr) console.warn('americano edit notify:', notifyErr)
      }
      setEditTournament(null)
      showToast('Turneringen er opdateret.', 'success')
      await load()
    } catch (e: unknown) {
      showToast(mapUserFacingError(e, 'Ændringen blev ikke gemt. Prøv igen.'), 'error')
    } finally {
      setSavingTournamentEdit(false)
    }
  }

  /** Kun under tilmelding — som almindelig kamp (opretter). CASCADE sletter deltagere + kampe. */
  const deleteTournament = async (t: AmericanoTournament) => {
    if (String(t.creator_id) !== String(profileId)) {
      showToast('Kun opretteren kan slette Americano/Mexicano.')
      return
    }
    if (t.status !== 'registration') {
      showToast('Du kan kun slette Americano/Mexicano der endnu ikke er startet.')
      return
    }
    const okDelete = await ask({
      message: 'Slette denne Americano/Mexicano? Alle tilmeldinger fjernes.',
      confirmLabel: 'Ja, slet',
      danger: true,
    })
    if (!okDelete) return
    setBusyId(t.id)
    try {
      const participants = participantsByTournament[t.id] || []
      const participantIds = participants.map((p) => p.user_id).filter(Boolean)
      // Notify while tournament + participants still exist (RPC entity auth + push).
      await notifyAmericanoTournamentCancelled(t, profileId, participantIds)
      const { error } = await supabase.from('americano_tournaments').delete().eq('id', t.id)
      if (error) throw error
      showToast('Americano/Mexicano slettet.')
      if (embedInKampe) leaveAmericanoDetail()
      else setDetailTournamentId(null)
      await load()
    } catch (e: unknown) {
      showToast(mapUserFacingError(e, 'Turneringen blev ikke slettet. Prøv igen.'), 'error')
    } finally {
      setBusyId(null)
    }
  }

  if (!embedDetailId && loading) {
    return (
      <div style={{ fontFamily: font }}>
        <KampeListHead title="Åbne turneringer" {...listHead} />
        <KampeListSkeleton label={TOURNAMENT_LOADING} />
      </div>
    )
  }

  if (!embedDetailId && loadError) {
    return (
      <div style={{ fontFamily: font }}>
        <ErrorState title={TOURNAMENT_LOAD_ERROR_TITLE} onRetry={() => void load()} />
      </div>
    )
  }

  if (!profileId) {
    return (
      <div style={{ fontFamily: font }}>
        <EmptyState title="Du skal være logget ind" copy={TOURNAMENT_LOGIN_REQUIRED} />
      </div>
    )
  }

  const showEveryPlayed = () => {
    // Kortene kommer først frem, når spillerne er hentet, så de ikke fyldes ud bagefter.
    setPlayedLoading(completedAmericanosFiltered.some((t) => !loadedRosterIdsRef.current.has(t.id)))
    setShowAllPlayed(true)
  }
  const everyPlayedShown = showAllPlayed && !playedLoading
  const playedShown = everyPlayedShown ? completedAmericanosFiltered : completedAmericanosFiltered.slice(0, PLAYED_PREVIEW)

  /** Spillerne i en turnering med det navn, vi viser. Hedder to det samme, har de et tal bagefter. */
  const shownPlayers = (tournamentId: string): ParticipantListRow[] => tellApart(
    (participantsByTournament[tournamentId] || []).map((p) => {
      const snap = participantSnippets[p.user_id]
      return { ...p, display_name: String(snap?.full_name || snap?.name || p.display_name).trim() || p.display_name }
    }),
  )

  const renderListCard = (t: AmericanoTournament) => {
    const parts = participantsByTournament[t.id] || []
    const listParticipants = parts.map((p) => {
      const snap = participantSnippets[p.user_id]
      return {
        user_id: p.user_id,
        display_name: String(snap?.full_name || snap?.name || p.display_name).trim() || p.display_name,
        avatar: snap?.avatar || null,
        is_guest: p.is_guest,
      }
    })
    const courtName = resolveAmericanoCourtName(t.court_id, courts, t.court_name)
    return (
      <AmericanoListCard
        key={t.id}
        tournament={t}
        courtName={courtName}
        distance={t.status === 'completed' ? '' : venueDistanceLabel(courtName, me)}
        participants={listParticipants}
        status={t.status === 'cancelled' ? 'completed' : t.status}
        joined={joinedIds.has(t.id)}
        asked={parts.some((p) => String(p.user_id) === String(profileId) && isWaitingPlayer(p))}
        tournamentFull={parts.length === Number(t.player_slots)}
        liveRound={listMeta.roundProgress[t.id]?.liveRound ?? listMeta.liveRound[t.id] ?? null}
        roundProgress={listMeta.roundProgress[t.id] ?? null}
        myEloChange={listMeta.myEloChange[t.id] ?? null}
        onClick={() => (embedInKampe ? openAmericanoDetail(t.id) : setDetailTournamentId(t.id))}
      />
    )
  }
  // Kun når der er noget at vise uden filteret, er det filteret, der skjuler det.
  const filterHides = (listHead.filterCount ?? 0) > 0 && openAmericanos.length === 0
    && rows.some((t) => isOpenTournament(t) && canSeeTournament(t))

  const activeDetailId = embedInKampe ? embedDetailId : detailTournamentId
  const detailTournament = activeDetailId
    ? rows.find((x) => x.id === activeDetailId) ?? null
    : null
  // Uden spillerne ville siden kort vise "0 af 8" og en forkert besked om, hvor mange der mangler.
  const detailReady = detailTournament != null && loadedRosterIds.has(String(detailTournament.id))

  const buildDetailPlayers = (
    t: AmericanoTournament,
    manageToolsOpen: boolean,
    canManageTournament: boolean
  ): AmericanoDetailPlayer[] => {
    const cache = completedDetailCache[t.id]
    return shownPlayers(t.id).map((p) => {
      const snap = participantSnippets[p.user_id]
      const isMe = String(p.user_id) === String(profileId)
      const note = playerNote(p)
      // Dem, man selv har skrevet på, kan altid tages af igen.
      const canKickPlayer = canManageTournament && !isMe && (manageToolsOpen || note !== '')
      const eloRaw = snap?.americano_elo_rating
      return {
        id: p.id,
        user_id: p.user_id,
        name: p.display_name,
        avatar: snap?.avatar || null,
        guest: isGuestPlayer(p),
        note,
        isMe,
        isCreator: String(p.user_id) === String(t.creator_id),
        elo: eloRaw != null && Number.isFinite(Number(eloRaw)) ? Math.round(Number(eloRaw)) : null,
        eloPending: Boolean(p.user_id) && !snap,
        points: cache?.pointsByPartId[p.id],
        eloChange: cache?.eloByUserId[p.user_id]?.change,
        // En slettet spiller har ingen statistik at åbne.
        ...(p.user_id ? { onView: () => openParticipantProfile(p.user_id, p.display_name) } : {}),
        ...(canKickPlayer
          ? {
              onKick: () => kickParticipant(t.id, p.id),
              kickBusy: busyId === t.id + '-kick-' + p.id,
            }
          : {}),
      }
    })
  }

  return (
    <div style={{ fontFamily: font }}>
      {!embedInKampe && (
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 12,
            marginBottom: 20,
          }}
        >
          <h2 style={{ fontSize: 'clamp(20px, 4.5vw, 24px)', fontWeight: 800, letterSpacing: '-0.02em', margin: 0 }}>
            {TOURNAMENT_SECTION_LABEL}
          </h2>
          <button
            type="button"
            onClick={() => void setShowCreate(!showCreate)}
            style={{
              ...btn(true),
              fontSize: 14,
            }}
          >
            {showCreate ? 'Annullér' : '+ Opret Americano/Mexicano'}
          </button>
        </div>
      )}

      {showCreate ? (
        <CreateAmericanoTournamentForm
          userId={profileId}
          displayName={displayName}
          avatar={profile?.avatar}
          level={profile?.level}
          courts={courts}
          onCreated={async (tournament, people, failed) => {
            await setShowCreate(false, { created: true })
            setCreated({ tournament, people })
            if (failed) showToast('Turneringen er oprettet, men ikke alle spillere kom med. Sæt dem på fra turneringen.', 'error')
            await load()
          }}
        />
      ) : !embedDetailId ? (
        <>
        <div className="pm-kl-grid pm-kl-grid--aside">
          <div className="pm-kl-main">
            <KampeListHead
              title={
                rosterLoading
                  ? 'Åbne turneringer'
                  : openSeatCount > 0
                    ? countLabel(openSeatCount, 'åben turnering', 'åbne turneringer')
                    : openAmericanos.length > 0
                      ? 'Alle turneringer er fyldt'
                      : filterHides ? 'Ingen turneringer passer' : TOURNAMENT_EMPTY.noneOpen
              }
              {...listHead}
            />
            {rosterLoading ? (
              <KampeListSkeleton label={TOURNAMENT_LOADING} />
            ) : openAmericanos.length > 0 ? (
              <KampeDayList items={openAmericanos} getDate={(t) => t.tournament_date} renderItem={renderListCard} />
            ) : filterHides && onFilterReset ? (
              <KampeFilterEmpty onReset={onFilterReset} />
            ) : (
              <EmptyState
                copy={TOURNAMENT_EMPTY.createPrompt}
                primary={{ label: TOURNAMENT_EMPTY.createButton, onClick: () => void setShowCreate(true) }}
              />
            )}
          </div>
          <div className="pm-kl-aside">
            {!rosterLoading && (openAmericanos.length > 0 || filterHides) ? (
              <KampeOwn copy={openAmericanos.length > 0 ? 'Passer ingen af dem?' : 'Eller lav en turnering selv'} label="Opret din egen" onClick={() => void setShowCreate(true)} />
            ) : null}
            {/* Forklaringen står under listen, som "Sådan fungerer 2v2-kampe" (ejeren 16. dec. 2026). */}
            <HelpBox title="Sådan fungerer Americano & Mexicano" steps={AMERICANO_RULES} />
          </div>
          {!rosterLoading && (playingAmericanosFiltered.length > 0 || playedShown.length > 0) ? (
            <div className="pm-kl-rest">
              {playingAmericanosFiltered.length > 0 ? (
                <KampeSection title="I gang">{playingAmericanosFiltered.map(renderListCard)}</KampeSection>
              ) : null}
              {playedShown.length > 0 ? (
                <KampeSection title="Spillede turneringer">
                  {playedShown.map(renderListCard)}
                  {!everyPlayedShown && completedAmericanosFiltered.length > PLAYED_PREVIEW ? (
                    <button type="button" className="pm-kl-more" onClick={showEveryPlayed} disabled={playedLoading}>
                      {playedLoading ? 'Henter…' : `Vis alle ${completedAmericanosFiltered.length}`}
                    </button>
                  ) : null}
                </KampeSection>
              ) : null}
            </div>
          ) : null}
        </div>
        </>
      ) : null}

      {embedDetailId && !detailReady ? (
        <KampeDetailState
          title="Americano/Mexicano"
          status={detailFetchStatus}
          onBack={closeAmericanoDetail}
          onRetry={() => setDetailHydrateNonce((n) => n + 1)}
          missing={closedIds.has(String(embedDetailId))
            ? { title: 'Turneringen er lukket', copy: 'Den blev lukket uden resultat og tæller ikke med nogen steder.' }
            : { title: 'Turneringen blev ikke fundet', copy: 'Den kan være slettet, eller du har ikke adgang til den længere.' }}
          errorTitle="Kunne ikke hente turneringen"
        />
      ) : null}

      {detailTournament && detailReady ? (() => {
        const t = detailTournament
        const isCreator = String(t.creator_id) === String(profileId)
        const joined = joinedIds.has(t.id)
        const partCount = (participantsByTournament[t.id] || []).length
        const slotsConfigured = Number(t.player_slots)
        const tournamentFull = partCount === slotsConfigured
        const canManageTournament = (isCreator || isAdmin) && t.status === 'registration'
        const manageToolsOpen = openManageTools.has(t.id)
        const dateLabel = `${formatMatchDateDa(t.tournament_date)} kl. ${formatTimeSlotDa(t.time_slot)}`
        const detailStatus =
          t.status === 'registration'
            ? ('registration' as const)
            : t.status === 'playing'
              ? ('playing' as const)
              : ('completed' as const)
        const detailPlayers = buildDetailPlayers(t, manageToolsOpen, canManageTournament)
        const enrichedParts = shownPlayers(t.id).map((p) => {
          const snap = participantSnippets[p.user_id]
          return {
            id: p.id,
            user_id: p.user_id,
            display_name: p.display_name,
            avatar: snap?.avatar || null,
            full_name: snap?.full_name || null,
            is_guest: p.is_guest,
            stopped: p.stopped,
          }
        })
        const waitingPlayers = (participantsByTournament[t.id] || []).filter(isWaitingPlayer)
        const asked = waitingPlayers.some((p) => String(p.user_id) === String(profileId))
        const canAddPlayers = canManageTournament && isOpenTournament(t) && !tournamentFull
        // Mangler der nogen på dagen, starter man med dem, der er kommet.
        const canStartFewer = canManageTournament && !tournamentFull && partCount >= 4 && isStartDay(t)
        const canStart = canStartFewer || (canManageTournament && tournamentFull)

        const registrationActions =
          t.status === 'registration' ? (
            <>
              {!joined && !tournamentFull && (
                <button
                  type="button"
                  className="pm-kd-primary"
                  disabled={busyId === t.id}
                  onClick={() => joinTournament(t)}
                  style={{ cursor: busyId === t.id ? 'wait' : 'pointer' }}
                >
                  {busyId === t.id
                    ? 'Vent…'
                    : `Tilmeld mig · ${slotsConfigured - partCount} ${slotsConfigured - partCount === 1 ? 'plads' : 'pladser'} tilbage`}
                </button>
              )}
              {asked ? (
                <div className="pm-kd-answer">
                  <button type="button" className="pm-kd-second" disabled={busyId === t.id} onClick={() => void answerSeat(t, false)}>
                    Meld fra
                  </button>
                  <button type="button" className="pm-kd-primary" disabled={busyId === t.id} onClick={() => void answerSeat(t, true)}>
                    Ja, jeg er med
                  </button>
                </div>
              ) : null}
              {canStart ? (
                <button type="button" className="pm-kd-primary" disabled={busyId === t.id || waitingPlayers.length > 0} onClick={() => void startTournament(t)}>
                  {busyId === t.id
                    ? 'Starter…'
                    : canStartFewer && waitingPlayers.length === 0
                      ? `Start med ${partCount} spillere`
                      : `Start ${isMexicanoFormat(t.format || '') ? 'Mexicano' : 'Americano'}`}
                </button>
              ) : null}
              {joined && !asked && !tournamentFull ? (
                // Mangler der spillere, er det vigtigste at få delt linket, som på en 2v2-kamp.
                <button type="button" className={canStartFewer ? 'pm-kd-btn-ghost pm-ar-share' : 'pm-kd-primary'} onClick={() => void shareTournament(t)}>
                  Del turneringen
                </button>
              ) : null}
            </>
          ) : null

        const nextStep = tournamentNextStepNote({
          status: t.status,
          joined,
          canStart: canManageTournament,
          canStartFewer,
          left: Math.max(0, slotsConfigured - partCount),
          slots: slotsConfigured,
          asked,
          waiting: waitingPlayers.map((p) => firstNameOrDeleted(p.display_name)),
        })

        const manageExtras = canManageTournament ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 12 }}>
            <button
              type="button"
              aria-expanded={manageToolsOpen}
              onClick={() =>
                setOpenManageTools((prev) => {
                  const next = new Set(prev)
                  if (next.has(t.id)) next.delete(t.id)
                  else next.add(t.id)
                  return next
                })
              }
              style={{
                ...btn(false),
                padding: '7px 12px',
                fontSize: '12px',
                color: theme.warm,
                borderColor: `color-mix(in srgb, ${theme.warm} 33%, transparent)`,
                background: theme.warmBg,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 6,
              }}
            >
              <span>{isCreator ? 'Opretter-værktøjer (slet m.m.)' : 'Admin-værktøjer'}</span>
              {manageToolsOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            </button>
            {manageToolsOpen && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                {canEditTournament({ isCreator: canManageTournament, status: t.status }) && (
                  <button
                    type="button"
                    onClick={() => setEditTournament(t)}
                    style={{ ...btn(false), fontSize: 13, padding: '8px 14px', display: 'inline-flex', alignItems: 'center', gap: 6 }}
                  >
                    <Pencil size={14} aria-hidden />
                    Ret turneringen
                  </button>
                )}
                {isCreator && (
                  <button
                    type="button"
                    disabled={busyId === t.id}
                    onClick={() => void deleteTournament(t)}
                    style={{
                      ...btn(false),
                      fontSize: 13,
                      padding: '8px 14px',
                      border: '1px solid var(--pm-danger-border)',
                      color: theme.red,
                      cursor: busyId === t.id ? 'wait' : 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                    }}
                  >
                    <Trash2 size={14} aria-hidden />
                    Slet Americano/Mexicano
                  </button>
                )}
              </div>
            )}
          </div>
        ) : null

        const chat = joined || isCreator ? (
          <AmericanoChatPanel
            tournamentId={t.id}
            userId={profileId}
            userName={displayName}
            userAvatar={profile?.avatar || null}
            recipientIds={[
              ...(participantsByTournament[t.id] || []).map((p) => p.user_id),
              t.creator_id,
            ].filter(Boolean).map(String)}
            showToast={showToast}
            joined={joined && !asked && t.status === 'registration'}
            onShare={tournamentFull ? () => void shareTournament(t) : null}
            onAddToCalendar={() => addToCalendar(t)}
            onLeave={joined && !asked && !isCreator && t.status === 'registration' ? () => void answerSeat(t, false) : null}
            leaveBusy={busyId === t.id}
          />
        ) : null

        const results = t.status === 'playing' ? (
          <AmericanoResultsPanel
            tournament={t}
            people={enrichedParts}
            currentUserId={profileId}
            isHost={isCreator || isAdmin}
            onSaved={(now) => afterSave(t.id, now)}
            showToast={showToast}
            onProfileStatsRefresh={refreshProfileQuiet}
            onPlayer={openParticipantProfile}
            onRound={(round) => setOpenedRound({ id: t.id, round })}
            afterMatch={chat}
          />
        ) : t.status === 'completed' ? (
          <AmericanoFinalResults
            tournament={t}
            people={enrichedParts}
            currentUserId={profileId}
            isCreator={isCreator}
            onPlayer={openParticipantProfile}
          />
        ) : null

        return (
          <AmericanoDetailSheet
            open
            me={profile}
            presentation={embedInKampe ? 'page' : 'sheet'}
            onClose={() => (embedInKampe ? closeAmericanoDetail() : setDetailTournamentId(null))}
            tournament={t}
            courts={courts}
            dateLabel={dateLabel}
            status={detailStatus}
            participants={detailPlayers}
            joined={joined}
            tournamentFull={tournamentFull}
            liveRound={
              openedRound?.id === t.id
                ? openedRound.round
                : listMeta.roundProgress[t.id]?.liveRound ?? listMeta.liveRound[t.id] ?? null
            }
            roundProgress={listMeta.roundProgress[t.id] ?? null}
            playedDurationMinutes={
              t.status === 'completed'
                ? completedDetailCache[t.id]?.playedDurationMinutes ??
                  listMeta.playedDurationMinutes[t.id] ??
                  null
                : null
            }
            description={t.description}
            actions={
              <>
                {registrationActions}
                {t.status === 'playing' ? null : chat}
              </>
            }
            nextStep={nextStep}
            extras={manageExtras}
            results={results}
            onAddPlayer={canAddPlayers ? () => setAddPlayersTo(t.id) : undefined}
          />
        )
      })() : null}

      {detailTournament && addPlayersTo === detailTournament.id ? (
        <AddPlayersModal
          userId={profileId}
          slots={Number(detailTournament.player_slots)}
          players={(participantsByTournament[detailTournament.id] || []).map((p) => ({
            id: p.id,
            user_id: p.user_id,
            name: String(participantSnippets[p.user_id]?.full_name || p.display_name),
            avatar: participantSnippets[p.user_id]?.avatar,
            note: String(p.user_id) === String(profileId) ? 'Dig' : playerNote(p),
            removable: playerNote(p) !== '',
          }))}
          busy={Boolean(busyId)}
          onAdd={(player) => addPlayer(detailTournament, player)}
          onRemove={(participantId) => void kickParticipant(detailTournament.id, participantId)}
          onClose={() => setAddPlayersTo(null)}
        />
      ) : null}

      {participantStatsPick && (
        <PlayerStatsModal
          userId={participantStatsPick.userId}
          fallbackName={participantStatsPick.name}
          avatar={participantStatsPick.avatar}
          onClose={() => setParticipantStatsPick(null)}
          showToast={showToast}
        />
      )}

      {editTournament ? (
        <EditAmericanoModal
          tournament={editTournament}
          venueOptions={editVenueOptions}
          players={(participantsByTournament[editTournament.id] || []).length}
          saving={savingTournamentEdit}
          onSave={(patch: TournamentEditPatch) => { void saveTournamentEdit(editTournament, patch) }}
          onClose={() => setEditTournament(null)}
        />
      ) : null}

      {created ? (
        <CreatedTournamentReceipt
          tournament={created.tournament}
          people={created.people}
          creator={{ user_id: profileId, name: displayName, avatar: profile?.avatar }}
          showToast={showToast}
          onShare={(t) => void shareTournament(t)}
          onAddToCalendar={addToCalendar}
          onOpen={(id) => {
            setCreated(null)
            leaveForm(() => (embedInKampe ? openAmericanoDetail(id) : setDetailTournamentId(id)))
          }}
          onClose={() => setCreated(null)}
        />
      ) : null}
    </div>
  )
}
