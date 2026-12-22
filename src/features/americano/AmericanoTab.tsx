import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AlertTriangle } from 'lucide-react';
import { useNavigate, useLocation } from 'react-router-dom'
import { CalendarDays, ChevronDown, ChevronUp, Trash2, Check, Copy, Share2, ArrowRight, MapPin, Pencil } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../lib/AuthContext'
import { useConfirm } from '../../lib/ConfirmDialogProvider'
import { fetchCourtsCached } from '../../lib/courtsCache'
import { isScreenLoaded, markScreenLoaded, useScreenState } from '../../lib/screenCache.js'
import { fetchProfilesByIdMap } from '../../lib/profileQueries'
import { fetchRowsInChunks } from '../../lib/supabaseChunkFetch'
import { CreateAmericanoTournamentForm, type CreatedTournamentInfo } from './CreateAmericanoTournamentForm'
import { AmericanoChatPanel } from './AmericanoChatPanel'
import { EditAmericanoModal } from './EditAmericanoModal'
import { canEditTournament, tournamentEditChatMessage, tournamentEditNotificationBody } from '../../lib/americanoEdit.js'
import { getMatchVenueOptions } from '../../lib/matchVenueOptions'
import { sendAmericanoMessage } from '../../lib/americanoChatUtils'
import { createNotificationsForUsers } from '../../lib/notifications'
import { AmericanoResultsPanel } from './AmericanoResultsPanel'
import { AmericanoListCard } from './AmericanoListCard'
import { AmericanoDetailSheet, type AmericanoDetailPlayer } from './AmericanoDetailSheet'
import {
  getAmericanoRoundProgressFromMatches,
  resolveAmericanoCourtName,
} from './americanoDisplayUtils'
import { computeAmericanoPlayedDurationMinutes } from '../../lib/americanoPlayedDuration.js'
import { buildMexicanoStartRoundRows, isMexicanoFormat } from '../../lib/mexicanoSchedule.js'
import { buildAmericanoRoundRobinMatchRows } from '../../lib/americanoRoundRobinSchedule'
import { orderParticipantsForSchedule } from '../../lib/americanoParticipantOrder'
import type { AmericanoTournament, AmericanoParticipant } from './types'
import { formatMatchDateDa, formatTimeSlotDa, copenhagenTodayYmd } from '../../lib/matchDisplayUtils'
import {
  KampeDayList,
  KampeEmpty,
  KampeFilterEmpty,
  KampeLinks,
  KampeListHead,
  KampeListSkeleton,
  KampeOwn,
} from '../../components/kampe/KampeListParts'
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
  TOURNAMENT_EMPTY,
  TOURNAMENT_LOAD_ERROR_TITLE,
  TOURNAMENT_LOAD_ERROR_TOAST,
  TOURNAMENT_LOADING,
  TOURNAMENT_LOGIN_REQUIRED,
  TOURNAMENT_SECTION_LABEL,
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

const font = 'var(--pm-font)'

type ProfileLike = {
  id: string
  full_name?: string | null
  name?: string | null
  email?: string | null
  role?: string | null
  avatar?: string | null
}

type AmericanoSubTab = 'open' | 'playing' | 'completed'

/** Fra EditAmericanoModal (buildTournamentEditPatch). */
type TournamentEditPatch = {
  date: string
  time_slot: string
  duration_minutes: number
  court_id: string | null
  court_name: string
}

type Props = {
  profile?: ProfileLike | null
  showToast: (msg: string, type?: 'success' | 'error' | 'info') => void
  /** Gendan underfane efter tab/fokus/genindlæsning i samme session */
  initialSubTab?: AmericanoSubTab
  onAmericanoSubTabChange?: (tab: AmericanoSubTab) => void
  /** Indlejret under Kampe — skjul egen top-række; "Opret turnering" styres udefra */
  embedInKampe?: boolean
  /** Kampe-fanen er aktiv (til notifikations-deep-link) */
  tabActive?: boolean
  /** Styret opret-formular (sammen med onCreateOpenChange) */
  createOpen?: boolean
  onCreateOpenChange?: (open: boolean) => void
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
  user_id: string
  display_name: string
  joined_at: string
}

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
const AMERICANO_PARTICIPANT_LIST_SELECT = 'id, tournament_id, user_id, display_name, joined_at'
const AMERICANO_SNIPPET_SELECT = 'id, avatar, full_name, name, americano_elo_rating'

function statusForAmericanoView(view: AmericanoSubTab): 'registration' | 'playing' | 'completed' {
  if (view === 'open') return 'registration'
  if (view === 'playing') return 'playing'
  return 'completed'
}

function groupAmericanoParticipants(rawRows: Record<string, unknown>[]): Record<string, ParticipantListRow[]> {
  const grouped: Record<string, ParticipantListRow[]> = {}
  for (const raw of rawRows) {
    const tid = String(raw.tournament_id)
    const row: ParticipantListRow = {
      id: String(raw.id),
      tournament_id: tid,
      user_id: String(raw.user_id),
      display_name: String(raw.display_name || 'Spiller').trim() || 'Spiller',
      joined_at: String(raw.joined_at || ''),
    }
    if (!grouped[tid]) grouped[tid] = []
    grouped[tid].push(row)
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
    for (const p of list) uidSet.add(p.user_id)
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
  initialSubTab,
  onAmericanoSubTabChange,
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
  const closeAmericanoDetail = useCallback(() => {
    // Tilbage til den liste, man kom fra: Kampe husker selv, om det var "Alle" eller Americano.
    navigate(buildKampeListPath(KAMPE_FORMAT_PADEL), { state: { keepScroll: true } })
  }, [navigate])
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
  const [loadError, setLoadError] = useState('')
  const [detailFetchStatus, setDetailFetchStatus] = useState<'idle' | 'loading' | 'ready' | 'missing' | 'error'>('idle')
  const [detailHydrateNonce, setDetailHydrateNonce] = useState(0)
  const [createOpenInternal, setCreateOpenInternal] = useState(false)
  const createControlled = typeof createOpen === 'boolean'
  const showCreate = createControlled ? createOpen : createOpenInternal
  const setShowCreate = (open: boolean) => {
    onCreateOpenChange?.(open)
    if (!createControlled) setCreateOpenInternal(open)
  }
  const createFormRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (showCreate && typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }, [showCreate]);

  const [busyId, setBusyId] = useState<string | null>(null)
  const [americanoView, setAmericanoView] = useState<AmericanoSubTab>(() => initialSubTab ?? 'open')
  const americanoViewRef = useRef<AmericanoSubTab>(americanoView)
  americanoViewRef.current = americanoView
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
        pointsByUserId: Record<string, number>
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
  const [americanoHelpOpen, setAmericanoHelpOpen] = useState<boolean>(false)

  useEffect(() => {
    if (showCreate) setAmericanoHelpOpen(false)
  }, [showCreate])

  const [createdTournamentReceipt, setCreatedTournamentReceipt] = useState<CreatedTournamentInfo | null>(null)
  const [editTournament, setEditTournament] = useState<AmericanoTournament | null>(null)
  const [savingTournamentEdit, setSavingTournamentEdit] = useState(false)
  const editVenueOptions = useMemo(() => getMatchVenueOptions(courts), [courts])
  const [receiptUrlCopied, setReceiptUrlCopied] = useState(false)

  const load = useCallback(async () => {
    // Kun første gang vises "Indlæser…". Bagefter bliver listen stående, mens der hentes nyt.
    if (!hasListRef.current) setLoading(true)
    setRosterLoading(false)
    setLoadError('')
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
          if (t?.id) byId.set(String(t.id), t)
        }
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

      const viewStatus = statusForAmericanoView(americanoViewRef.current)
      const viewTournaments = tournamentList.filter((t) => t.status === viewStatus)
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
      showToast(TOURNAMENT_LOAD_ERROR_TOAST)
      if (hasListRef.current) return // listen, vi allerede har, bliver stående
      setLoadError(`${TOURNAMENT_LOAD_ERROR_TITLE} lige nu.`)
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
        if (!tournament) {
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
          .select('id, tournament_id, user_id, display_name, joined_at')
          .eq('tournament_id', tRow.id)
        if (cancelled) return
        if (pErr) throw pErr

        const partRows: ParticipantListRow[] = (parts || []).map((raw: Record<string, unknown>) => ({
          id: String(raw.id),
          tournament_id: String(raw.tournament_id),
          user_id: String(raw.user_id),
          display_name: String(raw.display_name || 'Spiller').trim() || 'Spiller',
          joined_at: String(raw.joined_at || ''),
        }))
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
    if (initialSubTab === 'open' || initialSubTab === 'playing' || initialSubTab === 'completed') {
      setAmericanoView(initialSubTab)
    }
  }, [initialSubTab])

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
    const st = String(t.status || '').toLowerCase()
    if (st === 'registration') setAmericanoView('open')
    else if (st === 'playing') setAmericanoView('playing')
    else setAmericanoView('completed')
  }, [embedDetailId, tabActive, embedInKampe, loading, rows, detailFetchStatus])

  useEffect(() => {
    const uidSet = new Set<string>()
    for (const t of rows) {
      if (t.status !== 'playing' && t.status !== 'registration' && t.status !== 'completed') continue
      for (const p of participantsByTournament[t.id] || []) {
        uidSet.add(p.user_id)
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
    if (!profileId || loading) return undefined
    const status = statusForAmericanoView(americanoView)
    const viewTournaments = rows.filter((t) => t.status === status)
    const missing = viewTournaments.filter((t) => !loadedRosterIdsRef.current.has(t.id))
    if (missing.length === 0) {
      setRosterLoading(false)
      return undefined
    }

    let cancelled = false
    setRosterLoading(true)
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
        if (!cancelled) setRosterLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [americanoView, rows, loading, profileId, joinedIds, setListMeta, setLoadedRosterIds, setParticipantSnippets, setParticipantsByTournament])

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
      const partIdToUser = new Map(parts.map((p) => [p.id, p.user_id]))
      const [matchesRes, eloRes] = await Promise.all([
        supabase.from('americano_matches').select('*').eq('tournament_id', t.id),
        supabase.from('americano_elo_history').select('user_id, change').eq('tournament_id', t.id),
      ])
      if (cancelled) return
      const pointsByUserId: Record<string, number> = {}
      parts.forEach((p) => {
        pointsByUserId[p.user_id] = 0
      })
      ;(matchesRes.data || []).forEach((m) => {
        if (m.team_a_score == null || m.team_b_score == null) return
        const a = m.team_a_score
        const b = m.team_b_score
        if (a + b !== P) return
        const add = (partId: string, pts: number) => {
          const uid = partIdToUser.get(partId)
          if (uid) pointsByUserId[uid] = (pointsByUserId[uid] ?? 0) + pts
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
          [t.id]: { pointsByUserId, eloByUserId, playedDurationMinutes },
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

  const filterTournamentRow = useCallback(
    (t: AmericanoTournament) => {
      if (scope === 'mine' && !joinedIds.has(t.id)) return false
      // Private turneringer skjules for andre end opretteren/deltagere
      if (t.is_public === false && String(t.creator_id) !== String(profileId) && !joinedIds.has(t.id)) return false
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
    [scope, joinedIds, profileId, listRegionFilter, creatorAreasByUserId, courts, searchQuery, participantsByTournament],
  )

  const filteredRows = useMemo(
    () => (loading || !profileId ? [] : rows.filter(filterTournamentRow)),
    [loading, profileId, rows, filterTournamentRow],
  )

  const openAmericanos = useMemo(() => {
    const todayCph = copenhagenTodayYmd()
    // Den næste turnering først, som i en kalender (de spillede står nyeste først).
    return filteredRows
      .filter((t) => t.status === 'registration' && String(t.tournament_date || '') >= todayCph)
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

  const visibleRows = useMemo(
    () =>
      americanoView === 'open'
        ? openAmericanos
        : americanoView === 'playing'
          ? playingAmericanosFiltered
          : completedAmericanosFiltered,
    [americanoView, openAmericanos, playingAmericanosFiltered, completedAmericanosFiltered],
  )

  useEffect(() => {
    onFilteredCountChange?.(visibleRows.length)
  }, [visibleRows.length, onFilteredCountChange])

  const startTournament = async (t: AmericanoTournament, forceAsAdmin = false) => {
    const isCreatorOrAdmin = String(t.creator_id) === String(profileId) || isAdmin
    if (!isCreatorOrAdmin) {
      showToast('Kun opretteren eller en admin kan starte Americano/Mexicano.')
      return
    }
    if (forceAsAdmin) {
      const ok = await ask({
        message: `Gennemtving start af "${t.name}" som admin? Americano/Mexicano er ikke fyldt endnu.`,
        confirmLabel: 'Ja, start',
      })
      if (!ok) return
    }
    setBusyId(t.id)
    try {
      const { data: parts, error: pErr } = await supabase
        .from('americano_participants')
        .select('id, joined_at')
        .eq('tournament_id', t.id)
        .order('joined_at', { ascending: true })
        .order('id', { ascending: true })
      if (pErr) throw pErr
      const list = (parts || []) as Pick<AmericanoParticipant, 'id' | 'joined_at'>[]
      const slots = Number(t.player_slots)
      const n = list.length
      const participantIds = orderParticipantsForSchedule(list, t.id)
      const format = t.format ?? 'americano'
      let matchRows
      const passes: 1 | 2 = Number(t.opponent_passes) === 2 ? 2 : 1
      const courts = Math.max(1, Number(t.courts_per_round) || 1)
      if (forceAsAdmin) {
        // Admin: brug faktisk antal tilmeldte som schedule-basis (kræver 4–16)
        if (n < 4 || n > 16) {
          showToast(`Kan ikke gennemtvinge: ${n} tilmeldte er ikke gyldigt (kræver 4–16).`)
          return
        }
        if (isMexicanoFormat(format)) {
          const ppm = Number(t.points_per_match)
          const P = ppm === 16 || ppm === 24 || ppm === 32 ? ppm : 16
          matchRows = buildMexicanoStartRoundRows(t.id, participantIds, P, passes, courts)
        } else {
          matchRows = buildAmericanoRoundRobinMatchRows(t.id, participantIds, courts, passes)
        }
      } else {
        if (n !== slots) {
          showToast(`Americano/Mexicano skal være fyldt før start: ${slots} tilmeldte kræves (nu: ${n}).`)
          return
        }
        if (n < 4 || n > 16) {
          showToast(`Ugyldigt antal spillere: ${n}. Kræver 4–16.`)
          return
        }
        if (isMexicanoFormat(format)) {
          const ppm = Number(t.points_per_match)
          const P = ppm === 16 || ppm === 24 || ppm === 32 ? ppm : 16
          matchRows = buildMexicanoStartRoundRows(t.id, participantIds, P, passes, courts)
        } else {
          matchRows = buildAmericanoRoundRobinMatchRows(t.id, participantIds, courts, passes)
        }
      }

      await supabase.from('americano_matches').delete().eq('tournament_id', t.id)

      const { error: mErr } = await supabase.from('americano_matches').insert(matchRows)
      if (mErr) throw mErr

      const { error: uErr } = await supabase
        .from('americano_tournaments')
        .update({ status: 'playing', updated_at: new Date().toISOString() })
        .eq('id', t.id)
      if (uErr) throw uErr

      void notifyAmericanoTournamentStarted(t, profileId)
      showToast(
        isMexicanoFormat(format)
          ? 'Mexicano startet — runde 1 er klar. Næste runder genereres når resultater gemmes.'
          : 'Americano startet — runder genereret.',
      )
      await load()
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e)
      showToast('Kunne ikke starte: ' + msg)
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
    setBusyId(tournamentId)
    try {
      const { count, error: cErr } = await supabase
        .from('americano_participants')
        .select('*', { count: 'exact', head: true })
        .eq('tournament_id', tournamentId)
      if (cErr) throw cErr
      if ((count ?? 0) >= maxSlots) {
        showToast('Americano/Mexicano er fuld.')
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
      showToast('Du er tilmeldt!')
      await load()
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e)
      if (/tournament_full/i.test(msg)) {
        showToast('Americano/Mexicano er fuld.')
      } else if (/tournament_not_open/i.test(msg)) {
        showToast('Tilmeldingen er lukket.')
      } else {
        showToast('Kunne ikke tilmelde: ' + msg)
      }
    } finally {
      setBusyId(null)
    }
  }

  const leaveTournament = async (tournamentId: string) => {
    const tournament = rows.find((x) => x.id === tournamentId)
    if (String(tournament?.status || '').toLowerCase() !== 'registration') {
      showToast('Du kan kun afmelde dig mens tilmeldingen er åben.')
      return
    }
    const countBefore = (participantsByTournament[tournamentId] || []).length
    setBusyId(tournamentId)
    try {
      const { error } = await supabase
        .from('americano_participants')
        .delete()
        .eq('tournament_id', tournamentId)
        .eq('user_id', profileId)
      if (error) throw error
      if (tournament) {
        void notifyAmericanoSpotOpened(tournament, profileId, {
          countBeforeLeave: countBefore,
          maxSlots: tournament.player_slots,
        })
      }
      showToast('Du er afmeldt.')
      await load()
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e)
      showToast('Kunne ikke afmelde: ' + msg)
    } finally {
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
      showToast('Kunne ikke fjerne spiller: ' + msg)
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
      })
      if (error) throw error
      const myName = String(profile?.full_name || profile?.name || displayName || '')
      try {
        await sendAmericanoMessage({
          tournamentId: t.id,
          senderId: profileId,
          senderName: myName || 'Spiller',
          senderAvatar: profile?.avatar || null,
          content: tournamentEditChatMessage(patch),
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
          tournamentEditNotificationBody(patch, myName, formatLabel),
          null,
          { entityType: 'americano', entityId: t.id },
        )
        if (notifyErr) console.warn('americano edit notify:', notifyErr)
      }
      setEditTournament(null)
      showToast('Turneringen er opdateret.', 'success')
      await load()
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String((e as { message?: string })?.message || e)
      showToast('Kunne ikke gemme: ' + msg, 'error')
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
      if (embedInKampe) closeAmericanoDetail()
      else setDetailTournamentId(null)
      await load()
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e)
      showToast('Kunne ikke slette: ' + msg)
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
      <div className="pm-state-card pm-state-card--error" style={{ fontFamily: font }}>
        <div className="pm-state-icon" aria-hidden="true"><AlertTriangle size={24} /></div>
        <div className="pm-state-title">{TOURNAMENT_LOAD_ERROR_TITLE}</div>
        <div className="pm-state-copy">{loadError}</div>
        <div className="pm-state-actions">
          <button type="button" onClick={() => void load()} style={{ ...btn(true), fontSize: 13 }}>
            Prøv igen
          </button>
        </div>
      </div>
    )
  }

  if (!profileId) {
    return (
      <div className="pm-state-card pm-state-card--warning" style={{ fontFamily: font }}>
        <div className="pm-state-icon">🔒</div>
        <div className="pm-state-title">Du skal være logget ind</div>
        <div className="pm-state-copy">{TOURNAMENT_LOGIN_REQUIRED}</div>
      </div>
    )
  }

  const openView = (nextTab: AmericanoSubTab) => {
    const nextStatus = statusForAmericanoView(nextTab)
    if (rows.some((t) => t.status === nextStatus && !loadedRosterIdsRef.current.has(t.id))) {
      setRosterLoading(true)
    }
    setAmericanoView(nextTab)
    onAmericanoSubTabChange?.(nextTab)
  }

  const renderListCard = (t: AmericanoTournament) => {
    const parts = participantsByTournament[t.id] || []
    const listParticipants = parts.map((p) => {
      const snap = participantSnippets[p.user_id]
      return {
        user_id: p.user_id,
        display_name: String(snap?.full_name || snap?.name || p.display_name).trim() || p.display_name,
        avatar: snap?.avatar || null,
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
        status={t.status}
        joined={joinedIds.has(t.id)}
        tournamentFull={parts.length === Number(t.player_slots)}
        liveRound={listMeta.roundProgress[t.id]?.liveRound ?? listMeta.liveRound[t.id] ?? null}
        roundProgress={listMeta.roundProgress[t.id] ?? null}
        myEloChange={listMeta.myEloChange[t.id] ?? null}
        onClick={() => (embedInKampe ? openAmericanoDetail(t.id) : setDetailTournamentId(t.id))}
      />
    )
  }
  const filterCount = listHead.filterCount ?? 0
  const openSeatCount = openAmericanos.filter(
    (t) => (participantsByTournament[t.id] || []).length < Number(t.player_slots),
  ).length

  const activeDetailId = embedInKampe ? embedDetailId : detailTournamentId
  const detailTournament = activeDetailId
    ? rows.find((x) => x.id === activeDetailId) ?? null
    : null

  const buildDetailPlayers = (
    t: AmericanoTournament,
    manageToolsOpen: boolean,
    canManageTournament: boolean
  ): AmericanoDetailPlayer[] => {
    const parts = participantsByTournament[t.id] || []
    const cache = completedDetailCache[t.id]
    return parts.map((p) => {
      const snap = participantSnippets[p.user_id]
      const name = String(snap?.full_name || snap?.name || p.display_name).trim() || p.display_name
      const isMe = String(p.user_id) === String(profileId)
      const canKickPlayer = canManageTournament && manageToolsOpen && !isMe
      const eloRaw = snap?.americano_elo_rating
      return {
        id: p.id,
        user_id: p.user_id,
        name,
        avatar: snap?.avatar || null,
        isMe,
        isCreator: String(p.user_id) === String(t.creator_id),
        elo: eloRaw != null && Number.isFinite(Number(eloRaw)) ? Math.round(Number(eloRaw)) : null,
        points: cache?.pointsByUserId[p.user_id],
        eloChange: cache?.eloByUserId[p.user_id]?.change,
        onView: () => openParticipantProfile(p.user_id, p.display_name),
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
            onClick={() => setShowCreate(!showCreate)}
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
        <div ref={createFormRef} className="pm-create-form-anchor pm-create-form-panel" style={{ marginBottom: 24 }}>
          <CreateAmericanoTournamentForm
            userId={profileId}
            displayName={displayName}
            courts={courts}
            onCreated={async (info) => {
              setShowCreate(false)
              setCreatedTournamentReceipt(info)
              await load()
            }}
            onCancel={() => setShowCreate(false)}
          />
        </div>
      ) : !embedDetailId ? (
        <>
      {americanoView === 'open' ? (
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
                      : filterCount > 0 ? 'Ingen turneringer passer' : TOURNAMENT_EMPTY.noneOpen
              }
              {...listHead}
            />
            {rosterLoading ? (
              <KampeListSkeleton label={TOURNAMENT_LOADING} />
            ) : openAmericanos.length > 0 ? (
              <KampeDayList items={openAmericanos} getDate={(t) => t.tournament_date} renderItem={renderListCard} />
            ) : filterCount > 0 && onFilterReset ? (
              <KampeFilterEmpty onReset={onFilterReset} />
            ) : (
              <KampeEmpty
                copy={TOURNAMENT_EMPTY.createPrompt}
                primary={{ label: TOURNAMENT_EMPTY.createButton, onClick: () => setShowCreate(true) }}
              />
            )}
          </div>
          <div className="pm-kl-aside">
            {!rosterLoading && (openAmericanos.length > 0 || filterCount > 0) ? (
              <KampeOwn copy={openAmericanos.length > 0 ? 'Passer ingen af dem?' : 'Eller lav en turnering selv'} label="Opret din egen" onClick={() => setShowCreate(true)} />
            ) : null}
            <KampeLinks
              links={[
                playingAmericanosFiltered.length > 0 && {
                  id: 'playing',
                  label: 'I gang',
                  count: playingAmericanosFiltered.length,
                  onClick: () => openView('playing'),
                },
                completedAmericanosFiltered.length > 0 && {
                  id: 'completed',
                  label: 'Spillede turneringer',
                  count: completedAmericanosFiltered.length,
                  onClick: () => openView('completed'),
                },
              ]}
            />
            {/* Forklaringen står under listen, som "Sådan fungerer 2v2-kampe" (ejeren 16. dec. 2026). */}
            <div className="pm-help-box" style={{ marginTop: 16 }}>
              <button
                className="pm-hit-44"
                type="button"
                onClick={() => setAmericanoHelpOpen((v) => !v)}
                aria-expanded={americanoHelpOpen}
                style={{
                  width: '100%',
                  border: 'none',
                  background: 'transparent',
                  padding: 0,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  textAlign: 'left',
                }}
              >
                <span className="pm-help-box-title">Sådan fungerer Americano & Mexicano</span>
                <span className="pm-help-box-chevron">
                  {americanoHelpOpen ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                </span>
              </button>
              {americanoHelpOpen ? (
                <div className="pm-help-box-content" style={{ marginTop: 8 }}>
                  <div className="pm-help-box-item">
                    <span style={{ flexShrink: 0 }}>1.</span>
                    <span><strong>Americano er et af de mest udbredte formater</strong> og er lavet til social, hurtig afvikling med mange kampe.</span>
                  </div>
                  <div className="pm-help-box-item">
                    <span style={{ flexShrink: 0 }}>2.</span>
                    <span>Du har ikke fast makker: der spilles double, og du får <strong>skiftende makkere og modstandere</strong> fra runde til runde.</span>
                  </div>
                  <div className="pm-help-box-item">
                    <span style={{ flexShrink: 0 }}>3.</span>
                    <span>Kampe spilles typisk til et fast antal point (fx 16/24/32) eller på tid. Hvert point tæller i resultatet.</span>
                  </div>
                  <div className="pm-help-box-item">
                    <span style={{ flexShrink: 0 }}>4.</span>
                    <span>Stillingen er <strong>individuel</strong>: dine kamp-point lægges sammen, og spilleren med flest point vinder Americano/Mexicano.</span>
                  </div>
                  <div className="pm-help-box-item">
                    <span style={{ flexShrink: 0 }}>5.</span>
                    <span><strong>Americano:</strong> Hele rundeplanen laves når Americano startes — alle kampe er kendt på forhånd.</span>
                  </div>
                  <div className="pm-help-box-item">
                    <span style={{ flexShrink: 0 }}>6.</span>
                    <span><strong>Mexicano:</strong> Runde 1 ved start; derefter parres næste kamp ud fra stilling (1.+4. vs 2.+3. på banen). Nye runder genereres når resultater er gemt.</span>
                  </div>
                  <div className="pm-help-box-item">
                    <span style={{ flexShrink: 0 }}>7.</span>
                    <span>
                      Antal baner pr. runde betyder: på hver bane spiller <strong>4 (2v2)</strong>, og resten sidder over pr. runde (i Mexicano kan det være forskellige spillere fra runde til runde).
                    </span>
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      ) : (
        <div className="pm-kl-grid pm-kl-grid--solo">
          <KampeListHead
            title={americanoView === 'playing' ? 'I gang' : 'Spillede turneringer'}
            onBack={() => openView('open')}
            {...listHead}
          />
          {rosterLoading ? (
            <KampeListSkeleton label={TOURNAMENT_LOADING} />
          ) : visibleRows.length === 0 ? (
            <KampeEmpty copy={americanoView === 'playing' ? TOURNAMENT_EMPTY.nonePlaying : TOURNAMENT_EMPTY.noneCompleted} />
          ) : americanoView === 'playing' ? (
            <KampeDayList items={visibleRows} getDate={(t) => t.tournament_date} renderItem={renderListCard} />
          ) : (
            // Datoen står på kortet, når turneringen er spillet.
            <div className="pm-kl-days"><div className="pm-kl-cards">{visibleRows.map(renderListCard)}</div></div>
          )}
        </div>
      )}
        </>
      ) : null}

      {embedDetailId && !detailTournament ? (
        detailFetchStatus === 'missing' ? (
          <div className="pm-state-card pm-state-card--error" style={{ marginBottom: 14 }}>
            <div className="pm-state-icon" aria-hidden="true"><AlertTriangle size={24} /></div>
            <div className="pm-state-title">Turneringen blev ikke fundet</div>
            <div className="pm-state-copy">Den kan være slettet, eller du har ikke adgang til den længere.</div>
            <div className="pm-state-actions">
              <button type="button" onClick={closeAmericanoDetail} style={{ ...btn(true), fontSize: 13 }}>
                Tilbage
              </button>
            </div>
          </div>
        ) : detailFetchStatus === 'error' ? (
          <div className="pm-state-card pm-state-card--error" style={{ marginBottom: 14 }}>
            <div className="pm-state-icon" aria-hidden="true"><AlertTriangle size={24} /></div>
            <div className="pm-state-title">Turneringen kunne ikke indlæses</div>
            <div className="pm-state-copy">Tjek din forbindelse og prøv igen.</div>
            <div className="pm-state-actions" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button type="button" onClick={() => setDetailHydrateNonce((n) => n + 1)} style={{ ...btn(true), fontSize: 13 }}>
                Prøv igen
              </button>
              <button type="button" onClick={closeAmericanoDetail} style={{ ...btn(false), fontSize: 13 }}>
                Tilbage
              </button>
            </div>
          </div>
        ) : (
          <div className="pm-state-card pm-state-card--loading" style={{ marginBottom: 14 }}>
            <div className="pm-spinner pm-state-spinner" />
            <div className="pm-state-title">Indlæser turnering…</div>
          </div>
        )
      ) : null}

      {detailTournament ? (() => {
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
        const enrichedParts = (participantsByTournament[t.id] || []).map((p) => {
          const snap = participantSnippets[p.user_id]
          return {
            id: p.id,
            user_id: p.user_id,
            display_name:
              String(snap?.full_name || snap?.name || p.display_name).trim() || p.display_name,
            avatar: snap?.avatar || null,
            full_name: snap?.full_name || null,
          }
        })

        const registrationActions =
          t.status === 'registration' ? (
            <>
              {!joined && (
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
              {joined && !isCreator && (
                <button
                  type="button"
                  disabled={busyId === t.id}
                  onClick={() => leaveTournament(t.id)}
                  style={{
                    ...btn(false),
                    width: '100%',
                    justifyContent: 'center',
                    padding: '12px',
                    fontSize: 14,
                    fontWeight: 700,
                    borderRadius: 'var(--pm-radius-sm)',
                    cursor: busyId === t.id ? 'wait' : 'pointer',
                  }}
                >
                  Afmeld
                </button>
              )}
            </>
          ) : null

        const joinedNote =
          joined && t.status === 'registration' ? (
            <span
              className="pm-feedback-inline-note pm-feedback-inline-note--info"
              style={{ alignSelf: 'center' }}
            >
              Du er tilmeldt
            </span>
          ) : null

        const manageExtras = canManageTournament ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 4 }}>
            <button
              type="button"
              className="pm-kd-primary"
              disabled={busyId === t.id || !tournamentFull}
              title={
                tournamentFull
                  ? 'Lav runderne og start turneringen'
                  : `Kræver ${slotsConfigured} tilmeldte (nu ${partCount})`
              }
              onClick={() => startTournament(t)}
              style={{ cursor: busyId === t.id ? 'wait' : tournamentFull ? 'pointer' : 'not-allowed' }}
            >
              {busyId === t.id ? 'Starter…' : `Start ${isMexicanoFormat(t.format || '') ? 'Mexicano' : 'Americano'}`}
            </button>
            {!tournamentFull ? (
              <span className="pm-feedback-inline-note pm-feedback-inline-note--info">
                Kræver {slotsConfigured} tilmeldte for at starte — der er {partCount} nu.
              </span>
            ) : null}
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
                {isAdmin && !tournamentFull && partCount >= 5 && (
                  <button
                    type="button"
                    disabled={busyId === t.id}
                    onClick={() => startTournament(t, true)}
                    style={{
                      ...btn(false),
                      fontSize: 13,
                      padding: '8px 14px',
                      borderColor: theme.warm,
                      color: theme.warm,
                      cursor: busyId === t.id ? 'wait' : 'pointer',
                    }}
                  >
                    ⚡ Gennemtving start (Admin)
                  </button>
                )}
                {canEditTournament({ isCreator, status: t.status }) && (
                  <button
                    type="button"
                    onClick={() => setEditTournament(t)}
                    style={{ ...btn(false), fontSize: 13, padding: '8px 14px', display: 'inline-flex', alignItems: 'center', gap: 6 }}
                  >
                    <Pencil size={14} aria-hidden />
                    Ret bane, dato og tid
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

        const playingPrimaryAction =
          t.status === 'playing' && joined ? (
            <button
              type="button"
              className="pm-americano-v2-detail-live-btn"
              onClick={() => {
                const el = document.querySelector('.pm-americano-v2-detail-results')
                el?.scrollIntoView({ behavior: 'smooth', block: 'start' })
              }}
            >
              Se live scoreboard
            </button>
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
              listMeta.roundProgress[t.id]?.liveRound ?? listMeta.liveRound[t.id] ?? null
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
                {playingPrimaryAction}
                {joined || isCreator ? (
                  <AmericanoChatPanel
                    tournamentId={t.id}
                    userId={profileId}
                    userName={displayName}
                    userAvatar={profile?.avatar || null}
                    recipientIds={[
                      ...(participantsByTournament[t.id] || []).map((p) => String(p.user_id)),
                      String(t.creator_id),
                    ]}
                    showToast={showToast}
                  />
                ) : null}
              </>
            }
            joinedNote={joinedNote}
            extras={manageExtras}
            resultsPanel={
              joined && t.status === 'playing' ? (
                <AmericanoResultsPanel
                  tournament={t}
                  currentUserId={profileId}
                  isAdmin={isAdmin}
                  onSaved={load}
                  showToast={showToast}
                  onProfileStatsRefresh={refreshProfileQuiet}
                />
              ) : null
            }
            completedTournament={
              t.status === 'completed'
                ? {
                    participants: enrichedParts,
                    currentUserId: profileId,
                    isCreator,
                    onParticipantView: openParticipantProfile,
                  }
                : null
            }
          />
        )
      })() : null}

      {participantStatsPick && (
        <PlayerStatsModal
          userId={participantStatsPick.userId}
          fallbackName={participantStatsPick.name}
          avatar={participantStatsPick.avatar}
          onClose={() => setParticipantStatsPick(null)}
        />
      )}

      {editTournament ? (
        <EditAmericanoModal
          tournament={editTournament}
          venueOptions={editVenueOptions}
          saving={savingTournamentEdit}
          onSave={(patch: TournamentEditPatch) => { void saveTournamentEdit(editTournament, patch) }}
          onClose={() => setEditTournament(null)}
        />
      ) : null}

      {/* Turnering oprettet kvittering */}
      {createdTournamentReceipt && (() => {
        const t = createdTournamentReceipt
        const formatLabel = t.format === 'mexicano' ? 'MEXICANO' : 'AMERICANO'
        const datePart = t.tournament_date ? formatMatchDateDa(t.tournament_date) : ''
        const timeStr = t.time_slot ? `Kl. ${formatTimeSlotDa(t.time_slot)}` : ''
        const tournamentUrl = absoluteUrl(buildPublicTournamentPath(t.id))
        const handleCopy = () => {
          if (!tournamentUrl) return
          navigator.clipboard?.writeText(tournamentUrl).then(() => {
            setReceiptUrlCopied(true)
            setTimeout(() => setReceiptUrlCopied(false), 2000)
          }).catch(() => showToast('Kopiering mislykkedes'))
        }
        const handleShare = async () => {
          const result = await shareAmericanoTournament({
            tournament: t,
            hostName: String(profile?.full_name || profile?.name || ''),
            // Opretteren er meldt til ved oprettelse.
            participantCount: Math.max(1, (participantsByTournament[t.id] || []).length),
          })
          const msg = shareResultToastMessage(result)
          if (msg) showToast(msg, result.ok ? 'success' : 'error')
        }
        return (
          <div style={{ position: 'fixed', inset: 0, zIndex: 1200, background: theme.bg, display: 'flex', flexDirection: 'column', fontFamily: font }}>
            {/* Header */}
            <div style={{ display: 'flex', alignItems: 'center', padding: 'max(10px, calc(env(safe-area-inset-top) + 8px)) 14px 10px', borderBottom: '1px solid ' + theme.border, background: theme.surface, flexShrink: 0 }}>
              <h2 style={{ flex: 1, fontSize: 17, fontWeight: 800, letterSpacing: '-0.02em', margin: 0, textAlign: 'center' }}>PadelMakker</h2>
            </div>

            <div style={{ flex: 1, overflowY: 'auto', paddingBottom: 80 }}>
              {/* Checkmark */}
              <div style={{ display: 'flex', justifyContent: 'center', marginTop: 24 }}>
                <div style={{ width: 72, height: 72, borderRadius: '50%', background: theme.navy, color: 'var(--pm-on-accent)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <Check size={32} strokeWidth={2.8} />
                </div>
              </div>

              {/* Title */}
              <div style={{ textAlign: 'center', padding: '16px 32px 0' }}>
                <div style={{ fontSize: 19, fontWeight: 700, letterSpacing: '-0.3px', color: theme.text }}>Turnering oprettet!</div>
                <p style={{ fontSize: 13, color: theme.textMid, marginTop: 6, marginBottom: 0 }}>Din turnering er nu synlig for andre spillere.</p>
              </div>

              {/* Summary card */}
              <div style={{ margin: '16px 18px 0', background: theme.surface, borderRadius: 'var(--pm-radius-sm)', border: '1px solid ' + theme.border, padding: '14px 16px' }}>
                <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap' as const, alignItems: 'center' }}>
                  <span style={{ background: theme.navy, color: 'var(--pm-on-accent)', borderRadius: 6, padding: '3px 9px', fontSize: 12, fontWeight: 700, letterSpacing: 0 }}>{formatLabel}</span>
                </div>

                {/* Name */}
                {t.name && (
                  <div style={{ fontSize: 14, fontWeight: 700, color: theme.text, marginTop: 10 }}>{t.name}</div>
                )}

                {/* Date row */}
                {(datePart || timeStr) && (
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, marginTop: 10 }}>
                    <div style={{ width: 28, height: 28, borderRadius: 'var(--pm-radius-sm)', background: theme.surfaceAlt, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      <CalendarDays size={14} color={theme.textMid} />
                    </div>
                    <div style={{ fontSize: 13, lineHeight: 1.55 }}>
                      {datePart && <b style={{ color: theme.text, display: 'block' }}>{datePart}</b>}
                      {timeStr && <span style={{ color: theme.textMid }}>{timeStr} · {t.points_per_match} point pr. kamp</span>}
                    </div>
                  </div>
                )}

                {/* Location row */}
                {t.court_name && (
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, marginTop: 8 }}>
                    <div style={{ width: 28, height: 28, borderRadius: 'var(--pm-radius-sm)', background: theme.surfaceAlt, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      <MapPin size={14} color={theme.textMid} />
                    </div>
                    <div style={{ fontSize: 13, lineHeight: 1.55 }}>
                      <b style={{ color: theme.text }}>{t.court_name}</b>
                    </div>
                  </div>
                )}

                {/* Slots row */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 13, paddingTop: 12, borderTop: '1px solid ' + theme.border }}>
                  <span style={{ fontSize: 12, color: theme.textMid }}>Pladser</span>
                  <span style={{ fontSize: 12, color: theme.textMid, fontWeight: 600 }}>1/{t.player_slots} pladser optaget</span>
                </div>
              </div>

              {/* Share section */}
              <div style={{ fontSize: 11, fontWeight: 700, color: theme.textMid, padding: '16px 18px 8px' }}>
                Del turnering
              </div>
              <div style={{ margin: '0 18px 12px', background: theme.surface, borderRadius: 'var(--pm-radius-sm)', border: '1px solid ' + theme.border, display: 'flex', alignItems: 'center', gap: 8, padding: '10px 12px' }}>
                <span style={{ flex: 1, fontSize: 12, color: theme.textMid, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' as const }}>
                  {tournamentUrl || 'padelmakker.dk/turnering/…'}
                </span>
                <button
                  type="button"
                  onClick={handleCopy}
                  style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12, fontWeight: 600, padding: '5px 10px', borderRadius: 999, border: '1px solid ' + theme.border, background: theme.surfaceAlt, color: receiptUrlCopied ? theme.green : theme.textMid, cursor: 'pointer', flexShrink: 0, fontFamily: font }}
                >
                  <Copy size={12} />
                  {receiptUrlCopied ? 'Kopieret!' : 'Kopiér'}
                </button>
              </div>

              {/* Action buttons */}
              <div style={{ padding: '0 18px', display: 'flex', flexDirection: 'column' as const, gap: 9 }}>
                <button
                  type="button"
                  onClick={() => { void handleShare() }}
                  style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, width: '100%', padding: '11px 16px', borderRadius: 'var(--pm-radius-sm)', border: '1px solid ' + theme.border, background: theme.surface, color: theme.text, fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: font }}
                >
                  <Share2 size={15} />
                  Send invitation til venner
                </button>
              </div>
            </div>

            {/* CTA bar */}
            <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, padding: '12px 18px calc(12px + env(safe-area-inset-bottom))', background: theme.surface, borderTop: '1px solid ' + theme.border }}>
              <button
                type="button"
                onClick={() => { setCreatedTournamentReceipt(null) }}
                style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, width: '100%', padding: '13px 16px', borderRadius: 'var(--pm-radius-sm)', border: 'none', background: theme.navy, color: 'var(--pm-on-accent)', fontSize: 14, fontWeight: 700, cursor: 'pointer', fontFamily: font }}
              >
                Gå til turneringer
                <ArrowRight size={16} strokeWidth={2.4} />
              </button>
            </div>
          </div>
        )
      })()}
    </div>
  )
}
