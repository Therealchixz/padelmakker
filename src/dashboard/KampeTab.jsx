import { formatMatchResultScore } from '../lib/matchResultScore';
import { useState, useEffect, useMemo, useCallback, useRef, lazy, Suspense } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../lib/AuthContext';
import { useConfirm } from '../lib/ConfirmDialogProvider';
import { fetchCourtsCached } from '../lib/courtsCache';
import { fetchProfilesByIdMap, MATCH_PLAYERS_SAFE_SELECT } from '../lib/profileQueries';
import { supabase } from '../lib/supabase';
import { readKampeSessionPrefs, mergeKampeSessionPrefs } from '../lib/kampeSessionPrefs';
import { calendarWindowForMatch, buildIcsEvent } from '../lib/matchIcsEvent';
import { matchPlayerTeam, splitPlayersByTeam, teamMoveErrorMessage } from '../lib/matchTeams';
import { nearestHalfHour, TIME_OPTIONS } from '../lib/timeSlotOptions';
import { openQuickMatch, QUICK_MATCH_CREATED_EVENT } from '../lib/quickMatchOpen.js';
import { PADEL_RULE_SUMMARY } from '../lib/padelRuleSummary';
const AmericanoTab = lazy(() =>
  import('../features/americano/AmericanoTab').then(m => ({ default: m.AmericanoTab }))
);
const LigaTabLazyEmbed = lazy(() =>
  import('./LigaTab').then((m) => ({ default: m.LigaTab }))
);
const KortNearbyMapLazy = preloadable(() => import('../components/HomeNearbyMap'), (m) => m.default);
const KortOverviewLazy = preloadable(() => import('../components/kampe/KortOverview'), (m) => m.default);
const MineKampeLazy = preloadable(() => import('../components/kampe/MineKampe'), (m) => m.default);
const MatchInviteNearbyLazy = preloadable(() => import('../components/kampe/MatchInviteNearby'), (m) => m.default);

/** Kortet og "Mine kampe" hentes stille på forhånd, så de ikke popper frem bagefter. */
export function preloadKampeParts() {
  return Promise.allSettled([
    KortOverviewLazy.preload(),
    KortNearbyMapLazy.preload(),
    MineKampeLazy.preload(),
    import('leaflet'),
    import('leaflet/dist/leaflet.css'),
  ]);
}
import { theme, btn } from '../lib/platformTheme';
import { preloadable } from '../lib/preloadable';
import { isScreenLoaded, markScreenLoaded, useScreenState } from '../lib/screenCache';
import { resolveDisplayName, sanitizeText } from '../lib/platformUtils';
import { statsFromEloHistoryRows, useProfileEloBundle, fetchEloByUserIdFromHistory } from '../lib/eloHistoryUtils';
import { eloOf, fmtClock, timeToMinutes, matchCompletedSortMs, formatMatchDateDa, copenhagenTodayYmd } from '../lib/matchDisplayUtils';
import { calculateAndApplyElo } from '../lib/applyEloMatch';
import {
  createNotification,
  createNotificationsForUsers,
  sendPushNotificationsForUsers,
} from '../lib/notifications';
import { activateSeekingPlayer, deactivateSeekingPlayer } from '../lib/seekingPlayerUtils';
import { notifyMatchWatchersForMatch } from '../lib/matchWatchUtils';
import { fetchMatchMessages, fetchMatchMessageCounts, sendMatchMessage, subscribeToMatchMessages } from '../lib/matchChatUtils';
import { openCalendarInvite } from '../lib/calendarExport';
import { MatchDetailActionCard } from '../components/kampe/MatchDetailActionCard';
import { PushNudge } from '../components/PushNudge';
import { CreateMatchForm } from '../components/kampe/CreateMatchForm';
import { CreatedMatchReceipt } from '../components/kampe/CreatedMatchReceipt';
import { EditMatchModal } from '../components/kampe/EditMatchModal';
import { AddGuestModal } from '../components/kampe/AddGuestModal';
import { canEditMatch, matchEditChatMessage, matchEditNotificationBody } from '../lib/matchEdit.js';
import { rpcJoinOpenMatch, rpcLeaveMatch, rpcKickPlayer, rpcStartMatch, rpcMarkMatchNotPlayed } from '../lib/matchJoinUtils';
import { openPlayerChat } from '../lib/playerChat';
import {
  courtSideErrorMessage,
  courtSideLabel,
} from '../lib/matchPlayerCourtSide';
import { submitPadelMatchResult } from '../lib/submitPadelMatchResult';
import { mapUserFacingError } from '../lib/userFacingErrors';
import { canConfirmPadelMatchResult, confirmPadelMatchResult, rejectPadelMatchResult } from '../lib/resolvePadelMatchResult';
import { KAMPE_NON_CHAT_NOTIFICATION_TYPES as KAMPE_NON_CHAT_NOTIF_TYPES } from '../lib/kampeNotificationTypes';
import { groupUnreadNotificationsByMatchId, groupRelevantUnreadNotificationsByMatchId, removeUnreadForMatch, shouldRefreshKampeUnreadForNotificationType } from '../lib/kampeNotificationBadges';
import { AdminPinGate } from '../components/AdminPinGate';
import { buildMatchCardState } from '../lib/matchCardState';
import { matchNextStepNote, matchPlayerActions } from '../lib/matchLifecycle';
import { addMatchGuest, canAddGuest, hasGuest, playersWithAccount, removeMatchGuest } from '../lib/matchGuests';
import { useAdminPinSession } from '../lib/useAdminPinSession';
import { buildKampeMatchLists } from '../lib/matchListFilters';
import {
  normalizeKampeListFilter,
  getKampeListRegionLabel,
  getKampeListLevelBandLabel,
} from '../lib/kampeListFilterCore';
import { facilityLabel } from '../lib/courtFacilities.jsx';
import { fetchRowsInChunks } from '../lib/supabaseChunkFetch';
import { buildMatchLevelRange, parseMatchLevelRange } from '../lib/matchLevelRange';
import { defaultMatchLevelEloRange, formatMatchLevelRangeLabel, profilePlaytomicLevel } from '../lib/padelLevelUtils';
import {
  KAMPE_FORMAT_PADEL,
  KAMPE_FORMAT_AMERICANO,
  KAMPE_FORMAT_LIGA,
  normalizeKampeFormat,
} from '../lib/kampeFocusNavigation';
import {
  parseKampeDetailRoute,
  buildKampe2v2DetailPath,
  buildKampeAmericanoDetailPath,
  buildKampeLigaDetailPath,
  buildKampeListPath,
  resolveLegacyKampeFocusRedirect,
} from '../lib/kampeDetailRoutes';
import { fetchMineOtherItems } from '../lib/mineKampeOtherFormats';
import { DateTime } from 'luxon';
import { UserMinus, Trash2, Zap, ChevronDown, ChevronUp, SendHorizontal, Users, BarChart3, RotateCcw, Pencil, Check, AlertTriangle, X, Wrench, Map as MapIcon } from 'lucide-react';
import '../styles/kampe-v4.css';
import { clockDa } from '../lib/clockDa';
import '../styles/kort-overview.css';
import { EmptyStateIcon } from '../components/EmptyStateIcon';

import { sharePadelMatch, shareResultToastMessage } from '../lib/shareUtils';
import { scrollFormFieldIntoView } from '../lib/formValidationScroll';
import { TeamSelectModal } from './TeamSelectModal';
import { ResultModal } from './ResultModal';
import { ConfirmResultModal } from './ConfirmResultModal';
import { PlayerProfileModal } from './PlayerProfileModal';
import { AvatarCircle } from '../components/AvatarCircle';
import { ReportResultErrorButton } from '../components/ReportResultErrorButton';
import { completedMatchActions } from '../lib/completedMatchActions';
import { completionMsFor2v2, isWithinResultErrorReportWindow } from '../lib/resultErrorReports';
import { calculate2v2MatchWinPrediction } from '../lib/matchWinPrediction';
import { PillTabs } from '../components/PillTabs';
import {
  KampeRedesignToolbar,
  KampeCreateHeader,
} from '../components/kampe/KampeRedesignToolbar';
import { KampeFilterSheet } from '../components/kampe/KampeFilterSheet';
import { KampeMatchListCard } from '../components/kampe/KampeMatchListCard';
import { KampeMatchDetailSheet } from '../components/kampe/KampeMatchDetailSheet';
import { PlayIntentPanel } from '../components/PlayIntentPanel';
import { matchJoinPushContent } from '../lib/matchJoinNotice';
import {
  getMatchVenueOptions,
  courtIdFromVenueSelection,
  courtNameFromVenueSelection,
  isMatchVenueTbd,
  isMatchVenueCustom,
  cleanCustomCourtName,
  CUSTOM_VENUE_OPTION,
  MATCH_VENUE_TBD,
} from '../lib/matchVenueOptions';
import { countLabel } from '../lib/danishCount';

const KAMPE_AUTO_READ_NOTIF_TYPES = KAMPE_NON_CHAT_NOTIF_TYPES.filter((type) => type !== 'match_invite');

export function KampeTab({ user, showToast, tabActive = true, onCreatePanelChange }) {
  const navigate = useNavigate();
  const location = useLocation();
  const kampeDetailRoute = parseKampeDetailRoute(location.pathname);
  const detailMatchId = kampeDetailRoute?.kind === '2v2' ? kampeDetailRoute.id : null;
  const detailMatchIdRef = useRef(detailMatchId);
  detailMatchIdRef.current = detailMatchId;
  const isOnKampeDetailPage = !!kampeDetailRoute;
  const detailBackTo = location.state?.backTo || null;
  /** 'idle' | 'loading' | 'ready' | 'missing' | 'error' — hurtig fetch så "Se kamp" ikke venter på hele listen. */
  const [detailFetchStatus, setDetailFetchStatus] = useState('idle');
  const [detailHydrateNonce, setDetailHydrateNonce] = useState(0);
  const close2v2Detail = useCallback(() => {
    navigate(buildKampeListPath(KAMPE_FORMAT_PADEL), { state: { keepScroll: true } });
  }, [navigate]);
  // Kun selve Tilbage/luk-knappen: kom man fra fx en chat-invitation, land dér igen.
  const close2v2DetailToOrigin = useCallback(() => {
    // keepScroll: listen står, hvor man slap den.
    if (detailBackTo) navigate(detailBackTo, { state: { keepScroll: true } });
    else navigate(buildKampeListPath(KAMPE_FORMAT_PADEL), { state: { keepScroll: true } });
  }, [navigate, detailBackTo]);
  const open2v2Detail = useCallback((matchId) => {
    navigate(buildKampe2v2DetailPath(matchId));
  }, [navigate]);
  const { user: authUser, refreshProfile } = useAuth();
  const ask = useConfirm();
  const isAdmin = user?.role === 'admin';
  const { adminPinVerified, refreshAdminPinSession } = useAdminPinSession(isAdmin && tabActive);
  const adminCanAct = isAdmin && adminPinVerified;
  const [adminPinGateOpen, setAdminPinGateOpen] = useState(false);
  const adminPinPendingChatMatchIdRef = useRef(null);
  const adminPinPendingExpandMatchIdRef = useRef(null);
  const myDisplayName                 = resolveDisplayName(user, authUser);
  // Profilens niveau (sættes af spilleren) — ikke ELO, som stiger med kampe.
  const myLevel = profilePlaytomicLevel(user);
  const eloSyncKeyKampe = `${user.elo_rating}|${user.games_played}|${user.games_won}`;
  const { profileFresh: kampeProfileFresh, ratedRows: kampeRatedRows, reloadProfileEloBundle: reloadKampeEloBundle } =
    useProfileEloBundle(user.id, eloSyncKeyKampe);
  const [showCreate, setShowCreate]   = useState(false);
  const [padelCreateStep, setPadelCreateStep] = useState(1);
  const [padelCreateFieldError, setPadelCreateFieldError] = useState(null);
  const [showAmericanoCreate, setShowAmericanoCreate] = useState(false);
  const [showLigaCreate, setShowLigaCreate] = useState(false);
  const [createdMatchReceipt, setCreatedMatchReceipt] = useState(null); // match row after creation
  const [editMatchTarget, setEditMatchTarget] = useState(null); // kamp der rettes (bane, dato, tid)
  const [savingMatchEdit, setSavingMatchEdit] = useState(false);
  const padelCreateFormRef = useRef(null);
  const padelCreateVenueFieldRef = useRef(null);
  const padelCreateDateFieldRef = useRef(null);
  const padelCreateTimeFieldRef = useRef(null);
  const padelCreateDurationFieldRef = useRef(null);
  // Kamplisten huskes (screenCache), så Kampe står der med det samme, når man kommer tilbage.
  const cacheKey = `kampe:${user.id}`;
  const [courts, setCourts]           = useScreenState(`${cacheKey}:courts`, []);
  const [matches, setMatches]         = useScreenState(`${cacheKey}:matches`, []);
  const [matchPlayers, setMatchPlayers] = useScreenState(`${cacheKey}:players`, {});
  const [matchResults, setMatchResults] = useScreenState(`${cacheKey}:results`, {});
  /** match_id → user_id → ELO-ændring (alle spillere, til afsluttede kampe) */
  const [eloChangesByMatchId, setEloChangesByMatchId] = useScreenState(`${cacheKey}:elo-changes`, {});
  const [loadingMatches, setLoadingMatches] = useState(() => !isScreenLoaded(cacheKey));
  const [loadError, setLoadError] = useState("");
  const [creating, setCreating]       = useState(false);
  const [busyId, setBusyId]           = useState(null);
  /** ELO fra elo_history pr. user_id — samme som profil; virker på tværs af profiler når RLS skjuler andres profiles.elo_rating */
  const [eloFromHistoryByUserId, setEloFromHistoryByUserId] = useState({});
  const [eloByUserId, setEloByUserId] = useScreenState(`${cacheKey}:elo`, {});
  const [teamSelectMatch, setTeamSelectMatch] = useState(null);
  const [guestMatchId, setGuestMatchId] = useState(null);
  const [resultMatch, setResultMatch] = useState(null);
  const [confirmModalMatchId, setConfirmModalMatchId] = useState(null);
  const [viewPlayer, setViewPlayer]   = useState(null);
  const [expandedAdminActions, setExpandedAdminActions] = useState({});
  const [profilesById, setProfilesById] = useScreenState(`${cacheKey}:profiles`, {});
  const [completedLimit, setCompletedLimit] = useState(5);
  const [viewTab, setViewTab]         = useState(() => {
    const s = readKampeSessionPrefs(user.id);
    if (s?.view === "open" || s?.view === "active" || s?.view === "completed") return s.view;
    return "open";
  }); // "open" | "active" | "completed"
  const [kampeFormat, setKampeFormat] = useState(() => {
    const s = readKampeSessionPrefs(user.id);
    if (s?.format === "padel" || s?.format === "americano" || s?.format === "liga") return s.format;
    return "padel";
  }); // "padel" | "americano" | "liga"
  const [kampeScope, setKampeScope]   = useState(() => {
    const s = readKampeSessionPrefs(user.id);
    if (s?.scope === "mine" || s?.scope === "alle") return s.scope;
    return "alle";
  }); // "mine" | "alle"
  const [kampeListFilter, setKampeListFilter] = useState(() =>
    normalizeKampeListFilter(readKampeSessionPrefs(user.id)?.listFilter),
  );
  // 2v2 "Alle kampe" viser enten kortet med de nærmeste kampe eller hele listen, aldrig begge,
  // så hver kamp kun står én gang (ejeren 16. dec. 2026). Valget huskes, mens appen er åben.
  const [padelListMode, setPadelListModeState] = useState(() => readKampeSessionPrefs(user.id)?.listMode === true);
  const setPadelListMode = useCallback((next) => {
    setPadelListModeState(next);
    mergeKampeSessionPrefs(user.id, { listMode: next });
  }, [user.id]);
  const [americanoFilteredCount, setAmericanoFilteredCount] = useState(null);
  const [ligaFilteredCount, setLigaFilteredCount] = useState(null);
  const [padelHelpOpen, setPadelHelpOpen] = useState(false);
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);

  useEffect(() => {
    if (showCreate) setPadelHelpOpen(false);
  }, [showCreate]);

  useEffect(() => {
    if (showCreate && typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }, [padelCreateStep, showCreate]);

  useEffect(() => {
    if (!showCreate) {
      setPadelCreateStep(1);
      setPadelCreateFieldError(null);
    }
  }, [showCreate]);

  const [searchQuery, setSearchQuery] = useState("");
  const [joinRequests, setJoinRequests] = useScreenState(`${cacheKey}:join-requests`, {}); // { [matchId]: [{ id, user_id, user_name, user_emoji, status }] }
  const [joinRequestsLoadingMatchId, setJoinRequestsLoadingMatchId] = useState(null);
  const refreshJoinRequestsForMatchRef = useRef(null);
  const [matchChatOpenById, setMatchChatOpenById] = useState({});
  const [matchChatById, setMatchChatById] = useState({});
  const [matchChatDraftById, setMatchChatDraftById] = useState({});
  const [matchChatLoadingById, setMatchChatLoadingById] = useState({});
  const [matchChatSendingById, setMatchChatSendingById] = useState({});
  const [matchChatErrorById, setMatchChatErrorById] = useState({});
  const [matchChatUnreadById, setMatchChatUnreadById] = useState({});
  /** Totalt antal beskeder per kamp — vises i "Kamp-chat (N)"
      uden at brugeren først skal åbne chatten. */
  const [matchChatTotalById, setMatchChatTotalById] = useState({});
  const [matchUnreadById, setMatchUnreadById] = useScreenState(`${cacheKey}:unread`, {});
  const matchUnreadByIdRef = useRef({});
  const hasMatchListRef = useRef(isScreenLoaded(cacheKey));
  useEffect(() => {
    matchUnreadByIdRef.current = matchUnreadById;
  }, [matchUnreadById]);
  const matchCardObserverRef = useRef(null);
  const matchCardDwellTimersRef = useRef(new Map());
  const matchChatListRefs = useRef({});
  const [newMatch, setNewMatch]       = useState({
    court_id: MATCH_VENUE_TBD,
    custom_court: "", // navn, når banen ikke er på listen ("Anden bane – skriv selv")
    date: copenhagenTodayYmd(),
    time: nearestHalfHour(),
    duration: "120",
    court_booked: false,
    level_min: "",
    level_max: "",
    description: "",
    match_type: "open",
    price_per_person: "",
    // Gratis indtil der skrives en pris; så skiftes der til MobilePay.
    payment_method: "free",
  });

  /**
   * Samme rækkefølge som ProfilTab: elo_history først (sand nuværende rating), derefter frisk
   * profiles-række, derefter bulk-liste (kan være bagud ift. DB), til sidst context.
   * Ellers vises forældet elo fra profiles-listen selvom historik viser nyere tal.
   */
  const myUidStr = String(user.id);
  const venueOptions = useMemo(() => getMatchVenueOptions(courts), [courts]);
  const createVenueOptions = useMemo(() => {
    if (newMatch.court_booked) return [CUSTOM_VENUE_OPTION, ...venueOptions];
    return [
      { id: MATCH_VENUE_TBD, label: 'Ikke valgt endnu', courtId: null },
      CUSTOM_VENUE_OPTION,
      ...venueOptions,
    ];
  }, [venueOptions, newMatch.court_booked]);

  const myElo = useMemo(() => {
    const fromHist = statsFromEloHistoryRows(kampeRatedRows, kampeProfileFresh)?.elo;
    if (fromHist != null) return fromHist;
    if (kampeProfileFresh != null) {
      const raw = kampeProfileFresh.elo_rating;
      if (raw != null && raw !== "" && Number.isFinite(Number(raw))) {
        return Math.round(Number(raw));
      }
    }
    const fromList = eloByUserId[myUidStr];
    if (fromList != null && Number.isFinite(Number(fromList))) return Math.round(Number(fromList));
    return Math.round(Number(user.elo_rating) || 1000);
  }, [kampeRatedRows, kampeProfileFresh, myUidStr, eloByUserId, user.elo_rating]);

  const loadData = useCallback(async () => {
    const reqId = ++loadDataReqIdRef.current;
    const isStale = () => reqId !== loadDataReqIdRef.current;
    if (!hasMatchListRef.current) setLoadingMatches(true);
    setLoadError("");
    try {
      const uid = user.id;
      const openPoolCutoff = DateTime.now().minus({ days: 30 }).toISODate();
      // 1. runde: listen over kampe. Banerne har deres egen hukommelse.
      const [cd, openPoolRes, createdRes, myMpRes, myJoinRes] = await Promise.all([
        fetchCourtsCached(),
        supabase
          .from("matches")
          .select("*")
          .in("status", ["open", "full", "in_progress"])
          .gte("date", openPoolCutoff)
          .order("date", { ascending: true })
          .limit(400),
        supabase.from("matches").select("*").eq("creator_id", uid),
        supabase.from("match_players").select("match_id").eq("user_id", uid).limit(2000),
        supabase.from("match_join_requests").select("*").eq("user_id", uid),
      ]);
      if (openPoolRes.error) throw openPoolRes.error;
      if (createdRes.error) throw createdRes.error;
      if (myMpRes.error) throw myMpRes.error;
      if (myJoinRes.error) throw myJoinRes.error;
      if (isStale()) return;

      const byId = new Map();
      for (const m of [...(openPoolRes.data || []), ...(createdRes.data || [])]) {
        if (m?.id) byId.set(String(m.id), m);
      }
      const extraIds = [];
      for (const r of myMpRes.data || []) {
        if (r?.match_id && !byId.has(String(r.match_id))) extraIds.push(r.match_id);
      }
      // Deep-link / chat "Se kamp": åben-pool har limit + 30-dages cutoff.
      const focusMatchId = detailMatchIdRef.current;
      if (focusMatchId && !byId.has(String(focusMatchId))) extraIds.push(focusMatchId);

      const uniqueExtraIds = [...new Set(extraIds)];
      if (uniqueExtraIds.length > 0) {
        const extraMatches = await fetchRowsInChunks(supabase, "matches", "id", uniqueExtraIds);
        for (const m of extraMatches) {
          if (m?.id) byId.set(String(m.id), m);
        }
      }
      if (isStale()) return;

      const allMatches = [...byId.values()];
      const allMatchIds = allMatches.map((m) => m.id);
      const statusOf = (m) => String(m?.status || "").toLowerCase();
      const resultMatchIds = allMatches
        .filter((m) => statusOf(m) === "completed" || statusOf(m) === "in_progress")
        .map((m) => m.id);
      const completedMatchIds = allMatches.filter((m) => statusOf(m) === "completed").map((m) => m.id);
      const createdMatchIds = (createdRes.data || []).map((m) => m.id);

      // 2. runde: alt om kampene på én gang. Før blev det hentet efter hinanden, så man
      // ventede på seks svar i træk (ejeren 22. dec. 2026: "står og venter").
      const [mpd, mrd, eloHistRows, creatorJoinRows] = await Promise.all([
        fetchRowsInChunks(supabase, "match_players", "match_id", allMatchIds, MATCH_PLAYERS_SAFE_SELECT),
        fetchRowsInChunks(supabase, "match_results", "match_id", resultMatchIds),
        fetchRowsInChunks(supabase, "elo_history", "match_id", completedMatchIds, "match_id, user_id, change"),
        fetchRowsInChunks(supabase, "match_join_requests", "match_id", createdMatchIds),
      ]);

      const mm = {};
      (mpd || []).forEach((mp) => {
        if (!mm[mp.match_id]) mm[mp.match_id] = [];
        mm[mp.match_id].push(mp);
      });

      /** Liste-kort: navn/emoji fra match_players + profil-avatar/region. ELO-historik hentes på detail. */
      const idsForProfiles = new Set();
      for (const arr of Object.values(mm)) {
        for (const row of arr || []) {
          if (row?.user_id) idsForProfiles.add(String(row.user_id));
        }
      }
      for (const m of allMatches) {
        if (m?.creator_id) idsForProfiles.add(String(m.creator_id));
      }
      idsForProfiles.add(String(user.id));
      const pById = await fetchProfilesByIdMap([...idsForProfiles]);
      const eloMap = {};
      for (const [id, pr] of Object.entries(pById)) {
        eloMap[id] = eloOf(pr);
      }

      const mrMap = {};
      (mrd || []).forEach((mr) => {
        const mid = mr.match_id;
        const prev = mrMap[mid];
        if (!prev) {
          mrMap[mid] = mr;
          return;
        }
        const ta = prev.created_at != null ? new Date(prev.created_at).getTime() : 0;
        const tb = mr.created_at != null ? new Date(mr.created_at).getTime() : 0;
        if (tb >= ta) mrMap[mid] = mr;
      });

      const eloChangesMap = {};
      for (const row of eloHistRows) {
        if (!row?.match_id || !row?.user_id) continue;
        const change = Number(row.change);
        if (!Number.isFinite(change) || change === 0) continue;
        const mid = String(row.match_id);
        if (!eloChangesMap[mid]) eloChangesMap[mid] = {};
        eloChangesMap[mid][String(row.user_id)] = change;
      }

      // Join requests: creator pending + egne anmodninger (ikke slice af pool-ids)
      const jrMap = {};
      for (const jr of [...creatorJoinRows, ...(myJoinRes.data || [])]) {
        const mid = String(jr.match_id);
        if (!jrMap[mid]) jrMap[mid] = [];
        if (!jrMap[mid].some((row) => row.id === jr.id)) {
          jrMap[mid].push(jr);
        }
      }
      if (isStale()) return;

      // Alt sættes samlet, så listen tegnes én gang og ikke hopper, mens tallene kommer ind.
      setCourts(cd || []);
      setMatches(allMatches);
      setMatchPlayers(mm);
      setMatchResults(mrMap);
      setEloChangesByMatchId(eloChangesMap);
      setJoinRequests(jrMap);
      setEloByUserId((prev) => ({ ...prev, ...eloMap }));
      setProfilesById((prev) => ({ ...prev, ...pById }));
      const vOpts = getMatchVenueOptions(cd || []);
      if (vOpts.length > 0) {
        setNewMatch((m) => {
          if (m.court_id === MATCH_VENUE_TBD && !m.court_booked) return m;
          if (isMatchVenueCustom(m.court_id)) return m;
          if (m.court_id && vOpts.some((o) => o.id === m.court_id)) return m;
          const defaultId = m.court_booked ? vOpts[0].id : MATCH_VENUE_TBD;
          return { ...m, court_id: defaultId };
        });
      }
      hasMatchListRef.current = true;
      markScreenLoaded(cacheKey);
    } catch (e) {
      if (isStale()) return;
      console.error(e);
      // Står listen der allerede, bliver den stående, og en kort besked siger, at der ikke kunne hentes nyt.
      if (!hasMatchListRef.current) setLoadError("Kunne ikke hente kampe lige nu.");
      showToast('Kunne ikke hente data. Tjek din forbindelse og prøv igen.');
    } finally {
      if (reqId === loadDataReqIdRef.current) {
        setLoadingMatches(false);
      }
    }
  }, [
    user.id, showToast, cacheKey, setCourts, setMatches, setMatchPlayers, setMatchResults,
    setEloChangesByMatchId, setJoinRequests, setEloByUserId, setProfilesById,
  ]);

  useEffect(() => { void loadData(); }, [loadData]);
  // En kamp fra "Hvornår vil du spille?" oprettes uden for denne side; hent listen igen.
  useEffect(() => {
    const onCreated = () => { void loadData(); };
    window.addEventListener(QUICK_MATCH_CREATED_EVENT, onCreated);
    return () => window.removeEventListener(QUICK_MATCH_CREATED_EVENT, onCreated);
  }, [loadData]);

  /* Hurtig fetch af én kamp til detail-rute (chat "Se kamp", share-link). */
  useEffect(() => {
    if (!tabActive || !detailMatchId) {
      setDetailFetchStatus('idle');
      return undefined;
    }

    let cancelled = false;
    setDetailFetchStatus('loading');

    const hydrateDetailMatch = async () => {
      try {
        const { data: match, error: matchErr } = await supabase
          .from('matches')
          .select('*')
          .eq('id', detailMatchId)
          .maybeSingle();
        if (cancelled) return;
        if (matchErr) throw matchErr;
        if (!match || String(match.status || '').toLowerCase() === 'cancelled') {
          setDetailFetchStatus('missing');
          return;
        }

        setMatches((prev) => {
          // Den huskede liste kan være lidt gammel; den, vi lige har hentet, er den rigtige.
          if (prev.some((m) => String(m.id) === String(match.id))) {
            return prev.map((m) => (String(m.id) === String(match.id) ? match : m));
          }
          return [...prev, match];
        });

        const [{ data: players, error: playersErr }, joinRes] = await Promise.all([
          supabase
            .from('match_players')
            .select(MATCH_PLAYERS_SAFE_SELECT)
            .eq('match_id', match.id),
          supabase
            .from('match_join_requests')
            .select('*')
            .eq('match_id', match.id),
        ]);
        if (cancelled) return;
        if (playersErr) throw playersErr;

        const playerRows = players || [];
        setMatchPlayers((prev) => ({ ...prev, [match.id]: playerRows }));
        if (!joinRes.error) {
          setJoinRequests((prev) => ({ ...prev, [String(match.id)]: joinRes.data || [] }));
        }

        const profileIds = new Set();
        if (match.creator_id) profileIds.add(String(match.creator_id));
        for (const p of playerRows) {
          if (p?.user_id) profileIds.add(String(p.user_id));
        }
        if (profileIds.size > 0) {
          const [histEloMap, pById] = await Promise.all([
            fetchEloByUserIdFromHistory([...profileIds]),
            fetchProfilesByIdMap([...profileIds]),
          ]);
          if (cancelled) return;
          setEloFromHistoryByUserId((prev) => ({ ...prev, ...histEloMap }));
          setEloByUserId((prev) => {
            const next = { ...prev };
            for (const [id, pr] of Object.entries(pById)) next[id] = eloOf(pr);
            return next;
          });
          setProfilesById((prev) => ({ ...prev, ...pById }));
        }

        if (!cancelled) setDetailFetchStatus('ready');
      } catch (e) {
        console.warn('detail match hydrate:', e?.message || e);
        if (!cancelled) setDetailFetchStatus('error');
      }
    };

    void hydrateDetailMatch();
    return () => { cancelled = true; };
  }, [tabActive, detailMatchId, detailHydrateNonce, setEloByUserId, setJoinRequests, setMatchPlayers, setMatches, setProfilesById]);

  const refreshJoinRequestsForMatch = useCallback(async (matchId) => {
    const key = String(matchId || "");
    if (!key || !user?.id) return;
    setJoinRequestsLoadingMatchId(key);
    try {
      const { data, error } = await supabase
        .from("match_join_requests")
        .select("*")
        .eq("match_id", key);
      if (error) throw error;
      setJoinRequests((prev) => ({ ...prev, [key]: data || [] }));
    } catch (e) {
      console.warn("refresh join requests:", e?.message || e);
    } finally {
      setJoinRequestsLoadingMatchId((prev) => (prev === key ? null : prev));
    }
  }, [user?.id, setJoinRequests]);

  refreshJoinRequestsForMatchRef.current = refreshJoinRequestsForMatch;

  /* Hent totalt antal chat-beskeder per kamp brugeren er tilmeldt — kun deltagere
     må se match chat. */
  useEffect(() => {
    const joinedIds = new Set();
    for (const [matchId, players] of Object.entries(matchPlayers || {})) {
      if ((players || []).some((p) => String(p.user_id) === myUidStr)) {
        joinedIds.add(String(matchId));
      }
    }
    const ids = matches
      .map((m) => String(m.id))
      .filter((id) => id && joinedIds.has(id));
    if (ids.length === 0) {
      setMatchChatTotalById({});
      return undefined;
    }
    let cancelled = false;
    void fetchMatchMessageCounts(ids)
      .then((counts) => {
        if (!cancelled) setMatchChatTotalById(counts);
      })
      .catch((err) => {
        console.warn("Kunne ikke hente match-chat counts:", err?.message || err);
      });
    return () => {
      cancelled = true;
    };
  }, [matches, matchPlayers, myUidStr]);

  useEffect(() => {
    if (!showCreate) return;
    setNewMatch((m) => {
      if (m.level_min !== "" || m.level_max !== "") return m;
      const range = defaultMatchLevelEloRange(user);
      return {
        ...m,
        level_min: String(range.min),
        level_max: String(range.max),
      };
    });
  }, [showCreate, user]);

  useEffect(() => {
    mergeKampeSessionPrefs(user.id, { format: kampeFormat, view: viewTab });
  }, [user.id, kampeFormat, viewTab]);

  useEffect(() => {
    if (kampeFormat !== "padel") {
      setMatchChatOpenById({});
    }
  }, [kampeFormat]);

  useEffect(() => {
    setMatchChatOpenById((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const matchId of Object.keys(prev)) {
        if (!prev[matchId]) continue;
        const isParticipant = (matchPlayers[matchId] || []).some((p) => String(p.user_id) === myUidStr);
        if (!isParticipant && !(isAdmin && adminCanAct)) {
          delete next[matchId];
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [matchPlayers, myUidStr, isAdmin, adminCanAct]);

  useEffect(() => {
    setMatchChatOpenById({});
  }, [viewTab, kampeScope]);

  const loadDataReqIdRef = useRef(0);
  const kampeMountedRef = useRef(true);
  useEffect(() => () => { kampeMountedRef.current = false; }, []);

  useEffect(() => {
    const closeChatPanels = () => setMatchChatOpenById({});
    const onVisibilityChange = () => {
      if (typeof document !== "undefined" && document.visibilityState !== "visible") {
        closeChatPanels();
      }
    };
    const onBlur = () => closeChatPanels();

    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", onVisibilityChange);
    }
    if (typeof window !== "undefined") {
      window.addEventListener("blur", onBlur);
    }

    return () => {
      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", onVisibilityChange);
      }
      if (typeof window !== "undefined") {
        window.removeEventListener("blur", onBlur);
      }
    };
  }, []);

  const loadUnreadMatchChatNotifs = useCallback(async () => {
    if (!user?.id) {
      setMatchChatUnreadById({});
      return;
    }
    try {
      const { data, error } = await supabase
        .from("notifications")
        .select("id, match_id")
        .eq("user_id", user.id)
        .eq("type", "match_chat")
        .eq("read", false)
        .not("match_id", "is", null)
        .limit(500);
      if (error) throw error;
      setMatchChatUnreadById(groupUnreadNotificationsByMatchId(data));
    } catch (e) {
      console.warn("match chat unread notifications:", e?.message || e);
    }
  }, [user?.id]);

  const loadMatchUnreadCounts = useCallback(async () => {
    if (!user?.id) {
      setMatchUnreadById({});
      return;
    }
    try {
      const { data, error } = await supabase
        .from("notifications")
        .select("id, match_id, type")
        .eq("user_id", user.id)
        .eq("read", false)
        .in("type", KAMPE_NON_CHAT_NOTIF_TYPES)
        .not("match_id", "is", null)
        .limit(500);
      if (error) throw error;
      const statusByMatchId = Object.fromEntries(
        matches.map((match) => [String(match.id), (match.status ?? "open").toString().toLowerCase()])
      );
      setMatchUnreadById(groupRelevantUnreadNotificationsByMatchId(data, statusByMatchId));
    } catch (e) {
      console.warn("match unread notifications:", e?.message || e);
    }
  }, [matches, user?.id, setMatchUnreadById]);

  useEffect(() => {
    void loadUnreadMatchChatNotifs();
    void loadMatchUnreadCounts();
  }, [loadUnreadMatchChatNotifs, loadMatchUnreadCounts]);

  useEffect(() => {
    if (!user?.id) return undefined;
    const channel = supabase
      .channel("match-notif-badges-" + user.id)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "notifications", filter: "user_id=eq." + user.id },
        (payload) => {
          const next = payload?.new || {};
          const prev = payload?.old || {};
          const type = next?.type || prev?.type;
          const refreshTarget = shouldRefreshKampeUnreadForNotificationType(type);
          if (refreshTarget === "chat") {
            void loadUnreadMatchChatNotifs();
          } else if (refreshTarget === "match" || refreshTarget === "entity") {
            void loadMatchUnreadCounts();
          }
          if (type === "match_invite") {
            const matchId = next?.match_id || prev?.match_id;
            if (matchId && refreshJoinRequestsForMatchRef.current) {
              void refreshJoinRequestsForMatchRef.current(matchId);
            }
          }
          if (
            type === "match_join" ||
            type === "match_full" ||
            type === "match_cancelled" ||
            type === "match_invite"
          ) {
            void loadData();
          }
        }
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [loadData, loadUnreadMatchChatNotifs, loadMatchUnreadCounts, user?.id]);

  /* Live liste: join, godkendelse og status skal ramme Kampe uden manuel genindlæs. */
  const [kampeRealtimeVersion, setKampeRealtimeVersion] = useState(0);
  useEffect(() => {
    if (!user?.id) return undefined;
    let cancelled = false;
    let debounceTimer = null;
    let retryTimer = null;
    const scheduleRefetch = () => {
      if (cancelled) return;
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        if (!cancelled && document.visibilityState !== "hidden") void loadData();
      }, 1500);
    };
    const channel = supabase
      .channel(`kampe-list-${user.id}-${kampeRealtimeVersion}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "matches" }, scheduleRefetch)
      .on("postgres_changes", { event: "*", schema: "public", table: "match_players" }, scheduleRefetch)
      .on("postgres_changes", { event: "*", schema: "public", table: "match_join_requests" }, scheduleRefetch)
      .subscribe((status) => {
        if (cancelled) return;
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          if (retryTimer) clearTimeout(retryTimer);
          retryTimer = setTimeout(() => {
            if (!cancelled) setKampeRealtimeVersion((v) => v + 1);
          }, 1500);
        }
      });
    return () => {
      cancelled = true;
      if (debounceTimer) clearTimeout(debounceTimer);
      if (retryTimer) clearTimeout(retryTimer);
      try { supabase.removeChannel(channel); } catch { /* ignore */ }
    };
  }, [user?.id, loadData, kampeRealtimeVersion]);

  useEffect(() => {
    let lastFetch = 0;
    const onVis = () => {
      if (document.visibilityState !== "visible") return;
      const now = Date.now();
      if (now - lastFetch < 30000) return;
      lastFetch = now;
      void loadData();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [loadData]);

  const markMatchChatNotifsRead = useCallback(async (matchId) => {
    const key = String(matchId || "");
    if (!key || !user?.id) return;
    setMatchChatUnreadById((prev) => removeUnreadForMatch(prev, key));
    const { error } = await supabase
      .from("notifications")
      .update({ read: true })
      .eq("user_id", user.id)
      .eq("type", "match_chat")
      .eq("match_id", key)
      .eq("read", false);
    if (error) {
      console.warn("mark match chat notifications read:", error.message || error);
      void loadUnreadMatchChatNotifs();
    }
  }, [loadUnreadMatchChatNotifs, user?.id]);

  const markMatchNotifsRead = useCallback(async (matchId) => {
    const key = String(matchId || "");
    if (!key || !user?.id) return;
    if (!matchUnreadByIdRef.current[key]) return;
    setMatchUnreadById((prev) => removeUnreadForMatch(prev, key));
    const { error } = await supabase
      .from("notifications")
      .update({ read: true })
      .eq("user_id", user.id)
      .in("type", KAMPE_AUTO_READ_NOTIF_TYPES)
      .eq("match_id", key)
      .eq("read", false);
    if (error) {
      console.warn("mark match notifications read:", error.message || error);
      void loadMatchUnreadCounts();
    } else if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("pm-notifications-sync"));
    }
  }, [loadMatchUnreadCounts, user?.id, setMatchUnreadById]);

  const markJoinRequestNotifsRead = useCallback(async (matchId) => {
    const key = String(matchId || "");
    if (!key || !user?.id) return;
    const { error } = await supabase
      .from("notifications")
      .update({ read: true })
      .eq("user_id", user.id)
      .eq("type", "match_invite")
      .eq("match_id", key)
      .eq("read", false);
    if (error) {
      console.warn("mark join request notifications read:", error.message || error);
    } else if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("pm-notifications-sync"));
    }
  }, [user?.id]);

  useEffect(() => {
    if (!detailMatchId || !user?.id) return;
    void refreshJoinRequestsForMatch(detailMatchId);
  }, [detailMatchId, refreshJoinRequestsForMatch, user?.id]);

  useEffect(() => {
    if (!detailMatchId) return;
    if (matchUnreadByIdRef.current[String(detailMatchId)]) {
      void markMatchNotifsRead(detailMatchId);
    }
  }, [detailMatchId, markMatchNotifsRead]);

  // Auto-mark match notifs as read when the card has been visible for ~1.2s.
  // Cards below the fold stay unread until the user scrolls them into view,
  // so it doesn't regress to the old "everything cleared on tab visit"
  // behaviour. Tap on the card still works as a manual override.
  useEffect(() => {
    if (typeof window === "undefined" || !("IntersectionObserver" in window)) {
      return undefined;
    }
    const dwellTimers = matchCardDwellTimersRef.current;
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          const matchId = entry.target?.dataset?.matchId;
          if (!matchId) return;
          const visible = entry.isIntersecting && entry.intersectionRatio > 0.4;
          if (visible) {
            if (dwellTimers.has(matchId)) return;
            const timer = window.setTimeout(() => {
              dwellTimers.delete(matchId);
              if (matchUnreadByIdRef.current[matchId]) {
                void markMatchNotifsRead(matchId);
              }
            }, 1200);
            dwellTimers.set(matchId, timer);
          } else {
            const existing = dwellTimers.get(matchId);
            if (existing) {
              clearTimeout(existing);
              dwellTimers.delete(matchId);
            }
          }
        });
      },
      { threshold: [0.4] },
    );
    matchCardObserverRef.current = observer;
    return () => {
      observer.disconnect();
      matchCardObserverRef.current = null;
      dwellTimers.forEach((t) => clearTimeout(t));
      dwellTimers.clear();
    };
  }, [markMatchNotifsRead]);

  const observeMatchCard = useCallback((node) => {
    if (node && matchCardObserverRef.current) {
      matchCardObserverRef.current.observe(node);
    }
  }, []);

  const scrollMatchChatToBottom = useCallback((matchId, behavior = "auto") => {
    const key = String(matchId || "");
    const listEl = matchChatListRefs.current[key];
    if (!listEl) return;
    try {
      listEl.scrollTo({ top: listEl.scrollHeight, behavior });
    } catch {
      listEl.scrollTop = listEl.scrollHeight;
    }
  }, []);

  useEffect(() => {
    const openMatchIds = Object.keys(matchChatOpenById).filter((matchId) => matchChatOpenById[matchId]);
    if (openMatchIds.length === 0) return undefined;

    const unsubscribers = openMatchIds.map((matchId) =>
      subscribeToMatchMessages(matchId, (incoming) => {
        if (!incoming?.id) return;
        let added = false;
        setMatchChatById((prev) => {
          const current = prev[matchId] || [];
          if (current.some((m) => String(m.id) === String(incoming.id))) return prev;
          added = true;
          const next = [...current, incoming];
          return { ...prev, [matchId]: next.slice(-120) };
        });
        if (added) {
          setMatchChatTotalById((prev) => ({
            ...prev,
            [String(matchId)]: (prev[String(matchId)] || 0) + 1,
          }));
        }
        if (matchChatOpenById[matchId]) {
          if (typeof window !== "undefined") {
            window.requestAnimationFrame(() => scrollMatchChatToBottom(matchId, "smooth"));
          } else {
            scrollMatchChatToBottom(matchId);
          }
        }
      })
    );

    return () => {
      unsubscribers.forEach((stop) => {
        try { stop(); } catch { /* ignore */ }
      });
    };
  }, [matchChatOpenById, scrollMatchChatToBottom]);

  useEffect(() => {
    const openMatchIds = Object.keys(matchChatOpenById).filter((matchId) => matchChatOpenById[matchId]);
    if (!openMatchIds.length) return undefined;

    let rafIds = [];
    if (typeof window !== "undefined") {
      rafIds = openMatchIds.map((matchId) => window.requestAnimationFrame(() => scrollMatchChatToBottom(matchId)));
    } else {
      openMatchIds.forEach((matchId) => scrollMatchChatToBottom(matchId));
    }

    return () => {
      if (typeof window !== "undefined") {
        rafIds.forEach((id) => window.cancelAnimationFrame(id));
      }
    };
  }, [matchChatOpenById, matchChatById, matchChatLoadingById, scrollMatchChatToBottom]);

  const persistAmericanoSubTab = useCallback(
    (v) => mergeKampeSessionPrefs(user.id, { americanoView: v }),
    [user.id]
  );

  const createMatch = async () => {
    if (newMatch.court_booked && (!newMatch.court_id || isMatchVenueTbd(newMatch.court_id))) {
      setPadelCreateStep(1);
      setPadelCreateFieldError({ field: 'venue', message: 'Vælg hvilken bane der er booket.' });
      scrollPadelCreateField("venue");
      return;
    }
    if (isMatchVenueCustom(newMatch.court_id) && !cleanCustomCourtName(newMatch.custom_court)) {
      setPadelCreateStep(1);
      setPadelCreateFieldError({ field: 'venue', message: 'Skriv navnet på banen.' });
      scrollPadelCreateField("venue");
      return;
    }
    if (!newMatch.date) {
      setPadelCreateStep(1);
      setPadelCreateFieldError({ field: 'date', message: 'Angiv en dato.' });
      scrollPadelCreateField("date");
      return;
    }
    const startM = timeToMinutes(newMatch.time);
    if (!Number.isFinite(startM)) {
      setPadelCreateStep(1);
      setPadelCreateFieldError({ field: 'time', message: 'Vælg en gyldig starttid.' });
      scrollPadelCreateField("time");
      return;
    }
    const dur = parseInt(newMatch.duration, 10);
    if (!dur || dur < 60) {
      setPadelCreateStep(1);
      setPadelCreateFieldError({ field: 'duration', message: 'Varighed skal være mindst 1 time.' });
      scrollPadelCreateField("duration");
      return;
    }
    const endM = startM + dur;
    const endH = String(Math.floor(endM / 60) % 24).padStart(2, "0");
    const endMin = String(endM % 60).padStart(2, "0");
    const timeEnd = endH + ":" + endMin;
    setCreating(true);
    try {
      const cid = courtIdFromVenueSelection(newMatch.court_id, createVenueOptions);
      const cname = isMatchVenueCustom(newMatch.court_id)
        ? cleanCustomCourtName(newMatch.custom_court)
        : courtNameFromVenueSelection(newMatch.court_id, createVenueOptions);
      const row = {
        creator_id: user.id, court_id: cid, court_name: cname || '',
        date: newMatch.date, time: fmtClock(newMatch.time), time_end: timeEnd,
        level_range: buildMatchLevelRange(newMatch.level_min, newMatch.level_max, newMatch.court_booked, myElo),
        status: "open", max_players: 4, current_players: 0,
        description: sanitizeText(newMatch.description.trim()) || null,
        match_type: newMatch.match_type || "open",
        price_per_person: (() => {
          if (newMatch.payment_method === "free") return 0;
          const n = parseFloat(String(newMatch.price_per_person).replace(",", "."));
          return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0;
        })(),
        payment_method: newMatch.payment_method || "mobilepay",
      };
      const { data: created, error } = await supabase.from("matches").insert(row).select().single();
      if (error) throw error;
      try {
        await rpcJoinOpenMatch({
          matchId: created.id,
          team: 1,
          userName: myDisplayName,
          userEmail: authUser?.email || user.email,
          userEmoji: user.avatar || "🎾",
        });
      } catch (joinErr) {
        // Undgå orphan-kamp uden spillere hvis man ikke kan joine som opretter.
        await supabase.from("matches").delete().eq("id", created.id);
        throw joinErr;
      }
      if (row.match_type !== "closed" && row.status === "open") {
        void notifyMatchWatchersForMatch(created.id);
      }
      setShowCreate(false);
      setPadelCreateStep(1);
      setPadelCreateFieldError(null);
      // Opretteren er lige meldt til (join_open_match), men `created` er fra før.
      // Uden dette stod der "Vi mangler 4 spillere" i delingsteksten.
      setCreatedMatchReceipt({ ...created, current_players: Math.max(1, Number(created.current_players) || 0) });
      await loadData();
    } catch (e) { showToast(mapUserFacingError(e), 'error'); }
    finally { setCreating(false); }
  };

  const scrollPadelCreateField = (field) => {
    if (field === 'general') {
      scrollFormFieldIntoView(padelCreateFormRef.current, { block: 'start' });
      return;
    }
    const refMap = {
      venue: padelCreateVenueFieldRef,
      date: padelCreateDateFieldRef,
      time: padelCreateTimeFieldRef,
      duration: padelCreateDurationFieldRef,
    };
    scrollFormFieldIntoView(refMap[field]?.current);
  };

  const joinMatchWithTeam = async (matchId, teamNum, courtSide = null) => {
    setTeamSelectMatch(null);
    setBusyId(matchId);
    const match = matches.find((m) => String(m.id) === String(matchId));
    if ((match?.match_type || 'open') === 'closed') {
      showToast('Denne kamp kræver godkendelse fra opretteren.');
      setBusyId(null);
      return;
    }
    try {
      const result = await rpcJoinOpenMatch({
        matchId,
        team: teamNum,
        courtSide,
        userName: myDisplayName,
        userEmail: authUser?.email || user.email,
        userEmoji: user.avatar || "🎾",
      });
      if (courtSide && !result?.already_joined && result?.court_side !== courtSide) {
        const { data: sideData, error: sideErr } = await supabase.rpc('set_match_player_court_side', {
          p_match_id: matchId,
          p_user_id: user.id,
          p_side: courtSide,
        });
        if (sideErr) throw sideErr;
        if (!sideData?.success) throw new Error(courtSideErrorMessage(sideData));
      }
      const joinedTeam = result?.team ?? teamNum;
      const isFull = result?.is_full === true;

      /* Underret opretter via RPC (læser creator_id server-side — RLS kan skjule creator for B) */
      if (!result?.already_joined) {
        const fallbackBody = `${myDisplayName} har tilmeldt sig Hold ${joinedTeam} i din kamp.`;
        const { data: joinNotice, error: nErr } = await supabase.rpc("notify_match_creator_on_join", {
          p_match_id: matchId,
          p_title: "Ny spiller tilmeldt!",
          p_body: fallbackBody,
        });
        if (nErr) {
          console.warn("notify_match_creator_on_join:", nErr.message || nErr);
        } else if (match?.creator_id && String(match.creator_id) !== String(user.id)) {
          const push = matchJoinPushContent(joinNotice, fallbackBody);
          if (push) {
            void sendPushNotificationsForUsers([match.creator_id], 'match_join', push.title, push.body, matchId);
          }
        }
      }

      if (isFull) {
        const { data: playerRows } = await supabase
          .from("match_players")
          .select("user_id")
          .eq("match_id", matchId);
        const fullNotifyIds = (playerRows || [])
          .filter((p) => p.user_id && p.user_id !== user.id)
          .map((p) => p.user_id);
        void createNotificationsForUsers(
          fullNotifyIds,
          "match_full",
          "Kampen er fuld! 🎾",
          "Alle 4 pladser er fyldt — kampen er klar til at starte.",
          matchId,
        );
      }

      showToast(
        result?.already_joined
          ? "Du er allerede tilmeldt kampen."
          : `Du er tilmeldt Hold ${joinedTeam}${courtSide ? ` · ${courtSideLabel(courtSide)}` : ''}! ⚔️`
      );
      await loadData();
    } catch (e) { showToast(mapUserFacingError(e), 'error'); }
    finally { setBusyId(null); }
  };

  const patchMatchPlayerTeamLocally = useCallback((matchId, targetUserId, newTeam, courtSide = undefined) => {
    const key = String(matchId);
    setMatchPlayers((prev) => {
      const rows = prev[key];
      if (!rows?.length) return prev;
      return {
        ...prev,
        [key]: rows.map((p) => (
          String(p.user_id) === String(targetUserId)
            ? { ...p, team: newTeam, ...(courtSide ? { court_side: courtSide } : {}) }
            : p
        )),
      };
    });
  }, [setMatchPlayers]);

  const patchMatchPlayerCourtSideLocally = useCallback((matchId, targetUserId, newSide, swappedUserId = null) => {
    const key = String(matchId);
    setMatchPlayers((prev) => {
      const rows = prev[key];
      if (!rows?.length) return prev;
      const target = rows.find((p) => String(p.user_id) === String(targetUserId));
      const previous = target?.court_side;
      return {
        ...prev,
        [key]: rows.map((p) => {
          if (String(p.user_id) === String(targetUserId)) return { ...p, court_side: newSide };
          if (swappedUserId && String(p.user_id) === String(swappedUserId)) {
            return { ...p, court_side: previous === 'left' ? 'right' : previous === 'right' ? 'left' : previous };
          }
          return p;
        }),
      };
    });
  }, [setMatchPlayers]);

  const applyMatchPlayerTeam = useCallback(async (matchId, targetUserId, newTeam) => {
    const { data, error } = await supabase.rpc("set_match_player_team", {
      p_match_id: matchId,
      p_user_id: targetUserId,
      p_team: newTeam,
    });
    if (error) throw error;
    if (!data?.success) {
      throw new Error(teamMoveErrorMessage(data, newTeam));
    }
    return data;
  }, []);

  const applyMatchPlayerCourtSide = useCallback(async (matchId, targetUserId, side) => {
    const { data, error } = await supabase.rpc('set_match_player_court_side', {
      p_match_id: matchId,
      p_user_id: targetUserId,
      p_side: side,
    });
    if (error) throw error;
    if (!data?.success) throw new Error(courtSideErrorMessage(data));
    return data;
  }, []);

  const switchTeam = async (matchId, newTeam, courtSide = null) => {
    const myCurrent = (matchPlayers[String(matchId)] || []).find((p) => String(p.user_id) === String(user.id));
    if (myCurrent && matchPlayerTeam(myCurrent) === Number(newTeam) && !courtSide) return;
    setBusyId(matchId + (courtSide ? '-side' : '-switch'));
    try {
      if (!myCurrent || matchPlayerTeam(myCurrent) !== Number(newTeam)) {
        const data = await applyMatchPlayerTeam(matchId, user.id, newTeam);
        if (!data?.unchanged) {
          patchMatchPlayerTeamLocally(matchId, user.id, newTeam);
        }
      }
      if (courtSide) {
        const sideData = await applyMatchPlayerCourtSide(matchId, user.id, courtSide);
        if (!sideData?.unchanged) {
          patchMatchPlayerCourtSideLocally(matchId, user.id, courtSide, sideData?.swapped_user_id);
        }
        showToast(`Skiftet til Hold ${newTeam} · ${courtSideLabel(courtSide)}`);
      } else {
        showToast(`Skiftet til Hold ${newTeam}! ⚔️`);
      }
      await loadData();
    } catch (e) { showToast(mapUserFacingError(e), 'error'); }
    finally { setBusyId(null); }
  };

  const claimCourtSide = async (matchId, teamNum, side) => {
    const myCurrent = (matchPlayers[String(matchId)] || []).find((p) => String(p.user_id) === String(user.id));
    if (!myCurrent) return;
    if (matchPlayerTeam(myCurrent) !== Number(teamNum)) {
      await switchTeam(matchId, teamNum, side);
      return;
    }
    setBusyId(matchId + '-side');
    try {
      const data = await applyMatchPlayerCourtSide(matchId, user.id, side);
      if (!data?.unchanged) {
        patchMatchPlayerCourtSideLocally(matchId, user.id, side, data?.swapped_user_id);
        showToast(`${courtSideLabel(side)} side`);
      }
      await loadData();
    } catch (e) { showToast(mapUserFacingError(e), 'error'); }
    finally { setBusyId(null); }
  };

  const setPlayerCourtSide = async (matchId, targetUserId, side) => {
    setBusyId(matchId + '-side');
    try {
      const data = await applyMatchPlayerCourtSide(matchId, targetUserId, side);
      if (!data?.unchanged) {
        patchMatchPlayerCourtSideLocally(matchId, targetUserId, side, data?.swapped_user_id);
        showToast('Placering opdateret');
      }
      await loadData();
    } catch (e) { showToast(mapUserFacingError(e), 'error'); }
    finally { setBusyId(null); }
  };

  const switchPlayerTeam = async (matchId, targetUserId, newTeam) => {
    const match = matches.find((m) => String(m.id) === String(matchId));
    const isCreator = match && String(match.creator_id) === String(user.id);
    if (!isCreator && !adminCanAct) return;

    const mp = matchPlayers[String(matchId)] || [];
    const target = mp.find((p) => String(p.user_id) === String(targetUserId));
    if (!target) return;
    if (matchPlayerTeam(target) === Number(newTeam)) return;

    setBusyId(matchId + "-switch-player-" + targetUserId);
    try {
      const data = await applyMatchPlayerTeam(matchId, targetUserId, newTeam);
      if (!data?.unchanged) {
        patchMatchPlayerTeamLocally(matchId, targetUserId, newTeam);
        const name = (target.user_name || "Spiller").split(" ")[0];
        const isSelf = String(targetUserId) === String(user.id);
        showToast(isSelf ? `Skiftet til Hold ${newTeam}! ⚔️` : `${name} er flyttet til Hold ${newTeam}! ⚔️`);
      }
      await loadData();
    } catch (e) {
      showToast(mapUserFacingError(e), 'error');
    } finally {
      setBusyId(null);
    }
  };

  // Gæst: en ven uden konto fylder den sidste plads, så kampen kan spilles.
  const addGuest = async (matchId, name, team) => {
    setBusyId(matchId + '-guest');
    try {
      const data = await addMatchGuest(supabase, { matchId, name, team });
      setGuestMatchId(null);
      showToast(data.is_full ? `${name} er med som gæst. Nu er I fire.` : `${name} er med som gæst.`);
      await loadData();
    } catch (e) {
      showToast(mapUserFacingError(e), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const removeGuest = async (matchId, player) => {
    const name = String(player?.user_name || 'Gæsten').trim();
    const ok = await ask({
      title: `Fjern ${name}?`,
      description: 'Pladsen bliver ledig igen.',
      confirmLabel: 'Fjern gæsten',
      cancelLabel: 'Fortryd',
      danger: true,
    });
    if (!ok) return;
    setBusyId(matchId + '-kick-' + player.id);
    try {
      await removeMatchGuest(supabase, player.id);
      showToast(`${name} er fjernet fra kampen.`);
      await loadData();
    } catch (e) {
      showToast(mapUserFacingError(e), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const leaveMatch = async (matchId) => {
    const match = matches.find(m => m.id === matchId);
    if (!match) return;
    const status = getStatus(match);
    if (status === "in_progress" || status === "completed") {
      showToast("Du kan ikke afmelde dig en kamp, der er i gang eller afsluttet.");
      return;
    }

    const isCreator = String(match.creator_id) === String(user.id);
    const soonNotice = (() => {
      if (!match.date || !match.time) return '';
      try {
        const dt = new Date(`${match.date}T${match.time}`);
        const hoursLeft = (dt - Date.now()) / 3_600_000;
        if (hoursLeft > 0 && hoursLeft < 24) return ' Kampen er om under 24 timer.';
      } catch { /* ignore */ }
      return '';
    })();

    const guestNotice = (matchPlayers[matchId] || []).some((p) => p.is_guest && String(p.added_by) === String(user.id))
      ? ' Din gæst bliver også fjernet.'
      : '';

    const ok = await ask({
      title: isCreator ? 'Slet kampen?' : 'Forlad kampen?',
      description: isCreator
        ? `Du er opretter — kampen overdrages til den næste spiller, eller slettes hvis du er den eneste.${guestNotice}${soonNotice}`
        : `Din plads bliver ledig igen, og de andre spillere får besked.${guestNotice}${soonNotice}`,
      confirmLabel: isCreator ? 'Slet / forlad' : 'Forlad kampen',
      cancelLabel: isCreator ? 'Fortryd' : 'Bliv i kampen',
      danger: true,
    });
    if (!ok) return;

    setBusyId(matchId);
    try {
      const isCreator = match && String(match.creator_id) === String(user.id);
      const leaveResult = await rpcLeaveMatch(matchId);
      if (!isCreator && match?.creator_id && !leaveResult?.cancelled) {
        const leaveNotifyErr = await createNotification(
          match.creator_id,
          'match_join',
          'Spiller afmeldt ❌',
          `${myDisplayName} er afmeldt kampen.`,
          matchId,
        );
        if (leaveNotifyErr) console.warn('leave notify:', leaveNotifyErr.message || leaveNotifyErr);
      }
      if (leaveResult?.cancelled) {
        showToast("Kampen er slettet (ingen spillere tilbage).");
      } else if (leaveResult?.creator_transferred) {
        showToast("Du er afmeldt. Kampen er givet videre.");
      } else {
        showToast("Du er afmeldt.");
      }
      // Står man på kampens side, så gå tilbage til listen. Ellers viste siden
      // "Kampen blev ikke fundet", når kampen var slettet.
      if (String(detailMatchId) === String(matchId)) close2v2Detail();
      await loadData();
    } catch (e) { showToast(mapUserFacingError(e), 'error'); }
    finally { setBusyId(null); }
  };

  // ---- Join request functions (for closed matches) ----

  const requestJoin = async (matchId) => {
    setBusyId(matchId + '-req');
    const match = matches.find((m) => String(m.id) === String(matchId));
    const isClosed = (match?.match_type || 'open') === 'closed';
    try {
      const { error } = await supabase.from("match_join_requests").insert({
        match_id: matchId,
        user_id: user.id,
        user_name: myDisplayName,
        user_emoji: user.avatar || "🎾",
        status: "pending",
      });
      if (error) throw error;
      const { error: nErr } = await supabase.rpc("notify_creator_join_request", {
        p_match_id: matchId,
        p_title: isClosed ? "Ny tilmeldingsanmodning 🔒" : "Ny på ventelisten",
        p_body: isClosed
          ? `${myDisplayName} anmoder om at deltage i din lukkede kamp.`
          : `${myDisplayName} vil på ventelisten til din fulde kamp.`,
      });
      if (nErr) console.warn("notify_creator_join_request:", nErr.message || nErr);
      showToast(isClosed ? "Anmodning sendt! Venter på godkendelse 🔒" : "Du er skrevet på ventelisten!");
      await loadData();
    } catch (e) {
      if (e.code === "23505") {
        showToast(isClosed
          ? "Du har allerede anmodet om at deltage i denne kamp."
          : "Du står allerede på ventelisten.");
      } else {
        showToast(mapUserFacingError(e), 'error');
      }
    }
    finally { setBusyId(null); }
  };

  const cancelJoinRequest = async (matchId, requestId) => {
    setBusyId(matchId + '-cancel-req');
    try {
      const { error } = await supabase.from("match_join_requests")
        .delete()
        .eq("id", requestId)
        .eq("user_id", user.id);
      if (error) throw error;
      showToast("Du er fjernet fra ventelisten.");
      await loadData();
    } catch (e) {
      showToast(mapUserFacingError(e), 'error');
    } finally { setBusyId(null); }
  };

  const approveJoinRequest = async (matchId, requestId, reqUserId, reqUserName, reqUserEmoji) => {
    setBusyId(matchId + '-approve-' + requestId);
    try {
      const { data, error } = await supabase.rpc("approve_match_join_request", {
        p_request_id: requestId,
        p_match_id:   matchId,
        p_user_id:    reqUserId,
        p_user_name:  reqUserName,
        p_user_emoji: reqUserEmoji || "🎾",
      });
      if (error) throw error;
      if (!data?.success) throw new Error(data?.error || "Ukendt fejl");

      const teamNum = data.team;
      const approveErr = await createNotification(reqUserId, "match_join", "Anmodning godkendt! 🎾",
        `${myDisplayName} har godkendt din tilmeldingsanmodning. Du er sat på Hold ${teamNum}.`, matchId);
      if (approveErr) console.warn("approve join notify:", approveErr.message || approveErr);

      showToast(`${reqUserName} er godkendt og sat på Hold ${teamNum}!`);
      await markJoinRequestNotifsRead(matchId);
      await loadData();
    } catch (e) { showToast(mapUserFacingError(e), 'error'); }
    finally { setBusyId(null); }
  };

  const rejectJoinRequest = async (matchId, requestId, reqUserId, reqUserName) => {
    setBusyId(matchId + '-reject-' + requestId);
    try {
      const { error } = await supabase.from("match_join_requests")
        .update({ status: "rejected" }).eq("id", requestId);
      if (error) throw error;

      const rejectErr = await createNotification(reqUserId, "match_join", "Anmodning afvist",
        `Din anmodning om at deltage i kampen er desværre ikke godkendt.`, matchId);
      if (rejectErr) console.warn("reject join notify:", rejectErr.message || rejectErr);

      showToast(`Anmodning fra ${reqUserName} afvist.`, 'success');
      await markJoinRequestNotifsRead(matchId);
      await loadData();
    } catch (e) { showToast(mapUserFacingError(e), 'error'); }
    finally { setBusyId(null); }
  };

  // ---- End join request functions ----

  const kickPlayer = async (matchId, targetUserId, targetName = "spilleren") => {
    const label = String(targetName || "spilleren").trim();
    const actor = isAdmin ? "admin" : "kampopretter";
    const ok = await ask({
      title: `Fjern ${label}?`,
      description: `${label} bliver fjernet fra kampen som ${actor}. De vil modtage en notifikation.`,
      confirmLabel: "Ja, fjern",
      cancelLabel: "Fortryd",
      danger: true,
    });
    if (!ok) return;

    setBusyId(matchId + '-kick-' + targetUserId);
    try {
      const result = await rpcKickPlayer(matchId, targetUserId);
      showToast(result?.cancelled ? "Spiller fjernet — kampen er annulleret." : "Spiller fjernet.");
      await loadData();
    } catch (e) { showToast(mapUserFacingError(e), 'error'); }
    finally { setBusyId(null); }
  };

  const startMatch = async (matchId) => {
    const mp = matchPlayers[matchId] || [];
    const t1 = mp.filter(p => matchPlayerTeam(p) === 1).length;
    const t2 = mp.filter(p => matchPlayerTeam(p) === 2).length;
    const isFull = t1 >= 2 && t2 >= 2;

    if (!isFull && !adminCanAct) {
      showToast("Kampen kan kun startes når der er 2 spillere på hvert hold (2 mod 2).");
      return;
    }

    if (!isFull && adminCanAct) {
      const ok = await ask({
        message: "Kampen er ikke fuld endnu. Vil du gennemtvinge start som admin?",
        confirmLabel: "Ja, start nu",
      });
      if (!ok) return;
    } else if (adminCanAct && !matchPlayers[matchId]?.some(p => p.user_id === user.id)) {
      const ok = await ask({
        message: "Vil du starte denne kamp som admin?",
        confirmLabel: "Ja, start",
      });
      if (!ok) return;
    }

    setBusyId(matchId);
    try {
      const { error } = await supabase.from("matches").update({
        status: "in_progress", started_by: user.id, started_at: new Date().toISOString(),
      }).eq("id", matchId);
      if (error) throw error;
      showToast("Kampen er startet! Held og lykke 🎾");
      await loadData();
    } catch (e) { showToast(mapUserFacingError(e), 'error'); }
    finally { setBusyId(null); }
  };

  /** "Start kamp" for spillerne selv (startMatch ovenfor er admins gennemtvungne start). */
  const startMyMatch = useCallback(async (matchId) => {
    setBusyId(matchId);
    try {
      await rpcStartMatch(matchId);
      showToast("Kampen er i gang. God kamp!", "success");
      await loadData();
    } catch (e) { showToast(mapUserFacingError(e), 'error'); }
    finally { setBusyId(null); }
  }, [loadData, showToast]);

  const markNotPlayed = async (matchId) => {
    const ok = await ask({
      title: 'Blev kampen ikke spillet?',
      description: 'Så lukker vi den, og de andre spillere får besked. Den tæller ikke med i statistik eller ELO. Du kan ikke åbne den igen.',
      confirmLabel: 'Ja, luk kampen',
      cancelLabel: 'Fortryd',
      danger: true,
    });
    if (!ok) return;
    setBusyId(matchId);
    try {
      await rpcMarkMatchNotPlayed(matchId);
      if (String(detailMatchId) === String(matchId)) close2v2Detail();
      showToast("Kampen er lukket.", "success");
      await loadData();
    } catch (e) { showToast(mapUserFacingError(e), 'error'); }
    finally { setBusyId(null); }
  };

  const deleteMatch = async (matchId) => {
    const match = matches.find(m => m.id === matchId);
    if (!match) return;
    const status = getStatus(match);
    if (status === "completed" && !adminCanAct) {
      showToast("Du kan ikke slette en afsluttet kamp.");
      return;
    }
    // Databasen siger også nej; her stopper vi, før de andre får besked om en aflysning.
    if (matchResults[matchId] && !adminCanAct) {
      showToast("Resultatet er tastet, så kampen kan ikke slettes.");
      return;
    }

    const mp = matchPlayers[matchId] || [];
    const others = mp.filter(p => p.user_id !== user.id);

    const ok = await ask({
      title: isAdmin ? 'Slet kamp (admin)?' : 'Slet kampen?',
      description: isAdmin
        ? 'Dette kan ikke fortrydes. Alle spillere fjernes.'
        : others.length > 0
        ? `${others.length} ${others.length === 1 ? 'anden spiller' : 'andre spillere'} bliver også afmeldt. Dette kan ikke fortrydes.`
        : 'Kampen slettes permanent.',
      confirmLabel: 'Ja, slet',
      cancelLabel: 'Fortryd',
      danger: true,
    });
    if (!ok) return;
    setBusyId(matchId);
    try {
      const mpBefore = matchPlayers[matchId] || [];
      const isCreator = String(match.creator_id) === String(user.id);
      const cancelNotifyIds = playersWithAccount(mpBefore).filter((p) => p.user_id !== user.id).map((p) => p.user_id);
      if (cancelNotifyIds.length) {
        await createNotificationsForUsers(
          cancelNotifyIds,
          "match_cancelled",
          "Kamp aflyst ❌",
          isAdmin ? "En admin har aflyst kampen." : `${myDisplayName} har aflyst kampen.`,
          matchId,
        );
      }
      if (adminCanAct && !isCreator) {
        const { data, error } = await supabase.rpc("admin_delete_match", { p_match_id: matchId });
        if (error) throw error;
        if (!data?.ok) {
          throw new Error(data?.error || "Kunne ikke slette kampen som admin");
        }
      } else if (adminCanAct && isCreator) {
        const { data, error } = await supabase.from("matches").delete().eq("id", matchId).select("id");
        if (error) throw error;
        if (!data?.length) throw new Error("Kampen blev ikke slettet");
      } else {
        await supabase.from("match_players").delete().eq("match_id", matchId);
        const { data, error } = await supabase
          .from("matches")
          .update({ status: "cancelled", current_players: 0 })
          .eq("id", matchId)
          .eq("creator_id", user.id)
          .select("id");
        if (error) throw error;
        if (!data?.length) throw new Error("Kampen blev ikke slettet");
      }

      if (String(detailMatchId) === String(matchId)) close2v2Detail();
      showToast("Kamp slettet.");
      await loadData();
    } catch (e) { showToast(mapUserFacingError(e), 'error'); }
    finally { setBusyId(null); }
  };

  const shareMatch = async (match) => {
    const result = await sharePadelMatch({ match });
    const msg = shareResultToastMessage(result);
    if (msg) showToast(msg);
  };

  const toggleSeekingPlayer = async (match) => {
    // Sluk hvis allerede aktiv
    if (match.seeking_player) {
      setBusyId(match.id + '-seek');
      try {
        await deactivateSeekingPlayer(match.id);
        showToast('Søgning stoppet.');
        await loadData();
      } catch (e) { showToast(mapUserFacingError(e), 'error'); }
      finally { setBusyId(null); }
      return;
    }

    setBusyId(match.id + '-seek');
    try {
      const creatorProfile = profilesById[String(match.creator_id)] || user;
      const playerIds = playersWithAccount(matchPlayers[match.id]).map((p) => p.user_id);

      const { notified, error } = await activateSeekingPlayer(
        match,
        creatorProfile,
        playerIds,
        { eloByUserId: eloFromHistoryByUserId },
      );

      if (error) {
        showToast(error);
        return;
      }

      if (notified > 0) {
        showToast(`${countLabel(notified, 'spiller', 'spillere')} på jeres niveau har fået besked.`);
      } else {
        showToast('Der er ingen på jeres niveau i området lige nu. Kampen står stadig åben under Kampe.');
      }
      await loadData();
    } catch (e) { showToast(mapUserFacingError(e), 'error'); }
    finally { setBusyId(null); }
  };

  const canAccessMatchChat = useCallback((matchId, { asAdmin = false } = {}) => {
    const matchKey = String(matchId);
    const isParticipant = (matchPlayers[matchKey] || []).some((p) => String(p.user_id) === myUidStr);
    return isParticipant || asAdmin || adminCanAct;
  }, [matchPlayers, myUidStr, adminCanAct]);

  const loadMatchChat = useCallback(async (matchId, options = {}) => {
    const { showLoading = true, asAdmin = false } = options;
    if (!canAccessMatchChat(matchId, { asAdmin })) return;
    if (showLoading) {
      setMatchChatLoadingById((prev) => ({ ...prev, [matchId]: true }));
    }
    setMatchChatErrorById((prev) => ({ ...prev, [matchId]: "" }));
    try {
      const rows = await fetchMatchMessages(matchId, 100);
      setMatchChatById((prev) => ({ ...prev, [matchId]: rows }));
      /* Synkroniser totalen hvis bulk-tællingen var ude af sync (fx hvis besked
         blev sendt mens kortet ikke var åbent). */
      setMatchChatTotalById((prev) => {
        const fresh = Math.max(rows.length, prev[String(matchId)] || 0);
        if ((prev[String(matchId)] || 0) === fresh) return prev;
        return { ...prev, [String(matchId)]: fresh };
      });
    } catch (e) {
      const msg = e?.message || "Kunne ikke hente kamp-chat.";
      setMatchChatErrorById((prev) => ({ ...prev, [matchId]: msg }));
    } finally {
      if (showLoading) {
        setMatchChatLoadingById((prev) => ({ ...prev, [matchId]: false }));
      }
    }
  }, [canAccessMatchChat]);

  const handleAdminPinUnlocked = useCallback(() => {
    void (async () => {
      setAdminPinGateOpen(false);
      const verified = await refreshAdminPinSession();
      const pendingChatMatchId = adminPinPendingChatMatchIdRef.current;
      const pendingExpandMatchId = adminPinPendingExpandMatchIdRef.current;
      adminPinPendingChatMatchIdRef.current = null;
      adminPinPendingExpandMatchIdRef.current = null;

      if (!verified) return;

      if (pendingExpandMatchId != null) {
        setExpandedAdminActions((prev) => ({ ...prev, [pendingExpandMatchId]: true }));
      }

      if (pendingChatMatchId != null) {
        setMatchChatOpenById((prev) => ({ ...prev, [pendingChatMatchId]: true }));
        void loadMatchChat(pendingChatMatchId, { showLoading: true, asAdmin: true });
      }
    })();
  }, [refreshAdminPinSession, loadMatchChat]);

  const openAdminPinGate = useCallback(({ matchId = null, expandTools = false, openChat = false } = {}) => {
    adminPinPendingChatMatchIdRef.current = openChat ? matchId : null;
    adminPinPendingExpandMatchIdRef.current = expandTools ? matchId : null;
    setAdminPinGateOpen(true);
  }, []);

  const toggleMatchChat = async (matchId) => {
    if (!canAccessMatchChat(matchId)) return;
    const openNow = !!matchChatOpenById[matchId];
    const nextOpen = !openNow;
    setMatchChatOpenById((prev) => ({ ...prev, [matchId]: nextOpen }));
    if (nextOpen) {
      void markMatchChatNotifsRead(matchId);
      const hasCachedRows = Array.isArray(matchChatById[matchId]) && matchChatById[matchId].length > 0;
      await loadMatchChat(matchId, { showLoading: !hasCachedRows });
    }
  };

  useEffect(() => {
    const openMatchIds = Object.keys(matchChatOpenById).filter((matchId) => matchChatOpenById[matchId]);
    if (!openMatchIds.length) return undefined;

    let cancelled = false;
    const refreshOpenChats = () => {
      if (cancelled) return;
      if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
      openMatchIds.forEach((matchId) => {
        void loadMatchChat(matchId, { showLoading: false });
      });
    };

    const onVisibilityChange = () => refreshOpenChats();
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", onVisibilityChange);
    }
    if (typeof window !== "undefined") {
      window.addEventListener("focus", refreshOpenChats);
      window.addEventListener("pageshow", refreshOpenChats);
      window.addEventListener("online", refreshOpenChats);
    }

    return () => {
      cancelled = true;
      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", onVisibilityChange);
      }
      if (typeof window !== "undefined") {
        window.removeEventListener("focus", refreshOpenChats);
        window.removeEventListener("pageshow", refreshOpenChats);
        window.removeEventListener("online", refreshOpenChats);
      }
    };
  }, [loadMatchChat, matchChatOpenById]);

  const notifyMatchChatParticipants = useCallback(async (matchId, messageText) => {
    if (!matchId || !messageText) return;

    const collectRecipientIds = (rows) => {
      const ids = new Set();
      (rows || []).forEach((row) => {
        const uid = row?.user_id;
        if (uid && String(uid) !== String(user.id)) ids.add(uid);
      });
      return [...ids];
    };

    let recipientIds = collectRecipientIds(matchPlayers[matchId] || []);
    if (recipientIds.length === 0) {
      const { data, error } = await supabase
        .from("match_players")
        .select("user_id")
        .eq("match_id", matchId);
      if (!error) {
        recipientIds = collectRecipientIds(data || []);
      } else {
        console.warn("match chat notify recipients:", error.message || error);
        return;
      }
    }
    if (!recipientIds.length) return;

    const preview = messageText.length > 90 ? `${messageText.slice(0, 87)}...` : messageText;
    const title = "Ny besked i kamp-chat 💬";
    const body = `${myDisplayName}: ${preview}`;
    const notifyError = await createNotificationsForUsers(
      recipientIds,
      "match_chat",
      title,
      body,
      matchId,
    );
    if (notifyError) console.warn("match chat notification:", notifyError.message || notifyError);
  }, [matchPlayers, myDisplayName, user.id]);

  // Opretteren retter bane, dato og tid. De andre får besked i kamp-chatten.
  const saveMatchEdit = async (match, patch) => {
    if (!match?.id || !patch) return;
    setSavingMatchEdit(true);
    try {
      // Appen må ikke selv skrive dato/tid/bane i matches; det sker i
      // update_match_details, der tjekker opretter og status.
      const { error } = await supabase.rpc("update_match_details", {
        p_match_id: match.id,
        p_date: patch.date,
        p_time: patch.time,
        p_time_end: patch.time_end,
        p_court_id: patch.court_id,
        p_court_name: patch.court_name,
        p_court_booked: patch.court_booked,
      });
      if (error) throw error;
      const content = matchEditChatMessage(patch);
      // Beskeden står i kamp-chatten, så den kan findes igen ...
      try {
        await sendMatchMessage({
          matchId: match.id,
          senderId: user.id,
          senderName: myDisplayName,
          senderAvatar: user.avatar || "🎾",
          content,
        });
      } catch (chatErr) {
        console.warn("match edit chat:", chatErr?.message || chatErr);
      }
      // ... og de andre får deres egen notifikation (ikke en stille chat-push,
      // der drukner blandt andre beskeder).
      let roster = matchPlayers[match.id] || [];
      if (!roster.length) {
        const { data: rows } = await supabase.from("match_players").select("user_id").eq("match_id", match.id);
        roster = rows || [];
      }
      const recipients = [...new Set(roster
        .map((p) => p?.user_id)
        .filter((uid) => uid && String(uid) !== String(user.id))
        .map(String))];
      if (recipients.length) {
        const notifyErr = await createNotificationsForUsers(
          recipients,
          "match_updated",
          "Kampen er ændret 📅",
          matchEditNotificationBody(patch, myDisplayName),
          match.id,
        );
        if (notifyErr) console.warn("match edit notify:", notifyErr.message || notifyErr);
      }
      setEditMatchTarget(null);
      showToast("Kampen er opdateret.");
      await loadData();
    } catch (e) {
      showToast(mapUserFacingError(e), 'error');
    } finally {
      setSavingMatchEdit(false);
    }
  };

  const submitMatchChat = async (matchId, canWrite = false) => {
    if (!canWrite) {
      showToast("Kun tilmeldte spillere kan skrive i kamp-chat.");
      return;
    }
    const raw = matchChatDraftById[matchId] || "";
    const content = sanitizeText(raw).trim();
    if (!content) return;

    setMatchChatSendingById((prev) => ({ ...prev, [matchId]: true }));
    setMatchChatErrorById((prev) => ({ ...prev, [matchId]: "" }));
    try {
      const created = await sendMatchMessage({
        matchId,
        senderId: user.id,
        senderName: myDisplayName,
        senderAvatar: user.avatar || "🎾",
        content,
      });
      if (created?.id) {
        let added = false;
        setMatchChatById((prev) => {
          const current = prev[matchId] || [];
          if (current.some((m) => String(m.id) === String(created.id))) return prev;
          added = true;
          return { ...prev, [matchId]: [...current, created].slice(-120) };
        });
        if (added) {
          setMatchChatTotalById((prev) => ({
            ...prev,
            [String(matchId)]: (prev[String(matchId)] || 0) + 1,
          }));
        }
        if (typeof window !== "undefined") {
          window.requestAnimationFrame(() => scrollMatchChatToBottom(matchId, "smooth"));
        } else {
          scrollMatchChatToBottom(matchId);
        }
      }
      void notifyMatchChatParticipants(matchId, content);
      setMatchChatDraftById((prev) => ({ ...prev, [matchId]: "" }));
    } catch (e) {
      const msg = e?.message || "Kunne ikke sende besked.";
      setMatchChatErrorById((prev) => ({ ...prev, [matchId]: msg }));
      showToast(msg);
    } finally {
      setMatchChatSendingById((prev) => ({ ...prev, [matchId]: false }));
    }
  };

  const formatChatClock = (iso) => {
    if (!iso) return "";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    return clockDa(d);
  };

  const addMatchToCalendar = useCallback(async (match) => {
    const windowRef = typeof window !== 'undefined' ? window : null;
    if (!windowRef) return;

    const timing = calendarWindowForMatch(match);
    if (!timing) {
      showToast('Kunne ikke læse kampens dato eller tid.');
      return;
    }

    const roster = matchPlayers[match.id] || [];
    const players = roster
      .map((p) => String(p?.user_name || '').trim())
      .filter(Boolean);
    const locationName = String(match.court_name || 'Padelbane').trim();
    const title = `Padelkamp - ${locationName}`;
    const matchUrl = `${windowRef.location.origin}${buildKampe2v2DetailPath(match.id)}`;
    const descriptionParts = [
      match.description ? `Beskrivelse: ${match.description}` : '',
      players.length ? `Spillere: ${players.join(', ')}` : '',
      `PadelMakker: ${matchUrl}`,
    ].filter(Boolean);
    const description = descriptionParts.join('\n');
    const uid = `match-${match.id}@padelmakker.dk`;
    const ics = buildIcsEvent({
      uid,
      title,
      description,
      location: locationName,
      start: timing.start,
      end: timing.end,
      url: matchUrl,
    });

    const fileName = `padelmakker-kamp-${String(match.id).replace(/[^a-zA-Z0-9_-]/g, '') || 'event'}.ics`;
    const result = await openCalendarInvite({
      ics,
      fileName,
      title,
      start: timing.start,
      end: timing.end,
      location: locationName,
      description,
      uid,
      url: matchUrl,
    });

    if (result === 'opened-ios') {
      showToast('Kalender åbnet. Vælg "Tilføj" for at gemme kampen.');
      return;
    }
    if (result === 'opened') {
      showToast('Kalender åbnet. Bekræft eventen for at gemme den.');
      return;
    }
    if (result === 'download') {
      showToast('Kalenderfil hentet. Åbn filen for at tilføje kampen.');
      return;
    }
    showToast('Kunne ikke åbne kalenderen.', 'error');
  }, [matchPlayers, showToast]);

  const submitResult = async (matchId, result) => {
    setBusyId(matchId);
    try {
      const mp = matchPlayers[matchId] || [];
      // Glemte alle at trykke "Start kamp", startes den her, så resultatet kan tastes.
      const match = matches.find((m) => String(m.id) === String(matchId));
      const iAmIn = mp.some((p) => String(p.user_id) === myUidStr);
      if (match && iAmIn && ["open", "full"].includes(getStatus(match))) await rpcStartMatch(matchId);
      const submission = await submitPadelMatchResult({
        supabaseClient: supabase,
        createNotificationFn: createNotification,
        createNotificationsForUsersFn: createNotificationsForUsers,
        matchId,
        players: mp,
        submittedBy: user.id,
        submitterName: myDisplayName,
        result,
        getTeam: matchPlayerTeam,
      });
      if (!submission.ok) {
        return { ok: false, reason: submission.reason || "Resultatet er ikke gyldigt." };
      }
      void loadData();
      return { ok: true, settledAtOnce: submission.settledAtOnce };
    } catch (e) {
      return { ok: false, reason: mapUserFacingError(e) };
    } finally {
      setBusyId(null);
    }
  };

  const confirmResult = async (matchId) => {
    setBusyId(matchId);
    try {
      const mr = matchResults[matchId];
      if (!mr) return;
      const mp = matchPlayers[matchId] || [];
      const confirmation = await confirmPadelMatchResult({
        supabaseClient: supabase,
        calculateAndApplyEloFn: calculateAndApplyElo,
        createNotificationFn: createNotification,
        createNotificationsForUsersFn: createNotificationsForUsers,
        matchId,
        result: mr,
        players: mp,
        confirmedBy: user.id,
        isAdmin: adminCanAct,
        showToast,
      });
      if (!confirmation.ok) {
        showToast(confirmation.reason || "Resultatet kunne ikke bekræftes.");
        return;
      }
      if (!confirmation.eloApplied) {
        await loadData();
        return;
      }

      refreshProfile();
      await reloadKampeEloBundle();
      await loadData();
    } catch (e) { showToast(mapUserFacingError(e), 'error'); }
    finally { setBusyId(null); }
  };

  const rejectResult = async (matchId) => {
    setBusyId(matchId);
    try {
      const mr = matchResults[matchId];
      if (!mr) return;
      const rejection = await rejectPadelMatchResult({
        supabaseClient: supabase,
        createNotificationFn: createNotification,
        createNotificationsForUsersFn: createNotificationsForUsers,
        matchId,
        result: mr,
        rejectedBy: user.id,
        rejecterName: myDisplayName,
        onWarn: (e) => console.warn("notify admins on reject:", e?.message || e),
      });
      if (!rejection.ok) {
        showToast(rejection.reason || "Resultatet kunne ikke afvises.");
        return;
      }

      showToast("Resultat afvist. Indrapportér igen.", 'info');
      await loadData();
    } catch (e) { showToast(mapUserFacingError(e), 'error'); }
    finally { setBusyId(null); }
  };

  // Klokken afgør, om en kamp kan startes eller er slut, så skærmen regner om hvert minut.
  const [minuteTick, setMinuteTick] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setMinuteTick(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);

  const getStatus = useCallback((m) => (m.status ?? "open").toString().toLowerCase(), []);
  const isMine = kampeScope === "mine";

  const joinedMatchIds = useMemo(() => {
    const ids = new Set();
    for (const [matchId, players] of Object.entries(matchPlayers || {})) {
      if ((players || []).some((p) => String(p.user_id) === myUidStr)) {
        ids.add(String(matchId));
      }
    }
    return ids;
  }, [matchPlayers, myUidStr]);

  const courtFacilitiesById = useMemo(() => {
    const map = {};
    for (const c of courts) {
      if (c?.id) map[String(c.id)] = Array.isArray(c.facilities) ? c.facilities : [];
    }
    return map;
  }, [courts]);

  const availableFacilities = useMemo(() => {
    const set = new Set();
    for (const c of courts) {
      if (Array.isArray(c?.facilities)) c.facilities.forEach((f) => set.add(String(f)));
    }
    return [...set];
  }, [courts]);

  const { openMatches, activeMatches, completedMatches } = useMemo(() => buildKampeMatchLists({
    matches,
    matchPlayers,
    matchResults,
    joinedMatchIds,
    isMine,
    currentUserId: myUidStr,
    searchQuery,
    listFilter: kampeListFilter,
    profilesById,
    userLevel: myLevel,
    courtFacilitiesById,
    completedSortMs: matchCompletedSortMs,
    now: minuteTick,
  }), [isMine, joinedMatchIds, matchPlayers, matchResults, matches, myUidStr, searchQuery, kampeListFilter, profilesById, myLevel, courtFacilitiesById, minuteTick]);

  /*
   * ?format=liga|americano i adressen vælger formatet. Før blev det kun læst fra
   * sessionen, så "Mine ligaer" på profilen og gamle /dashboard/liga-links viste
   * det format, man sidst havde kigget på (QA 14. okt. 2026).
   */
  useEffect(() => {
    if (!tabActive || kampeDetailRoute) return;
    const params = new URLSearchParams(location.search);
    const raw = params.get("format");
    if (raw) setKampeFormat(normalizeKampeFormat(raw));
    // ?scope=mine åbner Mine kampe (fx "Se alle" ved "Dine kommende" på Hjem).
    const scope = params.get("scope");
    if (scope === "mine" || scope === "alle") {
      setKampeScope(scope);
      mergeKampeSessionPrefs(user.id, { scope });
    }
  }, [tabActive, kampeDetailRoute, location.search, user.id]);

  /*
   * Deep-link: ?create=1 åbner opret-formularen direkte (fx "Opret ny kamp" i makker-invitation).
   * Med format=americano er det turnerings-formularen (turnerings-knappen på Hjem),
   * med format=liga opret-liga (Spil-valget).
   */
  useEffect(() => {
    if (!tabActive) return;
    const params = new URLSearchParams(location.search);
    if (params.get("create") !== "1") return;
    const createFormat = normalizeKampeFormat(params.get("format"));
    if (createFormat === KAMPE_FORMAT_AMERICANO) {
      setKampeFormat(KAMPE_FORMAT_AMERICANO);
      setShowAmericanoCreate(true);
    } else if (createFormat === KAMPE_FORMAT_LIGA) {
      // Spil-valget: kun admin kan oprette en liga; andre lander paa liga-oversigten.
      setKampeFormat(KAMPE_FORMAT_LIGA);
      if (isAdmin) setShowLigaCreate(true);
    } else {
      // Fra "Hvornår vil du spille?" følger dagen og tiden med, så man ikke vælger dem igen.
      const dato = params.get("dato") || "";
      const tid = params.get("tid") || "";
      const okDate = /^\d{4}-\d{2}-\d{2}$/.test(dato);
      const okTime = TIME_OPTIONS.includes(tid);
      if (okDate || okTime) {
        setNewMatch((m) => ({ ...m, ...(okDate ? { date: dato } : {}), ...(okTime ? { time: tid } : {}) }));
      }
      setKampeFormat(KAMPE_FORMAT_PADEL);
      setShowCreate(true);
    }
    params.delete("create");
    params.delete("dato");
    params.delete("tid");
    const q = params.toString();
    navigate({ pathname: "/dashboard/kampe", search: q ? `?${q}` : "" }, { replace: true });
  }, [tabActive, location.search, navigate, isAdmin]);

  /* Legacy ?focus= / #pm-match- → nye detail-ruter */
  useEffect(() => {
    if (!tabActive) return;
    const redirectPath = resolveLegacyKampeFocusRedirect(
      location.pathname,
      location.search,
      location.hash,
    );
    if (redirectPath) {
      navigate(redirectPath, { replace: true });
    }
  }, [tabActive, location.pathname, location.search, location.hash, navigate]);

  /* Detail-side: sync kampe-format efter URL */
  useEffect(() => {
    if (!tabActive || !kampeDetailRoute) return;
    if (kampeDetailRoute.kind === "2v2") setKampeFormat(KAMPE_FORMAT_PADEL);
    else if (kampeDetailRoute.kind === "americano") setKampeFormat(KAMPE_FORMAT_AMERICANO);
    else if (kampeDetailRoute.kind === "liga") setKampeFormat(KAMPE_FORMAT_LIGA);
  }, [tabActive, kampeDetailRoute]);

  /* 2v2 detail-route: underfane, join requests og ?chat=1 */
  useEffect(() => {
    if (!tabActive || !detailMatchId) return;

    const params = new URLSearchParams(location.search);
    const openChat = params.get("chat") === "1";

    // Vent på hurtig detail-fetch eller fuld liste — undgå at bounce til listen for tidligt.
    if (detailFetchStatus === 'loading' || (loadingMatches && !matches.length && detailFetchStatus !== 'ready')) {
      return;
    }

    const m = matches.find((x) => String(x.id) === String(detailMatchId));
    if (!m || getStatus(m) === 'cancelled') {
      // 'idle': hentningen er lige ved at starte. Uden dette blinker "findes ikke", når kampen
      // er nyere end den huskede liste.
      if (detailFetchStatus === 'error' || detailFetchStatus === 'idle') return;
      if (detailFetchStatus === 'missing' || (!loadingMatches && detailFetchStatus !== 'loading')) {
        if (detailFetchStatus !== 'missing') setDetailFetchStatus('missing');
      }
      return;
    }

    if (detailFetchStatus !== 'ready') setDetailFetchStatus('ready');

    const st = getStatus(m);
    const mp = matchPlayers[m.id] || [];
    const imIn = mp.some((p) => p.user_id === user.id);
    if (st === "in_progress" && imIn) setViewTab("active");
    else if (st === "completed" && imIn) setViewTab("completed");
    else setViewTab("open");

    void refreshJoinRequestsForMatch(detailMatchId);

    if ((openChat && imIn) || (openChat && adminCanAct)) {
      const matchKey = String(detailMatchId);
      setMatchChatOpenById((prev) => ({ ...prev, [matchKey]: true }));
      void loadMatchChat(matchKey, { showLoading: true });
      void markMatchChatNotifsRead(matchKey);
      params.delete("chat");
      navigate(
        { pathname: location.pathname, search: params.toString() ? `?${params}` : "" },
        { replace: true },
      );
    }
  }, [
    tabActive,
    detailMatchId,
    detailFetchStatus,
    loadingMatches,
    matches,
    matchPlayers,
    user.id,
    location.pathname,
    location.search,
    navigate,
    loadMatchChat,
    markMatchChatNotifsRead,
    refreshJoinRequestsForMatch,
    getStatus,
    adminCanAct,
  ]);

  const matchTeamStatsById = useMemo(() => {
    const stats = {};
    const resolvePlayerElo = (player) => {
      const uid = String(player.user_id);
      const fromHist = eloFromHistoryByUserId[uid];
      if (fromHist != null) return fromHist;
      if (uid === myUidStr) return myElo;
      return eloByUserId[uid] ?? 1000;
    };

    for (const [matchId, playersRaw] of Object.entries(matchPlayers || {})) {
      const players = playersRaw || [];
      const { t1, t2 } = splitPlayersByTeam(players);
      const playerEloByUserId = {};
      for (const p of playersWithAccount(players)) {
        playerEloByUserId[String(p.user_id)] = resolvePlayerElo(p);
      }
      // En gæst har ingen ELO og tæller ikke med i holdets gennemsnit. Har en af spillerne ikke
      // spillet endnu, vises intet snit: 1000 er bare startpunktet (ejeren 22. dec. 2026).
      const gamesOf = (uid) => Number(profilesById[uid]?.games_played ?? (uid === myUidStr ? user.games_played : 0)) || 0;
      const avgElo = (team) => {
        const rated = playersWithAccount(team);
        const changes = eloChangesByMatchId[String(matchId)] || {};
        const allPlayed = rated.every((p) => gamesOf(String(p.user_id)) > 0 || changes[String(p.user_id)] != null);
        return rated.length > 0 && allPlayed
          ? Math.round(rated.reduce((sum, p) => sum + (playerEloByUserId[String(p.user_id)] ?? 1000), 0) / rated.length)
          : null;
      };
      const toPredictionPlayer = (p) => {
        const uid = String(p.user_id);
        const profile = profilesById[uid];
        return {
          rating: playerEloByUserId[uid] ?? 1000,
          gamesPlayed: profile?.games_played ?? (uid === myUidStr ? user.games_played : 0),
        };
      };
      const winPrediction =
        t1.length === 2 && t2.length === 2 && !hasGuest(players)
          ? calculate2v2MatchWinPrediction(t1.map(toPredictionPlayer), t2.map(toPredictionPlayer))
          : null;
      stats[String(matchId)] = {
        t1,
        t2,
        t1Avg: avgElo(t1),
        t2Avg: avgElo(t2),
        playerEloByUserId,
        playerEloChangeByUserId: eloChangesByMatchId[String(matchId)] || {},
        winPrediction,
      };
    }
    return stats;
  }, [eloByUserId, eloChangesByMatchId, eloFromHistoryByUserId, matchPlayers, myElo, myUidStr, profilesById, user.games_played]);

  const padelUnreadCounts = useMemo(() => {
    const counts = { open: 0, active: 0, completed: 0, total: 0 };
    if (!matches.length) return counts;
    const matchById = new Map(matches.map((m) => [String(m.id), m]));
    const merged = new Map();
    Object.entries(matchUnreadById).forEach(([id, c]) => {
      merged.set(id, (merged.get(id) || 0) + (Number(c) || 0));
    });
    Object.entries(matchChatUnreadById).forEach(([id, c]) => {
      merged.set(id, (merged.get(id) || 0) + (Number(c) || 0));
    });
    for (const m of matches) {
      if (String(m.creator_id) !== String(user.id)) continue;
      const pending = (joinRequests[String(m.id)] || []).filter((row) => row.status === "pending");
      if (pending.length === 0) continue;
      const id = String(m.id);
      merged.set(id, Math.max(merged.get(id) || 0, pending.length));
    }
    for (const [id, count] of merged) {
      const match = matchById.get(id);
      if (!match) continue;
      const status = getStatus(match);
      let bucket = null;
      if (status === "open" || status === "full") bucket = "open";
      else if (status === "in_progress") bucket = "active";
      else if (status === "completed") bucket = "completed";
      if (!bucket) continue;
      counts[bucket] += count;
      counts.total += count;
    }
    return counts;
  }, [getStatus, matchChatUnreadById, matchUnreadById, matches, joinRequests, user.id]);

  const searchPlaceholder = kampeFormat === "liga"
    ? "Søg liga..."
    : "Søg spiller, bane eller beskrivelse...";
  const matchTypeTabs = [
    { id: "open", label: "🔓 Åben kamp" },
    { id: "closed", label: "🔒 Lukket kamp" },
  ];
  // Soegningen bevares ved skift mellem "alle" og "kun mine": begge ligger nu i samme filterark.
  const onScopeChange = useCallback((nextScope) => {
    setKampeScope(nextScope);
    mergeKampeSessionPrefs(user.id, { scope: nextScope });
  }, [user.id]);
  const onListFilterChange = useCallback((nextFilter) => {
    const normalized = normalizeKampeListFilter(nextFilter);
    setKampeListFilter(normalized);
    mergeKampeSessionPrefs(user.id, { listFilter: normalized });
  }, [user.id]);
  const onViewTabChange = (nextView) => {
    setViewTab(nextView);
    mergeKampeSessionPrefs(user.id, { view: nextView });
  };

  const getMatchCardBundle = useCallback((m) => {
    const mp = matchPlayers[m.id] || [];
    const teamStats = matchTeamStatsById[String(m.id)] || {
      t1: [],
      t2: [],
      t1Avg: null,
      t2Avg: null,
      playerEloByUserId: {},
      playerEloChangeByUserId: {},
      winPrediction: null,
    };
    const mr = matchResults[m.id];
    const matchPrefs = parseMatchLevelRange(m.level_range);
    const status = getStatus(m);
    const isInProgress = status === "in_progress";
    const winnerTeam =
      status === "completed" && mr?.confirmed && (mr.match_winner === "team1" || mr.match_winner === "team2")
        ? (mr.match_winner === "team1" ? 1 : 2)
        : null;
    const cardState = buildMatchCardState({
      match: m,
      players: mp,
      teamStats,
      matchResult: mr,
      joined: joinedMatchIds.has(String(m.id)),
      currentUserId: user.id,
      busyId,
      status,
      joinRequests: joinRequests[String(m.id)] || [],
      isAdmin,
      adminCanAct,
      adminActionsOpen: !!expandedAdminActions[m.id],
      chatOpen: !!matchChatOpenById[m.id],
      chatMessages: matchChatById[m.id] || [],
      chatDraft: matchChatDraftById[m.id] || "",
      chatLoading: !!matchChatLoadingById[m.id],
      chatSending: !!matchChatSendingById[m.id],
      chatError: matchChatErrorById[m.id] || "",
      unreadChatCount: joinedMatchIds.has(String(m.id))
        ? (matchChatUnreadById[String(m.id)] || 0)
        : 0,
      totalChatCount: matchChatTotalById[String(m.id)] || 0,
      unreadMatchCount: matchUnreadById[String(m.id)] || 0,
    });
    return { mp, teamStats, mr, matchPrefs, status, isInProgress, winnerTeam, cardState };
  }, [
    matchPlayers,
    matchTeamStatsById,
    matchResults,
    getStatus,
    joinedMatchIds,
    user.id,
    busyId,
    joinRequests,
    isAdmin,
    adminCanAct,
    expandedAdminActions,
    matchChatOpenById,
    matchChatById,
    matchChatDraftById,
    matchChatLoadingById,
    matchChatSendingById,
    matchChatErrorById,
    matchChatUnreadById,
    matchChatTotalById,
    matchUnreadById,
  ]);

  // Din egen kamp: invitér spillere, til I er fire, og få besked på telefonen, når der sker noget.
  const renderDetailInvitePanel = (m, bundle) => {
    const { joined, isFull } = bundle.cardState;
    if (!joined || (bundle.status !== 'open' && bundle.status !== 'full')) return null;
    const missing = bundle.status === 'open' && !isFull;
    return (
      <>
        {missing ? (
          <Suspense fallback={null}>
            <MatchInviteNearbyLazy
              key={m.id}
              user={user}
              senderName={myDisplayName}
              match={m}
              takenIds={playersWithAccount(bundle.mp).map((p) => p.user_id)}
              showToast={showToast}
              onOpenPlayer={(p) => setViewPlayer(p)}
            />
          </Suspense>
        ) : null}
        <PushNudge userId={user.id} title={missing ? 'Få besked, når nogen melder sig' : 'Få besked, hvis kampen ændres'} />
      </>
    );
  };

  const buildMatchPrimaryAction = useCallback((m, bundle) => {
    const { cardState, mr, status } = bundle;
    const {
      left,
      joined,
      isClosed,
      isCreator,
      isFull,
      isPlayerInMatch,
      myRequest,
      busy,
    } = cardState;

    if (!isClosed && left > 0 && !joined) {
      return {
        label: "Tilmeld mig",
        onClick: () => setTeamSelectMatch(m.id),
        disabled: busy,
      };
    }
    if (isClosed && status === "open" && left > 0 && !joined && !isCreator) {
      if (!myRequest) {
        return {
          label: busyId === m.id + "-req" ? "Sender..." : "Anmod om tilmelding",
          onClick: () => void requestJoin(m.id),
          disabled: busyId === m.id + "-req",
        };
      }
      if (myRequest.status === "approved") {
        // Approve indsætter allerede spilleren — ingen separat "join efter godkendelse".
        return {
          label: "Godkendt — genindlæs",
          onClick: () => void loadData(),
          disabled: busy,
          variant: "secondary",
        };
      }
    }
    if (!isClosed && (status === "open" || status === "full") && isFull && !joined && !isCreator) {
      if (!myRequest) {
        return {
          label: busyId === m.id + "-req" ? "Sender..." : "Skriv på venteliste",
          onClick: () => void requestJoin(m.id),
          disabled: busyId === m.id + "-req",
        };
      }
      if (myRequest.status === "pending") {
        return {
          label: busyId === m.id + "-cancel-req" ? "Fjerner..." : "Forlad venteliste",
          onClick: () => void cancelJoinRequest(m.id, myRequest.id),
          disabled: busyId === m.id + "-cancel-req",
          variant: "secondary",
        };
      }
      if (myRequest.status === "approved") {
        return {
          label: "Godkendt — genindlæs",
          onClick: () => void loadData(),
          disabled: busy,
          variant: "secondary",
        };
      }
    }
    // Mangler der spillere, er det vigtigste at få delt linket. Er I fire, kan alle fire
    // starte kampen fra en time før (matchLifecycle.js, ejeren 22. dec. 2026).
    if ((isCreator || joined) && status === "open" && !isFull) {
      return {
        label: "Del kampen",
        onClick: () => void shareMatch(m),
        disabled: busy,
      };
    }
    const can = matchPlayerActions({ match: m, status, joined: isPlayerInMatch, isFull, hasResult: Boolean(mr) });
    if (can.start) {
      return {
        label: "Start kamp",
        onClick: () => void startMyMatch(m.id),
        disabled: busy,
      };
    }
    if (can.result) {
      return {
        label: "Indtast resultat",
        onClick: () => setResultMatch(m.id),
        disabled: busy,
      };
    }
    if (mr && !mr.confirmed && isPlayerInMatch) {
      if (canConfirmPadelMatchResult({ result: mr, players: bundle.mp, confirmedBy: user.id, isAdmin: adminCanAct }).ok) {
        return {
          label: "Bekræft resultat",
          onClick: () => setConfirmModalMatchId(m.id),
          disabled: busy,
        };
      }
    }
    return null;
  // Listen er komplet, men denne useCallback memoiserer reelt ikke: requestJoin,
  // cancelJoinRequest og shareMatch er almindelige funktioner, der genskabes hver
  // rendering. ESLint foreslaar at pakke dem i useCallback - det ville ikke hjaelpe,
  // for de afhaenger alle af `matches`, som skifter ved hver indlaesning. Til
  // gengaeld ville en overset afhaengighed give praecis den slags forAeldede
  // vaerdier som rettelsen ovenfor (adminCanAct) fjernede. Hoerer til opdelingen
  // af denne fil, ikke til en lap her.
  }, [busyId, cancelJoinRequest, adminCanAct, loadData, requestJoin, shareMatch, startMyMatch, user.id]);

  const renderJoinRequestsPanel = (m, bundle) => {
    const { isCreator, pendingRequests, isClosed, left } = bundle.cardState;
    const key = String(m.id);
    const loading = joinRequestsLoadingMatchId === key;

    if (!isCreator) return null;

    if (loading && pendingRequests.length === 0) {
      return (
        <div className="pm-kampe-v2-join-requests pm-kampe-v2-join-requests--loading">
          Henter anmodninger…
        </div>
      );
    }

    if (pendingRequests.length === 0) return null;

    const canApproveNow = isClosed || left > 0;

    return (
      <div className="pm-kampe-v2-join-requests">
        <div className="pm-kampe-v2-join-requests-title">
          {isClosed ? `🔒 Tilmeldingsanmodninger (${pendingRequests.length})` : `Venteliste (${pendingRequests.length})`}
        </div>
        {!canApproveNow ? (
          <p className="pm-kampe-v2-join-requests-hint">
            Kampen er fuld — godkend spillere når en plads bliver ledig.
          </p>
        ) : null}
        <div className="pm-kampe-v2-join-requests-list">
          {pendingRequests.map((req) => (
            <div key={req.id} className="pm-kampe-v2-join-request-row">
              <div className="pm-kampe-v2-join-request-user">
                <AvatarCircle
                  avatar={profilesById[String(req.user_id)]?.avatar || req.user_emoji || "🎾"}
                  name={profilesById[String(req.user_id)]?.full_name || req.user_name}
                  size={28}
                  emojiSize="13px"
                  style={{ background: theme.surfaceMuted, border: "1px solid " + theme.border, flexShrink: 0 }}
                />
                <span>{req.user_name || "Ukendt"}</span>
              </div>
              <div className="pm-kampe-v2-join-request-actions">
                <button
                  type="button"
                  onClick={() => approveJoinRequest(m.id, req.id, req.user_id, req.user_name, req.user_emoji)}
                  disabled={!canApproveNow || busyId === m.id + "-approve-" + req.id}
                  className="pm-kampe-v2-join-request-btn pm-kampe-v2-join-request-btn--approve"
                  title={!canApproveNow ? "Vent til en plads bliver ledig" : undefined}
                >
                  {busyId === m.id + "-approve-" + req.id ? "..." : <><Check size={14} strokeWidth={3} aria-hidden /> Godkend</>}
                </button>
                <button
                  type="button"
                  onClick={() => rejectJoinRequest(m.id, req.id, req.user_id, req.user_name)}
                  disabled={busyId === m.id + "-reject-" + req.id}
                  className="pm-kampe-v2-join-request-btn pm-kampe-v2-join-request-btn--reject"
                >
                  {busyId === m.id + "-reject-" + req.id ? "..." : <><X size={14} strokeWidth={3} aria-hidden /> Afvis</>}
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  };

  const handleRematch = (m) => {
    if (!m) return;
    const prefs = parseMatchLevelRange(m.level_range);
    // Selvskrevet bane (navn uden court_id) følger med som "Anden bane".
    const customName = !m.court_id ? cleanCustomCourtName(m.court_name) : '';
    const hasCustom = Boolean(customName) && customName.toLowerCase() !== 'padel';
    const booked = !!m.court_id || hasCustom;
    close2v2Detail();
    setKampeFormat('padel');
    setNewMatch((prev) => ({
      ...prev,
      court_id: m.court_id || (hasCustom ? CUSTOM_VENUE_OPTION.id : MATCH_VENUE_TBD),
      custom_court: hasCustom ? customName : '',
      court_booked: booked,
      level_min: prefs.min != null ? String(prefs.min) : '',
      level_max: prefs.max != null ? String(prefs.max) : '',
      description: m.court_name ? `Revanche · ${m.court_name}` : 'Revanche',
      match_type: 'open',
    }));
    setShowCreate(true);
  };

  const renderResultErrorControl = (m, bundle) => {
    const mr = bundle.mr;
    const isCreator = bundle.cardState.isCreator;
    const joined = bundle.cardState.joined;
    if (!mr) return null;
    const withinWindow = isWithinResultErrorReportWindow(completionMsFor2v2(m, mr));
    if (isCreator) {
      return (
        <ReportResultErrorButton
          sourceType="match_2v2"
          entityId={m.id}
          completedAtMs={completionMsFor2v2(m, mr)}
          isCreator={isCreator}
          entityLabel={`2v2 · ${formatMatchDateDa(m.date)}${m.court_name ? ` · ${m.court_name}` : ''}`}
        />
      );
    }
    if (joined && withinWindow) {
      return (
        <p style={{ fontSize: 12, color: theme.textLight, textAlign: 'center', margin: '4px 0', lineHeight: 1.45 }}>
          Er resultatet forkert? Kontakt opretteren, som kan rette det inden for tidsfristen.
        </p>
      );
    }
    return null;
  };

  const renderDetailManagePanel = (m, bundle) => {
    const { mp, mr, status } = bundle;
    const {
      joined,
      isCreator,
      busy,
      canUseMatchChat,
      canWriteMatchChat,
      needsAdminPinForMatchChat,
      chatOpen,
      chatMessages,
      chatDraft,
      chatLoading,
      chatSending,
      chatError,
      unreadChatCount,
      totalChatCount,
      adminActionsOpen,
      isPlayerInMatch,
    } = bundle.cardState;

    const playerCan = matchPlayerActions({
      match: m, status, joined: isPlayerInMatch, isFull: bundle.cardState.isFull, hasResult: Boolean(mr),
    });
    const showShareLink = status === "open" || status === "full" || status === "in_progress";
    const hasSecondaryLinks =
      showShareLink ||
      (joined && status !== "completed") ||
      (isCreator && status === "open" && mp.length === 3);
    const adminCanForceStart = adminCanAct && !isCreator && (status === "open" || status === "full");
    const adminCanForceReport = adminCanAct && !isCreator && !isPlayerInMatch && status === "in_progress" && !mr;
    const adminCanForceConfirm = adminCanAct && !isCreator && !isPlayerInMatch && mr && !mr.confirmed;
    const canDeleteMatch =
      (isCreator || adminCanAct) && status !== "completed" && status !== "in_progress";
    const kickablePlayers =
      (isCreator || adminCanAct) && (status === "open" || status === "full")
        ? playersWithAccount(mp).filter((p) => String(p.user_id) !== String(user.id))
        : [];
    const canKickPlayers = kickablePlayers.length > 0;
    const canEditThisMatch = canEditMatch({ isCreator, status });
    const needsAdminPinUnlock =
      isAdmin && !adminCanAct && !isCreator && status !== "completed" && status !== "in_progress";
    const needsAdminPinForPage = isAdmin && !adminCanAct && !isPlayerInMatch;
    const showToolsAccordion =
      canEditThisMatch || adminCanForceStart || adminCanForceReport || adminCanForceConfirm || canDeleteMatch || canKickPlayers;
    // Afsluttet kamp: fejlindberetning (samme flow som Americano/liga) og revanche.
    const completedActions = completedMatchActions({
      status,
      resultConfirmed: Boolean(mr?.confirmed),
      joined,
      isCreator,
    });
    const resultErrorControl = completedActions.canReportResultError
      ? renderResultErrorControl(m, bundle)
      : null;
    const canRematch = completedActions.canRematch;
    const showCompletedActions = Boolean(resultErrorControl) || canRematch;
    const hasManage =
      canUseMatchChat || needsAdminPinForPage || hasSecondaryLinks || showToolsAccordion || showCompletedActions;

    if (!hasManage) return null;

    return (
      <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
        {needsAdminPinForPage ? (
          <div className="pm-feedback-panel pm-feedback-panel--warning" style={{ fontSize: "12px", lineHeight: 1.45, padding: "10px 12px" }}>
            <div style={{ fontWeight: 700, marginBottom: "6px" }}>Admin-adgang påkrævet</div>
            <div style={{ marginBottom: "10px", color: theme.textMid }}>
              Du er ikke tilmeldt kampen. Bekræft din admin-kode for at læse chat og bruge admin-værktøjer.
            </div>
            <button
              type="button"
              onClick={() => openAdminPinGate({
                matchId: m.id,
                expandTools: showToolsAccordion || needsAdminPinUnlock,
                openChat: needsAdminPinForMatchChat,
              })}
              style={{ ...btn(true), width: "100%", justifyContent: "center", fontSize: "12px" }}
            >
              Indtast admin-PIN
            </button>
          </div>
        ) : null}
        {showCompletedActions ? (
          <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
            {canRematch ? (
              <button
                type="button"
                onClick={() => handleRematch(m)}
                style={{ ...btn(false), width: "100%", justifyContent: "center", fontSize: "13px" }}
              >
                <RotateCcw size={14} /> Spil igen
              </button>
            ) : null}
            {resultErrorControl}
          </div>
        ) : null}
        <MatchDetailActionCard
          canUseMatchChat={canUseMatchChat}
          chatOpen={chatOpen}
          onToggleChat={() => { void toggleMatchChat(m.id); }}
          unreadChatCount={unreadChatCount}
          totalChatCount={totalChatCount}
          chatPanel={chatOpen ? (
            <div className="pm-card-subpanel pm-match-chat-panel" style={{ marginBottom: 0 }}>
              {!canWriteMatchChat && isAdmin ? (
                <div className="pm-match-chat-empty" style={{ marginBottom: "8px" }}>
                  Admin-visning: Kun tilmeldte spillere kan skrive i chatten.
                </div>
              ) : null}
              <div
                className="pm-match-chat-list"
                ref={(node) => {
                  const key = String(m.id);
                  if (node) {
                    matchChatListRefs.current[key] = node;
                  } else {
                    delete matchChatListRefs.current[key];
                  }
                }}
              >
                {chatLoading ? (
                  <div className="pm-match-chat-empty">Henter beskeder...</div>
                ) : null}
                {!chatLoading && chatError ? (
                  <div className="pm-match-chat-empty">{chatError}</div>
                ) : null}
                {!chatLoading && !chatError && chatMessages.length === 0 ? (
                  <div className="pm-match-chat-empty">Ingen beskeder endnu. Skriv den første besked til kampen.</div>
                ) : null}
                {!chatLoading && !chatError && chatMessages.map((msg) => {
                  const mine = String(msg.sender_id) === String(user.id);
                  const displayName = (msg.sender_name || "Spiller").trim();
                  return (
                    <div key={msg.id} className={`pm-match-chat-row ${mine ? "pm-match-chat-row--mine" : ""}`}>
                      <div className={`pm-match-chat-bubble ${mine ? "pm-match-chat-bubble--mine" : ""}`}>
                        <div className="pm-match-chat-meta">
                          <span className="pm-match-chat-author">{mine ? "Dig" : displayName}</span>
                          <span>{formatChatClock(msg.created_at)}</span>
                        </div>
                        <div style={{ whiteSpace: "pre-wrap", wordBreak: "break-word" }}>{msg.content}</div>
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="pm-match-chat-composer">
                <input
                  value={chatDraft}
                  onChange={(e) => {
                    const next = e.target.value.slice(0, 1000);
                    setMatchChatDraftById((prev) => ({ ...prev, [m.id]: next }));
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      void submitMatchChat(m.id, canWriteMatchChat);
                    }
                  }}
                  placeholder={canWriteMatchChat ? "Skriv til holdet..." : "Kun tilmeldte kan skrive"}
                  className="pm-match-chat-input"
                  maxLength={1000}
                  disabled={!canWriteMatchChat || chatSending}
                />
                <button
                  type="button"
                  onClick={() => { void submitMatchChat(m.id, canWriteMatchChat); }}
                  disabled={!canWriteMatchChat || chatSending || !chatDraft.trim()}
                  style={{
                    ...btn(true),
                    justifyContent: "center",
                    minWidth: "92px",
                    padding: "8px 10px",
                    fontSize: "12px",
                    opacity: chatSending || !chatDraft.trim() ? 0.7 : 1,
                  }}
                >
                  <SendHorizontal size={13} />
                  {chatSending ? "Sender..." : "Send"}
                </button>
              </div>
            </div>
          ) : null}
          joined={joined}
          status={status}
          // Mangler der spillere, er "Del kampen" allerede hovedknappen.
          showShare={showShareLink && !(joined && status === "open" && !bundle.cardState.isFull)}
          onShare={() => void shareMatch(m)}
          onAddToCalendar={() => addMatchToCalendar(m)}
          // Er kampen begyndt, melder man ikke fra; man siger, at den ikke blev spillet.
          showLeave={joined && (status === "open" || status === "full") && !playerCan.notPlayed}
          onNotPlayed={playerCan.notPlayed ? () => { void markNotPlayed(m.id); } : null}
          onLeave={() => leaveMatch(m.id)}
          leaveLabel={isCreator ? "Forlad / overdrag" : "Afmeld mig"}
          leaveBusy={busy}
          extraAction={isCreator && status === "open" && mp.length === 3 ? (
            <button
              type="button"
              className="pm-kd-action-extra"
              onClick={() => toggleSeekingPlayer(m)}
              disabled={busyId === m.id + "-seek"}
            >
              <Zap size={12} />
              {busyId === m.id + "-seek" ? "Sender..." : m.seeking_player ? "Stop råb" : "Råb op for spiller"}
            </button>
          ) : null}
        />

        {showToolsAccordion ? (
          <div style={{ background: theme.warmBg, border: "1px solid " + `color-mix(in srgb, ${theme.warm} 33%, transparent)`, borderRadius: 'var(--pm-radius-sm)', overflow: "hidden" }}>
            <button
              type="button"
              aria-expanded={adminActionsOpen}
              onClick={() => setExpandedAdminActions((prev) => ({ ...prev, [m.id]: !prev[m.id] }))}
              style={{
                width: "100%",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                background: "transparent",
                border: "none",
                padding: "9px 14px",
                fontSize: "12px",
                fontWeight: 700,
                color: theme.warm,
                cursor: "pointer",
                fontFamily: "inherit",
              }}
            >
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                <Wrench size={13} aria-hidden />
                {isAdmin && !isCreator ? "Admin-værktøjer" : isAdmin ? "Opretter- og admin-værktøjer" : "Opretter-værktøjer"}
              </span>
              {adminActionsOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            </button>
            {adminActionsOpen ? (
              <div style={{ display: "flex", flexDirection: "column", gap: "8px", padding: "10px 12px 12px", borderTop: "1px solid " + `color-mix(in srgb, ${theme.warm} 20%, transparent)` }}>
                {canEditThisMatch ? (
                  <button
                    type="button"
                    onClick={() => setEditMatchTarget(m)}
                    style={{ ...btn(false), width: "100%", justifyContent: "center", fontSize: "13px" }}
                  >
                    <Pencil size={14} /> Ret bane, dato og tid
                  </button>
                ) : null}
                {canKickPlayers ? (
                  <div className="pm-kampe-v2-kick-players">
                    <div style={{ fontSize: "12px", fontWeight: 700, color: theme.textMid, marginBottom: "8px" }}>
                      Fjern spiller fra kampen
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                      {kickablePlayers.map((p) => {
                        const kickingBusy = busyId === m.id + "-kick-" + p.user_id;
                        const label = (p.user_name || "Ukendt").split(" ")[0];
                        return (
                          <button
                            key={p.user_id}
                            type="button"
                            onClick={() => { void kickPlayer(m.id, p.user_id, p.user_name); }}
                            disabled={kickingBusy}
                            style={{
                              ...btn(false),
                              width: "100%",
                              justifyContent: "center",
                              fontSize: "13px",
                              color: theme.red,
                              borderColor: `color-mix(in srgb, ${theme.red} 33%, transparent)`,
                            }}
                          >
                            <UserMinus size={14} />
                            {kickingBusy ? "Fjerner..." : `Smid ${label} ud`}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : null}
                {adminCanForceStart ? (
                  <button
                    type="button"
                    onClick={() => startMatch(m.id)}
                    disabled={busy}
                    style={{ ...btn(true), width: "100%", justifyContent: "center", fontSize: "13px", background: theme.warm, borderColor: theme.warm }}
                  >
                    ⚡ Gennemtving start (Admin)
                  </button>
                ) : null}
                {adminCanForceReport ? (
                  <button
                    type="button"
                    onClick={() => setResultMatch(m.id)}
                    disabled={busy}
                    style={{ ...btn(true), width: "100%", justifyContent: "center", fontSize: "13px", background: theme.warm, borderColor: theme.warm }}
                  >
                    Indtast resultat (admin)
                  </button>
                ) : null}
                {adminCanForceConfirm ? (
                  <div style={{ display: "flex", gap: "8px" }}>
                    {canConfirmPadelMatchResult({ result: mr, players: mp, confirmedBy: user.id, isAdmin: adminCanAct }).ok ? (
                      <button
                        type="button"
                        onClick={() => confirmResult(m.id)}
                        disabled={busy}
                        style={{ ...btn(true), flex: 1, justifyContent: "center", fontSize: "13px", background: theme.warm, borderColor: theme.warm }}
                      >
                        Bekræft (Admin)
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => rejectResult(m.id)}
                      disabled={busy}
                      style={{ ...btn(false), flex: 1, justifyContent: "center", fontSize: "13px", color: theme.warm, borderColor: `color-mix(in srgb, ${theme.warm} 33%, transparent)` }}
                    >
                      Slet (Admin)
                    </button>
                  </div>
                ) : null}
                {canDeleteMatch ? (
                  <button
                    type="button"
                    onClick={() => deleteMatch(m.id)}
                    disabled={busy}
                    style={{ ...btn(false), width: "100%", justifyContent: "center", fontSize: "13px", color: theme.red, borderColor: `color-mix(in srgb, ${theme.red} 33%, transparent)` }}
                  >
                    <Trash2 size={14} /> {isAdmin && adminCanAct && !isCreator ? "Slet kamp (Admin)" : "Slet kamp"}
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    );
  };

  // Kort-sidens top (H-designet): de åbne kampe som nåle på kortet og som ark under kortet.
  const kortItems = useMemo(() => {
    const todayYmd = DateTime.now().toISODate();
    const dayLabel = (ymd) => {
      const d = String(ymd || '').slice(0, 10);
      if (!d) return '';
      if (d === todayYmd) return 'i dag';
      const dt = DateTime.fromISO(d);
      if (!dt.isValid) return '';
      const diff = Math.round(dt.diff(DateTime.fromISO(todayYmd), 'days').days);
      if (diff === 1) return 'i morgen';
      return dt.setLocale('da').toFormat(diff > 1 && diff < 7 ? 'cccc' : 'd. LLL');
    };
    return openMatches.slice(0, 20).map((m) => {
      const players = matchPlayers[String(m.id)] || [];
      const max = Number(m.max_players) || 4;
      const mins = Number(m.duration) || 0;
      return {
        id: m.id,
        time: fmtClock(m.time) || '—',
        dayLabel: dayLabel(m.date),
        court: m.court_name || '',
        durationLabel: mins ? `${mins} min` : null,
        // level_range gemmes som "elo:833-900|booked:no"; vises som niveau (fx "2,5–3,0").
        levelLabel: (() => {
          const r = parseMatchLevelRange(m.level_range);
          if (r.min == null || r.max == null) return null;
          return formatMatchLevelRangeLabel(r.min, r.max)?.replace(/^Niveau /, '') || null;
        })(),
        left: Math.max(0, max - players.length),
        players: players.map((p) => p.user_name || ''),
        joined: players.some((p) => String(p.user_id) === myUidStr),
      };
    });
  }, [openMatches, matchPlayers, myUidStr]);

  // "Mine kampe" (H-designet): vises øverst på Kort, når man har valgt "Mine".
  const mineData = useMemo(() => {
    if (!isMine) return null;
    const todayYmd = DateTime.now().toISODate();
    const dayWord = (ymd, withPrep) => {
      const d = String(ymd || '').slice(0, 10);
      const dt = DateTime.fromISO(d);
      if (!d || !dt.isValid) return '';
      const diff = Math.round(dt.diff(DateTime.fromISO(todayYmd), 'days').days);
      if (diff === 0) return 'i dag';
      if (diff === 1) return 'i morgen';
      if (diff === -1) return 'i går';
      if (diff < 0 && diff > -7) return `i ${dt.setLocale('da').toFormat('cccc')}s`;
      if (diff > 1 && diff < 7) return withPrep ? `på ${dt.setLocale('da').toFormat('cccc')}` : dt.setLocale('da').toFormat('cccc');
      return dt.setLocale('da').toFormat('d. LLL');
    };
    const cap = (t) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t);
    const firstName = (n) => String(n || '').trim().split(/\s+/)[0] || '';
    const base = (m) => {
      const players = matchPlayers[String(m.id)] || [];
      const me = players.find((p) => String(p.user_id) === myUidStr);
      const partner = me ? players.find((p) => p !== me && p.team === me.team) : null;
      return { players, me, partner };
    };
    const upcoming = [...openMatches]
      .sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`))
      .map((m) => {
        const { players } = base(m);
        const max = Number(m.max_players) || 4;
        const dt = DateTime.fromISO(String(m.date || '').slice(0, 10));
        const diff = dt.isValid ? Math.round(dt.diff(DateTime.fromISO(todayYmd), 'days').days) : null;
        const mins = Number(m.duration) || 0;
        // Samme "kræver handling"-tekst som på listekortet (fx nye beskeder eller en anmodning).
        const { cardState } = getMatchCardBundle(m);
        return {
          id: m.id,
          kind: 'match',
          sortKey: `${String(m.date || '').slice(0, 10)} ${fmtClock(m.time) || ''}`,
          inLabel: diff == null ? '' : diff === 0 ? 'I dag' : diff === 1 ? 'I morgen' : diff > 1 ? `Om ${diff} dage` : '',
          whenLabel: `${cap(dayWord(m.date, false))} kl. ${fmtClock(m.time) || '—'}`,
          court: m.court_name || '',
          meta: mins ? `${mins} min` : '',
          left: Math.max(0, max - players.length),
          players: players.map((p) => p.user_name || ''),
          attention: cardState.attentionReason || null,
        };
      });
    // Kan kampen startes nu, står det øverst, så ingen skal lede efter knappen.
    const toStart = openMatches
      .filter((m) => {
        const { cardState, mr, status } = getMatchCardBundle(m);
        return matchPlayerActions({ match: m, status, joined: cardState.isPlayerInMatch, isFull: cardState.isFull, hasResult: Boolean(mr) }).start;
      })
      .map((m) => ({
        id: m.id,
        kind: 'start',
        title: `Start kampen kl. ${fmtClock(m.time) || ''}`.trim(),
        whenLabel: dayWord(m.date, true),
        meta: m.court_name || 'Alle fire kan trykke',
      }));
    // Kampe i gang eller spillet uden resultat: indtast resultat, bekræft modstandernes, eller vent.
    const needsResult = activeMatches
      .map((m) => {
        const { players, me, partner } = base(m);
        const { cardState, mr } = getMatchCardBundle(m);
        const kind = !mr
          ? 'enter'
          : cardState.needsResultConfirm
            ? 'confirm'
            : cardState.waitingForOpponentConfirm
              ? 'wait'
              : null;
        if (!kind) return null;
        const when = dayWord(m.date, true);
        const opponents = me ? players.filter((p) => p.team !== me.team).map((p) => firstName(p.user_name)).filter(Boolean) : [];
        return {
          id: m.id,
          kind,
          title: kind === 'enter'
            ? `Indtast resultatet fra ${when}`
            : kind === 'confirm'
              ? `Bekræft resultatet fra ${when}`
              : 'Resultatet venter på modstanderne',
          whenLabel: when,
          meta: [m.court_name, partner ? `med ${firstName(partner.user_name)}` : null, opponents.length ? `mod ${opponents.join(' og ')}` : null].filter(Boolean).join(' · '),
        };
      })
      .filter(Boolean)
      // Det, man selv skal gøre (lime), først; "venter på modstanderne" til sidst.
      .sort((a, b) => (a.kind === 'wait' ? 1 : 0) - (b.kind === 'wait' ? 1 : 0));
    const played = completedMatches.map((m) => {
      const { me, partner } = base(m);
      const mr = matchResults[m.id];
      const winner = mr?.confirmed && (mr.match_winner === 'team1' || mr.match_winner === 'team2') ? (mr.match_winner === 'team1' ? 1 : 2) : null;
      const myTeam = me ? Number(me.team) : null;
      let score = mr ? formatMatchResultScore(mr) : '—';
      // Vis scoren set fra ens eget hold (eget hold først).
      if (myTeam === 2) score = score.replace(/(\d+)-(\d+)/g, '$2-$1');
      const dt = DateTime.fromISO(String(m.date || '').slice(0, 10));
      const elo = eloChangesByMatchId[String(m.id)]?.[myUidStr];
      return {
        id: m.id,
        kind: 'match',
        sortKey: `${String(m.date || '').slice(0, 10)} ${fmtClock(m.time) || ''}`,
        result: winner && myTeam ? (winner === myTeam ? 'win' : 'loss') : 'none',
        score: score.replace(/-/g, '–').replace(/, /g, ' · '),
        meta: [partner ? `Med ${firstName(partner.user_name)}` : null, m.court_name, dt.isValid ? dt.setLocale('da').toFormat('d. LLL') : null].filter(Boolean).join(' · '),
        elo: elo != null && Number.isFinite(Number(elo)) ? Math.round(Number(elo)) : null,
      };
    });
    return { upcoming, needsResult: [...toStart, ...needsResult], played };
    // minuteTick: "Start kampen" skal komme frem, mens siden står åben.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isMine, openMatches, activeMatches, completedMatches, matchPlayers, matchResults, eloChangesByMatchId, myUidStr, getMatchCardBundle, minuteTick]);

  // Mine kampe for alle formater (ejeren 16. dec. 2026): dine turneringer og ligakampe
  // står sammen med 2v2-kampene, ligesom "Dine kommende" på Hjem.
  const [mineOther, setMineOther] = useState({ upcoming: [], played: [] });
  useEffect(() => {
    if (!tabActive || !isMine || !user?.id) return undefined;
    let cancelled = false;
    fetchMineOtherItems(user.id)
      .then((res) => { if (!cancelled) setMineOther(res); })
      .catch((err) => { console.warn('Mine kampe: turneringer og liga', err?.message || err); });
    return () => { cancelled = true; };
  }, [tabActive, isMine, user?.id]);
  const mineCombined = useMemo(() => {
    if (!mineData) return null;
    const upcoming = [...mineData.upcoming, ...mineOther.upcoming]
      .sort((a, b) => String(a.sortKey || '').localeCompare(String(b.sortKey || '')));
    const played = [...mineData.played, ...mineOther.played]
      .sort((a, b) => String(b.sortKey || '').localeCompare(String(a.sortKey || '')));
    return { upcoming, played, needsResult: mineData.needsResult };
  }, [mineData, mineOther]);
  const openMineItem = useCallback((id, item) => {
    if (item?.kind === 'americano') navigate(buildKampeAmericanoDetailPath(id));
    else if (item?.kind === 'liga') navigate(buildKampeLigaDetailPath(id));
    else open2v2Detail(id);
  }, [navigate, open2v2Detail]);

  const renderPadelListItem = useCallback((m) => {
    const bundle = getMatchCardBundle(m);
    const { cardState, matchPrefs, status, mr, winnerTeam } = bundle;
    const myEloChange =
      status === 'completed' && mr?.confirmed && cardState.joined
        ? eloChangesByMatchId[String(m.id)]?.[myUidStr] ?? null
        : null;
    const matchKey = String(m.id);
    return (
      <div
        key={m.id}
        ref={observeMatchCard}
        data-match-id={m.id}
        className={cardState.attentionCount ? 'pm-kampe-v2-list-item--attention' : undefined}
      >
        <KampeMatchListCard
          match={m}
          teamStats={bundle.teamStats}
          profilesById={profilesById}
          matchPrefs={matchPrefs}
          status={status}
          left={cardState.left}
          isFull={cardState.isFull}
          isClosed={cardState.isClosed}
          joined={cardState.joined}
          myRequest={cardState.myRequest}
          myEloChange={myEloChange}
          unreadCount={cardState.attentionCount}
          matchResult={mr}
          winnerTeam={winnerTeam}
          myTeam={cardState.myTeam}
          currentUserId={myUidStr}
          primaryAction={buildMatchPrimaryAction(m, bundle)}
          attentionReason={cardState.attentionReason}
          statusNote={cardState.statusNote}
          onClick={() => {
            if (matchUnreadByIdRef.current[matchKey]) {
              void markMatchNotifsRead(m.id);
            }
            open2v2Detail(m.id);
          }}
        />
      </div>
    );
  }, [
    eloChangesByMatchId,
    getMatchCardBundle,
    buildMatchPrimaryAction,
    markMatchNotifsRead,
    myUidStr,
    observeMatchCard,
    open2v2Detail,
    profilesById,
  ]);

  const toolbarFormatTabs = [
    {
      id: "padel",
      label: "2v2-kampe",
      // Intet tal, mens kampene hentes første gang (ellers står der kort "0").
      count: loadingMatches ? null : openMatches.length + activeMatches.length,
      unread: padelUnreadCounts.total,
    },
    { id: "americano", label: "Americano/Mexicano" },
    { id: "liga", label: "Liga" },
  ];
  const padelSubTabs = [
    { id: "open", label: <>Åbne<span className="pm-tab-count">{openMatches.length}</span></> },
    { id: "active", label: <>I gang<span className="pm-tab-count">{activeMatches.length}</span></> },
    { id: "completed", label: <>Spillede<span className="pm-tab-count">{completedMatches.length}</span></> },
  ];
  const currentPadelMatches =
    viewTab === "open" ? openMatches : viewTab === "active" ? activeMatches : completedMatches;
  // Antal aktive filtre paa Filter-knappen: soegning, "kun mine" og listefiltrene for det valgte format.
  // Ved 2v2 vises "Mine kampe" allerede som valgt knap over kortet, saa det taeller ikke med igen.
  const trimmedSearch = searchQuery.trim();
  const filterCount =
    (trimmedSearch ? 1 : 0)
    + (kampeListFilter.regionId ? 1 : 0)
    + (kampeFormat === "padel"
      ? (kampeListFilter.eloBandId ? 1 : 0)
        + (kampeListFilter.onlyOpen ? 1 : 0)
        + (kampeListFilter.onlyBooked ? 1 : 0)
        + (Array.isArray(kampeListFilter.facilities) ? kampeListFilter.facilities.length : 0)
      : 0);
  const activeFilterChips = useMemo(() => {
    const chips = [];
    if (trimmedSearch) {
      chips.push({
        id: "search",
        label: `“${trimmedSearch.length > 18 ? `${trimmedSearch.slice(0, 17)}…` : trimmedSearch}” ×`,
        ariaLabel: `Fjern søgningen ${trimmedSearch}`,
        onClick: () => setSearchQuery(""),
      });
    }
    if (kampeListFilter.regionId) {
      chips.push({
        id: "region",
        label: `${getKampeListRegionLabel(kampeListFilter.regionId)} ×`,
        onClick: () => onListFilterChange({ ...kampeListFilter, regionId: "" }),
      });
    }
    if (kampeListFilter.eloBandId && kampeFormat === "padel") {
      chips.push({
        id: "elo",
        label: `Niveau ${getKampeListLevelBandLabel(kampeListFilter.eloBandId, myLevel)} ×`,
        onClick: () => onListFilterChange({ ...kampeListFilter, eloBandId: "" }),
      });
    }
    if (kampeFormat === "padel" && Array.isArray(kampeListFilter.facilities)) {
      kampeListFilter.facilities.forEach((key) => {
        chips.push({
          id: `fac-${key}`,
          label: `${facilityLabel(key)} ×`,
          onClick: () => onListFilterChange({
            ...kampeListFilter,
            facilities: kampeListFilter.facilities.filter((f) => f !== key),
          }),
        });
      });
    }
    // "Søger kamp ×" er fjernet: krydset lignede, at man fjernede et filter, men det åbnede
    // filtret. "Besked om nye kampe" står i indstillingerne for notifikationer (ejeren 16. dec. 2026).
    return chips;
  }, [kampeFormat, kampeListFilter, myLevel, onListFilterChange, trimmedSearch]);
  // Kortet kan kun vises, når der er åbne kampe at sætte på det, eller vi kender spillerens by.
  // Ellers vises listen direkte, så man altid kan se kampene.
  const padelMapAvailable =
    loadingMatches || kortItems.length > 0 || (user?.latitude != null && user?.longitude != null);
  const showPadelList = !isMine && (padelListMode || !padelMapAvailable);
  const showCreatePanel =
    (kampeFormat === "padel" && showCreate) ||
    (kampeFormat === "americano" && showAmericanoCreate) ||
    (kampeFormat === "liga" && showLigaCreate);
  // "Mine kampe" er én liste for alle formater, så formatfanerne og filteret skjules imens.
  const showUnifiedMine = isMine && !isOnKampeDetailPage && !showCreatePanel;

  useEffect(() => {
    onCreatePanelChange?.(showCreatePanel);
    return () => onCreatePanelChange?.(false);
  }, [showCreatePanel, onCreatePanelChange]);

  const toolbarCreateLabel =
    kampeFormat === "padel"
      ? "Opret kamp"
      : kampeFormat === "americano"
        ? "Opret Americano/Mexicano"
        : "Opret liga";
  const createHeaderTitle = toolbarCreateLabel;
  const handleCreateBack = () => {
    if (kampeFormat === "padel") setShowCreate(false);
    else if (kampeFormat === "americano") setShowAmericanoCreate(false);
    else if (kampeFormat === "liga") setShowLigaCreate(false);
  };
  const createHeaderInfo =
    kampeFormat === "padel"
      ? () => showToast("Opret en 2v2-kamp i 3 trin: bane & tid, pris & kamptype, bekræft.")
      : kampeFormat === "americano"
        ? () => showToast("Americano/Mexicano: alle spiller med skiftende makkere. Vælg format, antal spillere og baner.")
        : () => showToast("Opret en liga med divisioner, kampsystem og point. Hold kan tilmelde sig efter oprettelse.");
  const detailMatch = detailMatchId
    ? ([...openMatches, ...activeMatches, ...completedMatches].find((m) => String(m.id) === String(detailMatchId))
        // Fald tilbage til matches-listen for deeplink (?focus=), men aldrig aflyste kampe.
        || matches.find((m) => {
          if (String(m.id) !== String(detailMatchId)) return false;
          return getStatus(m) !== "cancelled";
        }))
    : null;
  const detailBundle = detailMatch ? getMatchCardBundle(detailMatch) : null;
  const detailCanAddGuest = detailBundle
    ? canAddGuest({
        status: detailBundle.status,
        joined: detailBundle.cardState.joined,
        left: detailBundle.cardState.left,
        isClosed: detailBundle.cardState.isClosed,
        isCreator: detailBundle.cardState.isCreator,
        isAdmin: adminCanAct,
      })
    : false;

  return (
    <div className="pm-kampe-v4-root">
      {showCreatePanel ? (
        <KampeCreateHeader
          title={createHeaderTitle}
          onBack={handleCreateBack}
          onInfo={createHeaderInfo}
        />
      ) : !isOnKampeDetailPage ? (
        <>
          <KampeRedesignToolbar
            formatTabs={toolbarFormatTabs}
            format={kampeFormat}
            onFormatChange={(nextFormat) => {
              setKampeFormat(nextFormat);
              setPadelHelpOpen(false);
              setShowCreate(false);
              setShowAmericanoCreate(false);
              setShowLigaCreate(false);
              setFilterSheetOpen(false);
              if (isOnKampeDetailPage) navigate(buildKampeListPath(nextFormat));
            }}
            onFilterOpen={showUnifiedMine ? undefined : () => setFilterSheetOpen(true)}
            hideFormats={showUnifiedMine}
            filterCount={filterCount}
            filterChips={activeFilterChips}
            onCourts={() => navigate("/dashboard/baner")}
            scopeSwitch={(
              // Samme knap på 2v2, Americano og Liga: "Mine kampe" viser alt, du skal spille.
              <div className="pm-kort-scope pm-kort-scope--inline" role="group" aria-label="Hvilke kampe">
                <button type="button" aria-pressed={!isMine} onClick={() => onScopeChange('alle')}>Alle kampe</button>
                <button type="button" aria-pressed={isMine} onClick={() => onScopeChange('mine')}>Mine kampe</button>
              </div>
            )}
          />

          {showUnifiedMine && mineCombined ? (
            <Suspense fallback={null}>
              <MineKampeLazy
                upcoming={mineCombined.upcoming}
                played={mineCombined.played}
                needsResult={mineCombined.needsResult}
                initialView={viewTab === 'completed' ? 'spillede' : 'kommende'}
                onViewChange={(v) => onViewTabChange(v === 'spillede' ? 'completed' : 'open')}
                onOpen={openMineItem}
                onCreate={openQuickMatch}
              />
            </Suspense>
          ) : null}

          {kampeFormat === 'padel' && !isMine && !showPadelList && (
            // Computer: kortet til venstre og kampene og "Opret kamp" til højre.
            <div className="pm-kampe-split">
              {/* Kort-siden (H-designet): er der åbne kampe, vises de som nåle med klokkeslæt og et ark
                  under kortet. Er der ingen, vises kortet over baner i nærheden i stedet.
                  "Vis liste" skifter til hele listen (uden kortet), så ingen kamp står to gange. */}
              {loadingMatches ? (
                /* Mens kampene hentes: en rolig pladsholder i stedet for kortet over baner, som
                   ellers blinkede frem et øjeblik, før kampene kom (ejeren 17. nov. 2026). */
                <div className="pm-kort-over pm-kort-loading" aria-busy="true" aria-label="Henter kampe">
                  <div className="pm-kort-over-map"><div className="pm-kort-over-stage" /></div>
                  <div className="pm-kort-sheet">
                    <div className="pm-kort-sheet-head"><h2>Henter kampe…</h2></div>
                    <div className="pm-kort-loading-card" />
                  </div>
                </div>
              ) : kortItems.length > 0 ? (
                <Suspense fallback={<div className="pm-kort-over pm-kort-loading"><div className="pm-kort-over-map"><div className="pm-kort-over-stage" /></div></div>}>
                  <KortOverviewLazy
                    me={user}
                    matches={kortItems}
                    onOpen={(id) => open2v2Detail(id)}
                    onShowList={() => {
                      onViewTabChange('open');
                      setPadelListMode(true);
                    }}
                  />
                </Suspense>
              ) : user?.latitude != null && user?.longitude != null ? (
                <Suspense fallback={null}>
                  <div className="pm-kort-map">
                    <KortNearbyMapLazy
                      user={user}
                      onSeeMatches={() => {
                        onViewTabChange('open');
                        setPadelListMode(true);
                      }}
                      onCreateMatch={openQuickMatch}
                      onFindCourt={(v) => navigate(`/dashboard/baner?venue=${encodeURIComponent(v.id)}`)}
                      onSeeAllCourts={() => navigate('/dashboard/baner')}
                    />
                  </div>
                </Suspense>
              ) : null}
              {/* Samme "Opret kamp" som på Hjem: dag + tidsrum → en åben kamp, og spillere på samme niveau får besked. */}
              <PlayIntentPanel
                user={user}
                showToast={showToast}
                onMatchCreated={() => void loadData()}
                style={{ margin: '0 0 12px' }}
              />
              {/* "Besked om nye kampe" bor i indstillingerne for notifikationer (ejeren 16. dec.
                  2026): "Opret kamp" er handlingen her, og beskeder er en indstilling. */}
            </div>
          )}
        </>
      ) : null}

      <KampeFilterSheet
        open={filterSheetOpen}
        onClose={() => setFilterSheetOpen(false)}
        listFilter={kampeListFilter}
        onListFilterChange={onListFilterChange}
        myLevel={myLevel}
        format={kampeFormat}
        resultCount={
          kampeFormat === "padel"
            ? currentPadelMatches.length
            : kampeFormat === "americano"
              ? americanoFilteredCount
              : ligaFilteredCount
        }
        showRegionFilter
        showEloFilter={kampeFormat === "padel"}
        facilityOptions={availableFacilities}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        searchPlaceholder={searchPlaceholder}
      />

      {detailMatchId && !detailMatch ? (
        detailFetchStatus === 'missing' ? (
          <div className="pm-state-card pm-state-card--error" style={{ marginBottom: "14px" }}>
            <div className="pm-state-icon" aria-hidden="true"><AlertTriangle size={24} /></div>
            <div className="pm-state-title">Kampen blev ikke fundet</div>
            <div className="pm-state-copy">Den kan være aflyst, eller du har ikke adgang til den længere.</div>
            <div className="pm-state-actions">
              <button type="button" onClick={close2v2DetailToOrigin} style={{ ...btn(true), fontSize: "13px" }}>
                Tilbage
              </button>
            </div>
          </div>
        ) : detailFetchStatus === 'error' ? (
          <div className="pm-state-card pm-state-card--error" style={{ marginBottom: "14px" }}>
            <div className="pm-state-icon" aria-hidden="true"><AlertTriangle size={24} /></div>
            <div className="pm-state-title">Kampen kunne ikke indlæses</div>
            <div className="pm-state-copy">Tjek din forbindelse og prøv igen.</div>
            <div className="pm-state-actions" style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <button type="button" onClick={() => setDetailHydrateNonce((n) => n + 1)} style={{ ...btn(true), fontSize: "13px" }}>
                Prøv igen
              </button>
              <button type="button" onClick={close2v2DetailToOrigin} style={{ ...btn(false), fontSize: "13px" }}>
                Tilbage
              </button>
            </div>
          </div>
        ) : (
          <div className="pm-state-card pm-state-card--loading" style={{ marginBottom: "14px" }}>
            <div className="pm-spinner pm-state-spinner" />
            <div className="pm-state-title">Indlæser kamp…</div>
          </div>
        )
      ) : null}

      {detailMatch && detailBundle ? (
        <KampeMatchDetailSheet
          open
          me={user}
          onClose={close2v2DetailToOrigin}
          presentation="page"
          match={detailMatch}
          profilesById={profilesById}
          matchPrefs={detailBundle.matchPrefs}
          statusLabel={detailBundle.cardState.statusLabel}
          status={detailBundle.status}
          isClosed={detailBundle.cardState.isClosed}
          left={detailBundle.cardState.left}
          isFull={detailBundle.cardState.isFull}
          teamStats={detailBundle.teamStats}
          winnerTeam={detailBundle.winnerTeam}
          matchResult={detailBundle.mr}
          myEloChange={
            detailBundle.mr?.confirmed && detailBundle.cardState.joined
              ? eloChangesByMatchId[String(detailMatch.id)]?.[myUidStr] ?? null
              : null
          }
          myTeam={detailBundle.cardState.myTeam}
          description={detailMatch.description}
          primaryAction={buildMatchPrimaryAction(detailMatch, detailBundle)}
          nextStepNote={matchNextStepNote({
            match: detailMatch,
            hasResult: Boolean(detailBundle.mr),
            status: detailBundle.status,
            joined: detailBundle.cardState.joined,
            left: detailBundle.cardState.left,
            isFull: detailBundle.cardState.isFull,
            canAddGuest: detailCanAddGuest,
          })}
          onAddGuest={detailCanAddGuest ? () => setGuestMatchId(detailMatch.id) : null}
          onRemoveGuest={(player) => { void removeGuest(detailMatch.id, player); }}
          joinRequestsPanel={renderJoinRequestsPanel(detailMatch, detailBundle)}
          unreadCount={detailBundle.cardState.attentionCount}
          joined={detailBundle.cardState.joined}
          matchId={detailMatch.id}
          busyId={busyId}
          isCreator={detailBundle.cardState.isCreator}
          isAdmin={adminCanAct}
          currentUserId={user.id}
          onSwitchTeam={switchTeam}
          onSwitchPlayerTeam={switchPlayerTeam}
          onClaimCourtSide={claimCourtSide}
          onSetCourtSide={setPlayerCourtSide}
          onKickPlayer={kickPlayer}
          onProfileClick={(prof) => setViewPlayer(prof)}
          onJoin={
            !detailBundle.cardState.isClosed && !detailBundle.cardState.joined && detailBundle.cardState.left > 0
              ? () => setTeamSelectMatch(detailMatch.id)
              : null
          }
          invitePanel={renderDetailInvitePanel(detailMatch, detailBundle)}
          managePanel={renderDetailManagePanel(detailMatch, detailBundle)}
        />
      ) : null}

      {kampeFormat === "liga" && !showUnifiedMine && (
        <Suspense
          fallback={
            <div className="pm-state-card pm-state-card--loading" style={{ marginBottom: "14px" }}>
              <div className="pm-spinner pm-state-spinner" />
              <div className="pm-state-title">Indlæser liga…</div>
            </div>
          }
        >
          <LigaTabLazyEmbed
            user={user}
            showToast={showToast}
            createOpen={showLigaCreate}
            onCreateOpenChange={setShowLigaCreate}
            embedInKampe
            tabActive={tabActive && kampeFormat === "liga"}
            scope="alle"
            onScopeChange={onScopeChange}
            searchQuery={searchQuery}
            onSearchQueryChange={setSearchQuery}
            listRegionFilter={kampeListFilter.regionId}
            onFilteredCountChange={setLigaFilteredCount}
          />
        </Suspense>
      )}

      {kampeFormat === "liga" ? null : (
      <>
      {kampeFormat === "padel" && loadingMatches && matches.length === 0 && !detailMatchId && !showCreate && (isMine || showPadelList) && (
        <div className="pm-state-card pm-state-card--loading" style={{ marginBottom: "14px" }}>
          <div className="pm-spinner pm-state-spinner" />
          <div className="pm-state-title">Indlæser kampe…</div>
          <div className="pm-state-copy">Vi henter de nyeste 2v2-kampe.</div>
        </div>
      )}

      {kampeFormat === "padel" && !loadingMatches && loadError && (
        <div className="pm-state-card pm-state-card--error" style={{ marginBottom: "14px" }}>
          <div className="pm-state-icon" aria-hidden="true"><AlertTriangle size={24} /></div>
          <div className="pm-state-title">Kunne ikke hente kampe</div>
          <div className="pm-state-copy">{loadError}</div>
          <div className="pm-state-actions">
            <button type="button" onClick={() => void loadData()} style={{ ...btn(true), fontSize: "13px" }}>
              Prøv igen
            </button>
          </div>
        </div>
      )}

      {kampeFormat === "americano" && !showUnifiedMine && (
        <Suspense fallback={
          <div className="pm-state-card pm-state-card--loading">
            <div className="pm-spinner pm-state-spinner" />
            <div className="pm-state-title">Indlæser Americano/Mexicano…</div>
            <div className="pm-state-copy">Vi henter Americano/Mexicano og deltagere.</div>
          </div>
        }>
        <AmericanoTab
          profile={user}
          showToast={showToast}
          embedInKampe
          tabActive={tabActive && kampeFormat === "americano"}
          createOpen={showAmericanoCreate}
          onCreateOpenChange={setShowAmericanoCreate}
            scope="alle"
            onScopeChange={onScopeChange}
            searchQuery={searchQuery}
            listRegionFilter={kampeListFilter.regionId}
            onFilteredCountChange={setAmericanoFilteredCount}
          initialSubTab={(() => {
            const s = readKampeSessionPrefs(user.id);
            if (s?.americanoView === "open" || s?.americanoView === "playing" || s?.americanoView === "completed") {
              return s.americanoView;
            }
            return undefined;
          })()}
          onAmericanoSubTabChange={persistAmericanoSubTab}
        />
        </Suspense>
      )}

      {kampeFormat === "padel" && !detailMatchId && !loadError && (!loadingMatches || matches.length > 0 || showCreate) && (
      <>
      {showCreate ? (
        <CreateMatchForm
          newMatch={newMatch}
          setNewMatch={setNewMatch}
          creating={creating}
          createMatch={createMatch}
          venueOptions={venueOptions}
          createVenueOptions={createVenueOptions}
          matchTypeTabs={matchTypeTabs}
          defaultLevelElo={defaultMatchLevelEloRange(user)}
          padelCreateFieldError={padelCreateFieldError}
          setPadelCreateFieldError={setPadelCreateFieldError}
          setShowCreate={setShowCreate}
          padelCreateFormRef={padelCreateFormRef}
          padelCreateDateFieldRef={padelCreateDateFieldRef}
          padelCreateTimeFieldRef={padelCreateTimeFieldRef}
          padelCreateVenueFieldRef={padelCreateVenueFieldRef}
          padelCreateDurationFieldRef={padelCreateDurationFieldRef}
        />
      ) : showPadelList ? (
        <>
          {/* Hele listen. Kortet er skjult imens, så kampene ikke står to gange. */}
          {padelMapAvailable ? (
            <div className="pm-listhead">
              <button type="button" className="pm-listhead-back" onClick={() => setPadelListMode(false)}>
                <MapIcon size={16} strokeWidth={2.2} aria-hidden />
                <span>Vis kort</span>
              </button>
            </div>
          ) : null}
          <PillTabs
            tabs={padelSubTabs}
            value={viewTab}
            onChange={onViewTabChange}
            ariaLabel="2v2 kampstatus"
            style={{ marginBottom: 16 }}
          />

          <div className="pm-kampe-v2-list">
            {viewTab === "open" && openMatches.map((m) => renderPadelListItem(m))}
            {viewTab === "active" && activeMatches.map((m) => renderPadelListItem(m))}
            {viewTab === "completed" && completedMatches.slice(0, completedLimit).map((m) => renderPadelListItem(m))}
            {viewTab === "completed" && completedMatches.length > completedLimit && (
              <button
                onClick={() => setCompletedLimit(n => n + 5)}
                style={{ ...btn(false), width: "100%", justifyContent: "center", fontSize: "13px", color: theme.textMid }}
              >
                Indlæs flere ({completedMatches.length - completedLimit} tilbage)
              </button>
            )}

            {viewTab === "open" && openMatches.length === 0 && (
              <div className="pm-state-card pm-state-card--empty" style={{ padding: '40px 24px 32px' }}>
                <div style={{ width: 64, height: 64, borderRadius: '50%', background: 'var(--pm-accent-bg)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 18px', color: 'var(--pm-accent)' }}>
                  <svg style={{ width: 32, height: 32 }} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 3a14 14 0 0 0 0 18M3.5 9h17M3.5 15h17"/></svg>
                </div>
                <div className="pm-state-title" style={{ fontSize: '16px', marginBottom: '8px' }}>Ingen åbne kampe i dit område</div>
                <div className="pm-state-copy" style={{ marginBottom: '20px', maxWidth: 280, margin: '0 auto 20px' }}>
                  Opret den første kamp i dit område — og del linket i Messenger, når du mangler spillere.
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: '0 8px' }}>
                  <button type="button" onClick={() => setShowCreate(true)} style={{ ...btn(true), justifyContent: 'center', fontSize: '14px', padding: '12px' }}>
                    Opret den første kamp
                  </button>
                  <button type="button" onClick={() => setFilterSheetOpen(true)} style={{ ...btn(false), justifyContent: 'center', fontSize: '14px', padding: '12px', color: 'var(--pm-accent)', borderColor: 'var(--pm-border)' }}>
                    Justér filtre
                  </button>
                </div>
              </div>
            )}
            {viewTab === "active" && activeMatches.length === 0 && (
              <div className="pm-state-card pm-state-card--empty">
                <EmptyStateIcon icon={Users} />
                <div className="pm-state-title">Ingen aktive kampe</div>
                <div className="pm-state-copy">Tilmeld dig en åben kamp for at komme i gang.</div>
                <button
                  type="button"
                  onClick={() => onViewTabChange("open")}
                  style={{ ...btn(true), justifyContent: "center", fontSize: "14px", padding: "12px 20px", marginTop: 14 }}
                >
                  Se åbne kampe
                </button>
              </div>
            )}
            {viewTab === "completed" && completedMatches.length === 0 && (
              <div className="pm-state-card pm-state-card--empty">
                <EmptyStateIcon icon={BarChart3} />
                <div className="pm-state-title">Ingen afsluttede kampe endnu</div>
                <div className="pm-state-copy">Spil din første kamp og se dit resultat her.</div>
                <button
                  type="button"
                  onClick={() => onViewTabChange("open")}
                  style={{ ...btn(true), justifyContent: "center", fontSize: "14px", padding: "12px 20px", marginTop: 14 }}
                >
                  Se åbne kampe
                </button>
              </div>
            )}
          </div>

          {/* Forklaringen står under listen, så kampene kommer først. */}
          <div className="pm-help-box" style={{ marginTop: 16 }}>
            <button
              className="pm-hit-44"
              type="button"
              onClick={() => setPadelHelpOpen((v) => !v)}
              aria-expanded={padelHelpOpen}
              style={{
                width: "100%",
                border: "none",
                background: "transparent",
                padding: 0,
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
                textAlign: "left",
              }}
            >
              <span className="pm-help-box-title">Sådan fungerer 2v2-kampe</span>
              <span className="pm-help-box-chevron">
                {padelHelpOpen ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
              </span>
            </button>
            {padelHelpOpen ? (
              <div className="pm-help-box-content" style={{ marginTop: 8 }}>
                {PADEL_RULE_SUMMARY.map((item) => (
                  <div key={item.icon} className="pm-help-box-item">
                    <span style={{ flexShrink: 0 }}>{item.icon}</span>
                    <span>{item.text}</span>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        </>
      ) : null}

      </>
      )}
      </>
      )}

      {/* Modals uden for liste/detail-gate — skal kunne åbne fra kampdetalje-siden */}
      {teamSelectMatch && (
        <TeamSelectModal
          matchPlayers={matchPlayers[teamSelectMatch] || []}
          onSelect={(teamNum, courtSide) => joinMatchWithTeam(teamSelectMatch, teamNum, courtSide)}
          onClose={() => setTeamSelectMatch(null)}
        />
      )}

      {guestMatchId ? (
        <AddGuestModal
          players={matchPlayers[guestMatchId] || []}
          myTeam={matchPlayerTeam((matchPlayers[guestMatchId] || []).find((p) => String(p.user_id) === myUidStr))}
          saving={busyId === guestMatchId + '-guest'}
          onSave={(name, team) => addGuest(guestMatchId, name, team)}
          onClose={() => setGuestMatchId(null)}
        />
      ) : null}

      {resultMatch && kampeFormat === "padel" && (() => {
        const matchObj = matches.find((m) => m.id === resultMatch);
        const mp = matchPlayers[resultMatch] || [];
        const t1 = mp.filter(p => matchPlayerTeam(p) === 1);
        const t2 = mp.filter(p => matchPlayerTeam(p) === 2);
        const t1Names = t1.map(p => (p.user_name || "?").split(" ")[0]).join(" & ") || "Hold 1";
        const t2Names = t2.map(p => (p.user_name || "?").split(" ")[0]).join(" & ") || "Hold 2";
        return (
          <ResultModal
            team1Names={t1Names}
            team2Names={t2Names}
            match={matchObj}
            guestMatch={hasGuest(mp)}
            onSubmit={(result) => submitResult(resultMatch, result)}
            onClose={() => setResultMatch(null)}
          />
        );
      })()}

      {confirmModalMatchId && (() => {
        const matchObj = matches.find((m) => m.id === confirmModalMatchId);
        const mr = matchResults[confirmModalMatchId];
        const mp = matchPlayers[confirmModalMatchId] || [];
        const t1 = mp.filter(p => matchPlayerTeam(p) === 1);
        const t2 = mp.filter(p => matchPlayerTeam(p) === 2);
        const t1Names = t1.map(p => (p.user_name || "?").split(" ")[0]).join(" & ") || "Hold 1";
        const t2Names = t2.map(p => (p.user_name || "?").split(" ")[0]).join(" & ") || "Hold 2";
        const submitter = mr?.submitted_by ? profilesById[String(mr.submitted_by)] : null;
        const submitterName = submitter?.name?.split(" ")[0] || null;
        return (
          <ConfirmResultModal
            open
            onClose={() => setConfirmModalMatchId(null)}
            matchResult={mr}
            match={matchObj}
            team1Names={t1Names}
            team2Names={t2Names}
            submitterName={submitterName}
            busy={busyId === confirmModalMatchId}
            onConfirm={() => { void confirmResult(confirmModalMatchId).then(() => setConfirmModalMatchId(null)); }}
            onReject={() => { void rejectResult(confirmModalMatchId).then(() => setConfirmModalMatchId(null)); }}
          />
        );
      })()}

      {viewPlayer && (
        <PlayerProfileModal
          player={viewPlayer}
          onClose={() => setViewPlayer(null)}
          onMessage={() => {
            openPlayerChat(navigate, viewPlayer);
          }}
        />
      )}

      {adminPinGateOpen ? (
        <AdminPinGate
          userId={user?.id}
          showToast={showToast}
          onUnlocked={handleAdminPinUnlocked}
          onCancel={() => {
            adminPinPendingChatMatchIdRef.current = null;
            adminPinPendingExpandMatchIdRef.current = null;
            setAdminPinGateOpen(false);
          }}
        />
      ) : null}

      {editMatchTarget ? (
        <EditMatchModal
          match={editMatchTarget}
          venueOptions={venueOptions}
          saving={savingMatchEdit}
          onSave={(patch) => { void saveMatchEdit(editMatchTarget, patch); }}
          onClose={() => setEditMatchTarget(null)}
        />
      ) : null}

      {/* Kamp oprettet kvittering */}
      {createdMatchReceipt && (
        <CreatedMatchReceipt
          match={createdMatchReceipt}
          user={user}
          showToast={showToast}
          onShare={shareMatch}
          onAddToCalendar={addMatchToCalendar}
          onClose={() => { setCreatedMatchReceipt(null); setViewTab('open'); }}
        />
      )}
    </div>
  );
}

