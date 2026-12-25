import { Fragment, useState, useEffect, useMemo, useCallback, useRef, Suspense } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { fetchMakkerePlayerProfiles, fetchMakkerePlayerProfileById } from '../lib/profileQueries';
import { fetchDmHiddenUserIds } from '../lib/userModeration';
import { theme, btn, inputStyle } from '../lib/platformTheme';
import { REGIONS, PLAY_STYLES, INTENTS, COURT_SIDES } from '../lib/platformConstants';
import { isSeekingActiveProfile } from '../lib/seekingFeedTtl';
import { eloOf } from '../lib/matchDisplayUtils';
import { Search, SlidersHorizontal, ChevronLeft, ChevronRight, Map as MapIcon, Star, UserPlus } from 'lucide-react';
// Rækkerne (.pm-makker-row) bruges også uden kort, så stilen hentes her og ikke kun med kortet.
import '../styles/makker-map.css';
// De valgte filtre står som på Kampe (.pm-kl-chip).
import '../styles/kampe-liste.css';
import { canonicalAppRegion } from '../lib/appRegions';
import { makkerSheetTitle, sameLevelFirst } from '../lib/makkerLevelSplit';
import { ScreenHeader } from '../components/ScreenHeader';
import { ScreenSkeleton } from '../components/ScreenSkeleton';
import { EmptyState, ErrorState } from '../components/ScreenState';
import { preloadable } from '../lib/preloadable';
import { isScreenLoaded, markScreenLoaded, useScreenState } from '../lib/screenCache';

import { formatPlaytomicLevel, formatPlaytomicLevelRange, levelRangeForWindow } from '../lib/padelLevelUtils';
import { countLabel } from '../lib/danishCount';
import { filterRowIsOn, filterRowText } from '../lib/filterRows';
import { FilterSheet } from '../components/FilterSheet';
import { PlayerProfileModal } from './PlayerProfileModal';
import { InviteToMatchModal } from './InviteToMatchModal';
import { AvatarCircle } from '../components/AvatarCircle';
import { supabase } from '../lib/supabase';
import { getMatchSuggestionsWithMeta, matchReason, rankMakkerSearchResults } from '../lib/matchmakingUtils';
import {
  getMatchmakingSignalMaps,
  getPendingInviteChecks,
  markInvitesAccepted,
  recordInviteSent,
  recordSuggestionExposure,
} from '../lib/matchmakingTelemetry';
import { seekingActivityLabelDisplay } from '../lib/seekingActivityLabel';
import { ActiveSeekingPanel } from '../components/ActiveSeekingPanel';
import { FILTER_RETURN_MAKKERE } from '../lib/filterReturnNavigation';
import {
  loadFavoritesForUser,
  readLocalFavoritesSet,
  setFavoriteForUser,
  writeLocalFavoritesSet,
} from '../lib/userFavorites';
import { formatProfileLocationLine, distanceBetweenProfiles } from '../lib/profileLocationLabel.js';
import { formatApproxKm } from '../lib/geoDistance.js';
import { loadInviteMatchOptions } from '../lib/inviteMatchOptions';
import { openPlayerChat, prefetchBeskedTabChunk } from '../lib/playerChat';
import { shareInviteFriendToApp, shareResultToastMessage } from '../lib/shareUtils';

const NO_FILTER = { region: '', level: '', side: '', style: '', intent: '', seeking: false };
const REGION_ROWS = [{ value: '', label: 'Hele landet' }, ...REGIONS.map((r) => ({ value: r, label: r }))];
const SIDE_ROWS = [{ value: '', label: 'Ligegyldigt' }, ...COURT_SIDES.map((s) => ({ value: s, label: s }))];
// "Ved ikke endnu" er et svar i profilen, ikke noget, man kan lede efter.
const STYLE_ROWS = [{ value: '', label: 'Alle' }, ...PLAY_STYLES.filter((s) => s !== 'Ved ikke endnu').map((s) => ({ value: s, label: s }))];
const INTENT_ROWS = [{ value: '', label: 'Alle' }, ...INTENTS.map((i) => ({ value: i.value, label: i.label }))];

const isSeekingActive = (p) => isSeekingActiveProfile(p);

function dismissedSuggKey(userId) {
  return userId ? `pm_makker_dismissed_v1_${userId}` : null;
}
function readDismissedSugg(userId) {
  const key = dismissedSuggKey(userId);
  if (!key) return new Set();
  try { return new Set(JSON.parse(localStorage.getItem(key) || '[]')); } catch { return new Set(); }
}

const MakkerMapLazy = preloadable(() => import('../components/MakkerMap'), (m) => m.default);

/** Kortet hentes stille på forhånd, så det ikke popper frem, efter siden er vist. */
export function preloadMakkereParts() {
  return MakkerMapLazy.preload();
}

// ----- Hoved-komponent -----

export function MakkereTab({ user, showToast }) {
  const navigate = useNavigate();
  const location = useLocation();
  const shouldShowSeekingFromUrl = useMemo(
    () => new URLSearchParams(location.search).get('seeking') === '1',
    [location.search]
  );
  const [search, setSearch]           = useState('');
  // Kan telefonen ikke tegne kortet, vises listen uden.
  const [mapFailed, setMapFailed]     = useState(false);
  const [filter, setFilter]           = useState(() => ({ ...NO_FILTER, seeking: shouldShowSeekingFromUrl }));
  const [filterFav, setFilterFav]     = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  // Spillerne huskes (screenCache), så siden står der med det samme, når man kommer tilbage.
  const cacheKey = `makkere:${user.id}`;
  const [allPlayers, setPlayers]      = useScreenState(`${cacheKey}:players`, []);
  // Har den ene blokeret den anden, ser I ikke hinanden her (samme regel som "Makkere nær dig").
  const [hidden, setHidden]           = useScreenState(`${cacheKey}:hidden`, null);
  const players = useMemo(
    () => (hidden?.size ? allPlayers.filter((p) => !hidden.has(String(p.id))) : allPlayers),
    [allPlayers, hidden],
  );
  const [loading, setLoading]         = useState(() => !isScreenLoaded(cacheKey));
  const [loadError, setLoadError]     = useState(false);
  const [page, setPage]               = useState(0);
  const [viewPlayer, setViewPlayer]   = useState(null);
  const [inviteTarget, setInviteTarget] = useState(null);
  const [favorites, setFavorites]     = useState(() => readLocalFavoritesSet(user?.id));
  // Spillere, man tidligere har skjult fra forslagene, holdes stadig ude af kortet.
  const [dismissedSugg] = useState(() => readDismissedSugg(user?.id));
  // Listevisningen (efter "Se alle"): én liste med alle spillere; Favoritter er et filter.
  // Kortet er skjult imens, så den samme spiller ikke står to gange (ejeren 16. dec. 2026).
  const [showAllSuggestions, setShowAllSuggestions] = useState(false);
  const [telemetryVersion, setTelemetryVersion] = useState(0);
  /** Aggregeret kamp-historik mod hver anden spiller — fodres til matchmakingen
      for at booste skjul-makker-kemi og fair-modstander-match. */
  const [pastMatchesByUserId, setPastMatchesByUserId] = useScreenState(`${cacheKey}:past`, {});
  const seekingResultsRef = useRef(null);
  const hasScrolledToSeekingRef = useRef(false);

  const myElo = eloOf(user);

  // Et link til en spiller (?profile=). Profilen åbnes én gang pr. link: hentes listen igen, må den
  // ikke springe op, efter at man har lukket den.
  const openedProfileRef = useRef('');
  useEffect(() => {
    const pid = new URLSearchParams(location.search).get('profile');
    const link = pid ? `${location.key}:${pid}` : '';
    if (openedProfileRef.current === link) return undefined;
    if (!pid) {
      openedProfileRef.current = '';
      return undefined;
    }
    const open = (row) => {
      openedProfileRef.current = link;
      setViewPlayer(row);
    };
    const p = players.find((row) => String(row.id) === String(pid));
    if (p) {
      open(p);
      return undefined;
    }
    let cancelled = false;
    fetchMakkerePlayerProfileById(pid)
      .then((row) => {
        if (cancelled) return;
        if (row) {
          open(row);
          return;
        }
        openedProfileRef.current = link;
        showToast?.('Spilleren er ikke på PadelMakker længere.');
        navigate(location.pathname, { replace: true });
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [location.key, location.pathname, location.search, navigate, players, showToast]);

  useEffect(() => {
    if (!shouldShowSeekingFromUrl) return;
    setFilter((f) => ({ ...f, seeking: true }));
    setPage(0);
    setShowAllSuggestions(true);
  }, [shouldShowSeekingFromUrl]);

  useEffect(() => {
    if (!shouldShowSeekingFromUrl) {
      hasScrolledToSeekingRef.current = false;
      return undefined;
    }
    if (loading || hasScrolledToSeekingRef.current) return undefined;

    hasScrolledToSeekingRef.current = true;
    const timerId = window.setTimeout(() => {
      seekingResultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 120);

    return () => window.clearTimeout(timerId);
  }, [shouldShowSeekingFromUrl, loading]);

  useEffect(() => {
    let cancelled = false;
    setFavorites(readLocalFavoritesSet(user.id));
    void loadFavoritesForUser(user.id).then((merged) => {
      if (!cancelled) setFavorites(merged);
    });
    return () => { cancelled = true; };
  }, [user.id]);

  const toggleFavorite = (playerId) => {
    const id = String(playerId);
    // Beslut til eller fra ÉN gang, ud fra det man ser. Før læste skyen selv den lokale
    // liste efter trykket, så det første tryk på stjernen fjernede favoritten igen.
    const makeFavorite = !favorites.has(id);
    setFavorites((prev) => {
      const next = new Set(prev);
      if (makeFavorite) next.add(id);
      else next.delete(id);
      writeLocalFavoritesSet(user.id, next);
      return next;
    });
    setFavoriteForUser(user.id, id, makeFavorite).catch((e) => {
      console.warn('toggleFavorite cloud sync:', e?.message || e);
      showToast?.('Kunne ikke gemme favoritten. Prøv igen.', 'error');
      void loadFavoritesForUser(user.id).then(setFavorites);
    });
  };

  const loadPlayers = useCallback(async () => {
    const hasList = isScreenLoaded(cacheKey);
    if (!hasList) setLoading(true);
    setLoadError(false);
    try {
      const [data, hiddenIds] = await Promise.all([fetchMakkerePlayerProfiles(), fetchDmHiddenUserIds(user.id)]);
      setHidden(hiddenIds);
      const list = (data || []).filter((p) => p.id !== user.id);
      setPlayers(list);
      markScreenLoaded(cacheKey);
    } catch (e) {
      console.error(e);
      if (hasList) return; // listen, vi allerede har, bliver stående
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, [user.id, cacheKey, setHidden, setPlayers]);

  useEffect(() => {
    loadPlayers();
  }, [loadPlayers]);

  useEffect(() => {
    if (!user?.id) return;
    prefetchBeskedTabChunk();
    void loadInviteMatchOptions(user.id).catch(() => {});
  }, [user?.id, viewPlayer?.id]);

  /* Hent kamp-historik mod alle andre spillere én gang ved load.
     Bruges af matchmakingen til at booste makker-kemi og fair modstander-match. */
  useEffect(() => {
    if (!user?.id) return undefined;
    let cancelled = false;
    (async () => {
      try {
        const { data: myRows } = await supabase
          .from('match_players')
          .select('match_id, team')
          .eq('user_id', user.id);
        const matchIds = [...new Set((myRows || []).map((r) => String(r.match_id)).filter(Boolean))];
        if (matchIds.length === 0) {
          if (!cancelled) setPastMatchesByUserId({});
          return;
        }
        const myTeamByMatch = {};
        for (const row of myRows || []) {
          myTeamByMatch[String(row.match_id)] = Number(row.team);
        }
        const [{ data: allPlayers }, { data: results }] = await Promise.all([
          supabase
            .from('match_players')
            .select('match_id, user_id, team')
            .in('match_id', matchIds),
          supabase
            .from('match_results')
            .select('match_id, match_winner, confirmed')
            .in('match_id', matchIds)
            .eq('confirmed', true),
        ]);
        const winnerByMatch = {};
        const drawn = new Set();
        for (const r of results || []) {
          if (r?.match_winner === 'team1' || r?.match_winner === 'team2') {
            winnerByMatch[String(r.match_id)] = r.match_winner === 'team1' ? 1 : 2;
          } else if (r?.match_winner === 'draw') drawn.add(String(r.match_id));
        }
        /** map: otherUserId → { asTeammate, winsAsTeammate, asOpponent, winsAgainst } */
        const map = {};
        for (const row of allPlayers || []) {
          if (row.user_id == null) continue;
          const otherId = String(row.user_id);
          if (otherId === String(user.id)) continue;
          const mid = String(row.match_id);
          const myTeam = myTeamByMatch[mid];
          const theirTeam = Number(row.team);
          if (!myTeam || !theirTeam) continue;
          const entry = map[otherId] || { asTeammate: 0, winsAsTeammate: 0, asOpponent: 0, winsAgainst: 0 };
          const winnerTeam = winnerByMatch[mid] || null;
          if (myTeam === theirTeam) {
            entry.asTeammate += 1;
            if (winnerTeam === myTeam) entry.winsAsTeammate += 1;
            else if (drawn.has(mid)) entry.winsAsTeammate += 0.5;
          } else {
            entry.asOpponent += 1;
            if (winnerTeam === myTeam) entry.winsAgainst += 1;
            else if (drawn.has(mid)) entry.winsAgainst += 0.5;
          }
          map[otherId] = entry;
        }
        if (!cancelled) setPastMatchesByUserId(map);
      } catch (err) {
        console.warn('Kunne ikke hente kamp-historik for matchmaking:', err?.message || err);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user?.id, setPastMatchesByUserId]);

  // ELO og antal kampe står på profilerne, som databasen holder ajour efter hver kamp.
  const eloByUserId = useMemo(() => {
    const map = {};
    players.forEach((player) => {
      map[String(player.id)] = eloOf(player);
    });
    map[String(user.id)] = Number.isFinite(Number(myElo)) ? Number(myElo) : 1000;
    return map;
  }, [players, user.id, myElo]);

  const gamesByUserId = useMemo(() => {
    const map = {};
    players.forEach((player) => {
      const games = Number(player.games_played);
      if (Number.isFinite(games)) map[String(player.id)] = games;
    });
    return map;
  }, [players]);

  const { exposureCountByUserId, inviteStatsByUserId } = useMemo(
    () => {
      void telemetryVersion;
      return getMatchmakingSignalMaps(user.id);
    },
    [user.id, telemetryVersion]
  );

  // Matchmaking-forslag (beregnes client-side paa allerede-hentede spillere)
  const suggestionResult = useMemo(() => getMatchSuggestionsWithMeta(user, players, {
    limit: 10,
    eloByUserId,
    gamesByUserId,
    inviteStatsByUserId,
    exposureCountByUserId,
    pastMatchesByUserId,
    favoriteIds: favorites,
  }), [user, players, eloByUserId, gamesByUserId, inviteStatsByUserId, exposureCountByUserId, pastMatchesByUserId, favorites]);
  const suggestions = suggestionResult.suggestions;

  const { ordered: activeSuggestions, sameCount: sameLevelCount } = useMemo(
    () => sameLevelFirst(suggestions.filter((s) => !dismissedSugg.has(String(s?.profile?.id))), user?.level),
    [suggestions, dismissedSugg, user?.level]
  );
  const visibleSuggestions = useMemo(
    () => activeSuggestions,
    [activeSuggestions]
  );

  // "Se alle" åbner listen i stedet for kortet.
  const listTopRef = useRef(null);
  const openMakkerList = useCallback(() => {
    setShowAllSuggestions(true);
    window.setTimeout(() => {
      listTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  }, []);
  const hasSuggestionSheet = activeSuggestions.length > 0;
  const makkerListMode = showAllSuggestions || !hasSuggestionSheet;

  useEffect(() => {
    if (!user?.id || visibleSuggestions.length === 0) return;
    const candidateIds = visibleSuggestions
      .map((item) => item?.profile?.id)
      .filter(Boolean);
    if (candidateIds.length === 0) return;
    recordSuggestionExposure(user.id, candidateIds);
  }, [user?.id, visibleSuggestions]);

  useEffect(() => {
    if (!user?.id) return undefined;
    let disposed = false;

    const syncAcceptedInvites = async () => {
      const pendingPairs = getPendingInviteChecks(user.id);
      if (!pendingPairs.length) return;

      const matchIds = [...new Set(pendingPairs.map((pair) => String(pair.matchId || '')).filter(Boolean))];
      const candidateIds = [...new Set(pendingPairs.map((pair) => String(pair.candidateId || '')).filter(Boolean))];
      if (!matchIds.length || !candidateIds.length) return;

      const { data, error } = await supabase
        .from('match_players')
        .select('match_id, user_id')
        .in('match_id', matchIds)
        .in('user_id', candidateIds)
        .limit(5000);

      if (error) {
        console.warn('syncAcceptedInvites:', error.message || error);
        return;
      }

      const joinedPairs = new Set(
        (data || []).map((row) => `${String(row.match_id)}:${String(row.user_id)}`)
      );
      const acceptedPairs = pendingPairs.filter((pair) =>
        joinedPairs.has(`${String(pair.matchId)}:${String(pair.candidateId)}`)
      );

      const changed = markInvitesAccepted(user.id, acceptedPairs);
      if (changed && !disposed) setTelemetryVersion((prev) => prev + 1);
    };

    void syncAcceptedInvites();
    const timerId = window.setInterval(() => {
      void syncAcceptedInvites();
    }, 60000);

    return () => {
      disposed = true;
      window.clearInterval(timerId);
    };
  }, [user?.id]);

  // Søgeliste: alle spillere, rangeret efter afstand + match.
  // «Synlig som makker» må ikke skjule nogen her — det styrer kun om *du*
  // vises hos andre, plus notifikationer. Gemte kriterier rangerer, de skærer ikke.
  const rankedSearch = useMemo(() => {
    const q = search.trim().toLowerCase();
    const pool = players.filter((p) => {
      const n = (p.full_name || p.name || '').toLowerCase();
      const c = (p.city || '').toLowerCase();
      if (q && !n.includes(q) && !c.includes(q)) return false;
      if (filter.region && canonicalAppRegion(p.area) !== filter.region) return false;
      if (filter.level === 'close' && !(Math.abs(Number(p.level) - Number(user?.level)) <= 0.5)) return false;
      if (filter.style && p.play_style !== filter.style) return false;
      if (filter.intent && p.intent_now !== filter.intent) return false;
      if (filter.side && p.court_side !== filter.side) return false;
      if (filter.seeking && !isSeekingActive(p)) return false;
      if (filterFav && !favorites.has(String(p.id))) return false;
      return true;
    });
    return rankMakkerSearchResults(user, pool, {
      eloByUserId,
      gamesByUserId,
      inviteStatsByUserId,
      exposureCountByUserId,
      pastMatchesByUserId,
      favoriteIds: favorites,
    });
  }, [
    players, search, user, filter, filterFav, favorites,
    eloByUserId, gamesByUserId, inviteStatsByUserId,
    exposureCountByUserId, pastMatchesByUserId,
  ]);

  const PAGE_SIZE = 20;
  const totalPages = Math.max(1, Math.ceil(rankedSearch.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages - 1);
  const paginated = rankedSearch.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);

  const handleFilterChange = (fn) => { fn(); setPage(0); };
  const pickFilter = (key) => (value) => handleFilterChange(() => setFilter((f) => ({ ...f, [key]: value })));
  const near = user?.level == null ? null : levelRangeForWindow(user.level, 0.5);
  const closeTo = near ? formatPlaytomicLevelRange(near.min, near.max) : '';
  /** @type {import('../lib/filterRows').FilterRow[]} */
  const filterRows = [
    { label: 'Region', value: filter.region, options: REGION_ROWS, onChange: pickFilter('region') },
    // Uden et niveau på profilen er der ikke noget at være tæt på.
    ...(closeTo ? [{
      label: 'Niveau',
      value: filter.level,
      options: [{ value: '', label: 'Alle niveauer' }, { value: 'close', label: `Tæt på mit niveau (${closeTo})`, short: closeTo }],
      onChange: pickFilter('level'),
    }] : []),
    { label: 'Side på banen', value: filter.side, options: SIDE_ROWS, onChange: pickFilter('side') },
    { label: 'Spillestil', value: filter.style, options: STYLE_ROWS, onChange: pickFilter('style') },
    { label: 'Søger mest', value: filter.intent, options: INTENT_ROWS, onChange: pickFilter('intent') },
    { label: 'Kun dem, der søger nu', value: filter.seeking, onChange: pickFilter('seeking') },
  ];
  const filtersOn = filterRows.filter(filterRowIsOn);
  const resetFilter = () => handleFilterChange(() => setFilter(NO_FILTER));
  const handleInviteSent = useCallback(({ candidateId, matchId }) => {
    const changed = recordInviteSent(user.id, { candidateId, matchId });
    if (changed) setTelemetryVersion((prev) => prev + 1);
  }, [user.id]);

  if (loading) return <ScreenSkeleton title="Find makker" />;

  return (
    <div>
      <ScreenHeader title="Find makker" />

      {/* Computer: kortet til venstre, forslag og beskeder til højre (kun når der er et kort). */}
      <div className="pm-makker-split">
      {/* H-designet: kort over de foreslåede makkere øverst, og under det et ark med
          det bedste match som lime kort og en kort liste. "Se alle" viser de fulde kort. */}
      {activeSuggestions.length > 0 && !showAllSuggestions ? (() => {
        const lvl = (p) => (p.level != null && p.level !== '' ? formatPlaytomicLevel(p.level) : null);
        const kmOf = (p) => {
          const km = distanceBetweenProfiles(user, p);
          return km != null ? formatApproxKm(km) : null;
        };
        const top = activeSuggestions[0];
        const rest = activeSuggestions.slice(1, 5);
        const tp = top.profile;
        const hasMap = !mapFailed && user?.latitude != null && user?.longitude != null;
        const mapPlayers = activeSuggestions.slice(0, 12).map((x) => ({
          id: x.profile.id,
          name: x.profile.full_name || x.profile.name,
          level: lvl(x.profile),
          latitude: x.profile.latitude,
          longitude: x.profile.longitude,
        }));
        // Øvrige spillere i nærheden (ikke kun forslagene), nærmeste først. Højst 60 nåle, så kortet kan læses.
        const suggestedIds = new Set(mapPlayers.map((x) => String(x.id)));
        const otherPlayers = hasMap
          ? players
            .filter((p) => p?.id != null && String(p.id) !== String(user.id) && !suggestedIds.has(String(p.id)) && p.latitude != null && p.longitude != null)
            .map((p) => ({ p, km: distanceBetweenProfiles(user, p) }))
            .filter((x) => x.km != null && x.km <= 60)
            .sort((x, y) => x.km - y.km)
            .slice(0, 60)
            .map(({ p }) => ({ id: p.id, name: p.full_name || p.name, latitude: p.latitude, longitude: p.longitude }))
          : [];
        const byId = new Map([
          ...players.map((p) => [String(p.id), p]),
          ...activeSuggestions.map((x) => [String(x.profile.id), x.profile]),
        ]);
        return (
          <>
            {hasMap ? (
              <Suspense fallback={null}>
                <MakkerMapLazy
                  me={user}
                  players={mapPlayers}
                  others={otherPlayers}
                  selectedId={tp.id}
                  onSelect={(id) => {
                    const hit = byId.get(String(id));
                    if (hit) setViewPlayer(hit);
                  }}
                  onFail={() => setMapFailed(true)}
                />
              </Suspense>
            ) : null}
            <section className={hasMap ? 'pm-makker-sheet' : 'pm-makker-sheet pm-makker-sheet--flat'} aria-labelledby="pm-makker-sheet-title">
              <div className="pm-makker-sheet-head">
                <h2 id="pm-makker-sheet-title">
                  {makkerSheetTitle(sameLevelCount)}
                </h2>
                <button type="button" className="pm-makker-sheet-link" onClick={() => openMakkerList()}>
                  Se alle
                </button>
              </div>

              <div className="pm-makker-best">
                <button type="button" className="pm-makker-best-main" onClick={() => setViewPlayer(tp)}>
                  <AvatarCircle
                    avatar={tp.avatar} name={tp.full_name || tp.name}
                    size={48}
                    emojiSize="16px"
                    style={{ background: 'var(--pm-on-accent)', color: 'var(--pm-on-lime)', border: '1px solid transparent', flexShrink: 0 }}
                  />
                  <span className="pm-makker-best-copy">
                    <span className="pm-makker-best-kicker">
                      {/* Samme ord som i listen ("Søger makker" / "Søger kamp"), ikke altid "makker". */}
                      {isSeekingActiveProfile(tp) ? `${seekingActivityLabelDisplay(tp)} nu` : 'Bedste match lige nu'}
                    </span>
                    <span className="pm-makker-best-name">
                      {tp.full_name || tp.name}
                    </span>
                    <span className="pm-makker-best-sub">
                      {[lvl(tp) ? `Niveau ${lvl(tp)}` : null, formatProfileLocationLine(user, tp), tp.court_side ? `spiller ${String(tp.court_side).toLowerCase()}` : null].filter(Boolean).join(' · ')}
                    </span>
                  </span>
                </button>
                <button type="button" className="pm-makker-best-cta" onClick={() => openPlayerChat(navigate, tp)}>
                  Skriv
                </button>
              </div>

              {rest.length > 0 ? (
                <div className="pm-makker-rows">
                  {rest.map((x, i) => {
                    const p = x.profile;
                    // Første makker på et andet niveau får en lille overskrift over sig.
                    const startsOther = sameLevelCount > 0 && i + 1 === sameLevelCount;
                    return (
                      <Fragment key={p.id}>
                      {startsOther ? <p className="pm-makker-rows-sub">Andet niveau, men tæt på dig</p> : null}
                      <button type="button" className="pm-makker-row" onClick={() => setViewPlayer(p)}>
                        <AvatarCircle avatar={p.avatar} name={p.full_name || p.name} size={40} emojiSize="14px" style={{ background: theme.surface, border: '1px solid ' + theme.border, flexShrink: 0 }} />
                        <span className="pm-makker-row-copy">
                          <span className="pm-makker-row-name">{p.full_name || p.name}</span>
                          <span className="pm-makker-row-info">{matchReason(x.breakdown, p, user)}</span>
                        </span>
                        {lvl(p) ? <span className="pm-makker-row-lvl">{lvl(p)}</span> : null}
                        <span className="pm-makker-row-km">{kmOf(p) || ''}</span>
                      </button>
                      </Fragment>
                    );
                  })}
                </div>
              ) : null}
            </section>
          </>
        );
      })() : null}

      {/* Hvem man får besked om, vælges via "Justér" her (siden "Besked om nye makkere"). Det
          ændrer ikke listen; det gør kun "Filter" (ejeren 23. dec. 2026). */}
      {!makkerListMode || !hasSuggestionSheet ? (
        <ActiveSeekingPanel
          variant="compact"
          channel="makker"
          user={user}
          showToast={showToast}
          filterReturnTo={FILTER_RETURN_MAKKERE}
        />
      ) : null}

      {loadError ? (
        <ErrorState title="Kunne ikke hente spillerne" onRetry={() => void loadPlayers()} />
      ) : null}

      </div>

      {/* Listevisningen: alle spillere, bedste match først. Kortet er skjult imens. */}
      {makkerListMode && !loadError ? (
      <div ref={listTopRef} style={{ scrollMarginTop: '86px' }}>
      {hasSuggestionSheet ? (
        <div className="pm-listhead">
          <button type="button" className="pm-listhead-back" onClick={() => setShowAllSuggestions(false)}>
            <MapIcon size={16} strokeWidth={2.2} aria-hidden />
            <span>Vis kort</span>
          </button>
        </div>
      ) : null}
      <div ref={seekingResultsRef} style={{ margin: '0 0 12px', scrollMarginTop: '86px' }}>
        <h3 style={{ fontSize: 17, fontWeight: 700, letterSpacing: '-0.01em', color: theme.text, margin: 0 }}>Alle spillere</h3>
        <p style={{ margin: '6px 0 0', fontSize: 13, lineHeight: 1.45, color: theme.textMid }}>
          Bedste match først. Tæt på dig står øverst.
        </p>
      </div>

      <div style={{ position: 'relative', marginBottom: '10px' }}>
        <Search size={15} color={theme.textLight} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }} />
        <input
          value={search}
          onChange={e => handleFilterChange(() => setSearch(e.target.value))}
          placeholder="Søg efter navn eller by…"
          aria-label="Søg efter makker på navn eller by"
          style={{ ...inputStyle, paddingLeft: '36px' }}
        />
      </div>

      <div style={{ display: 'flex', gap: '8px', marginBottom: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
        {/* Favoritter er et filter på den samme liste, ikke en fane for sig (ejeren 16. dec. 2026). */}
        <button
          type="button"
          onClick={() => handleFilterChange(() => setFilterFav((v) => !v))}
          className={`pm-ui-btn-chip pm-hit-44 ${filterFav ? 'pm-ui-btn-chip-active' : ''}`}
          aria-pressed={filterFav}
          style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '8px 12px', fontSize: '13px' }}
        >
          <Star size={13} fill={filterFav ? 'currentColor' : 'none'} aria-hidden />
          Favoritter
        </button>
        <button
          type="button"
          onClick={() => setShowFilters(true)}
          aria-haspopup="dialog"
          className={`pm-ui-btn-chip pm-hit-44 ${filtersOn.length > 0 ? 'pm-ui-btn-chip-active' : ''}`}
          style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '8px 12px', fontSize: '13px' }}
        >
          <SlidersHorizontal size={13} aria-hidden />
          Filter
        </button>
      </div>
      {filtersOn.length > 0 ? (
        <div className="pm-kl-chips pm-makker-valgte">
          {filtersOn.map((row) => (
            <button
              key={row.label}
              type="button"
              className="pm-kl-chip pm-hit-44"
              aria-label={`Fjern filteret ${row.label}`}
              onClick={() => row.onChange(typeof row.value === 'boolean' ? false : '')}
            >
              {row.label === 'Niveau' ? `Niveau ${filterRowText(row)}` : filterRowText(row)} ×
            </button>
          ))}
        </div>
      ) : null}

      <FilterSheet
        open={showFilters}
        onClose={() => setShowFilters(false)}
        title="Filtrér spillere"
        rows={filterRows}
        showLabel={rankedSearch.length > 0 ? `Vis ${countLabel(rankedSearch.length, 'spiller', 'spillere')}` : 'Ingen spillere passer'}
        empty={rankedSearch.length === 0}
        onReset={resetFilter}
      />

      {rankedSearch.length > 0 && (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', fontSize: '13px', color: theme.textMid }}>
          <span>
            {rankedSearch.length} {rankedSearch.length === 1 ? 'spiller' : 'spillere'}
            {totalPages > 1 ? ` · side ${safePage + 1} af ${totalPages}` : ''}
          </span>
        </div>
      )}

      <div className="pm-makker-cardlist">
        {/* Korte rækker som på kortsiden (ejeren 16. dec. 2026): tryk på en spiller for at
            se profilen og skrive eller invitere. Stjernen gemmer spilleren som favorit. */}
        {paginated.length > 0 ? (
          <ul className="pm-makker-lrows">
            {paginated.map((item) => {
              const p = item.profile;
              const name = p.full_name || p.name || 'Spiller';
              const lv = p.level != null && p.level !== '' ? formatPlaytomicLevel(p.level) : null;
              const km = distanceBetweenProfiles(user, p);
              const fav = favorites.has(String(p.id));
              return (
                <li key={p.id} className="pm-makker-lrow">
                  <button type="button" className="pm-makker-row" onClick={() => setViewPlayer(p)}>
                    <AvatarCircle
                      avatar={p.avatar} name={p.full_name || p.name}
                      size={40}
                      emojiSize="14px"
                      style={{ background: theme.surfaceAlt, border: '1px solid ' + theme.border, flexShrink: 0 }}
                    />
                    <span className="pm-makker-row-copy">
                      <span className="pm-makker-row-name">{name}</span>
                      <span className="pm-makker-row-info">
                        {isSeekingActive(p) ? (
                          <span className="pm-makker-row-seeking">{seekingActivityLabelDisplay(p)}</span>
                        ) : null}
                        {matchReason(item.breakdown, p, user)}
                      </span>
                    </span>
                    {lv ? <span className="pm-makker-row-lvl">{lv}</span> : null}
                    <span className="pm-makker-row-km">{km != null ? formatApproxKm(km) : ''}</span>
                  </button>
                  <button
                    type="button"
                    className={'pm-makker-row-fav' + (fav ? ' is-on' : '')}
                    aria-pressed={fav}
                    aria-label={fav ? `Fjern ${name} fra favoritter` : `Gem ${name} som favorit`}
                    onClick={() => toggleFavorite(p.id)}
                  >
                    <Star size={18} fill={fav ? 'currentColor' : 'none'} aria-hidden />
                  </button>
                </li>
              );
            })}
          </ul>
        ) : null}
        {rankedSearch.length === 0 && (
          <div className="pm-makker-cardlist-full">
            {filterFav && favorites.size === 0 ? (
              <EmptyState
                title="Ingen favoritter endnu"
                copy="Tryk på stjernen ved en spiller, så finder du spilleren her."
                secondary={{ label: 'Vis alle spillere', onClick: () => handleFilterChange(() => setFilterFav(false)) }}
              />
            ) : filtersOn.length > 0 || filterFav || search.trim() ? (
              <EmptyState
                title="Ingen spillere passer"
                copy="Dine valg eller din søgning skjuler dem alle."
                secondary={{ label: 'Vis alle spillere', onClick: () => { setSearch(''); setFilterFav(false); resetFilter(); } }}
              />
            ) : (
              <EmptyState
                title="Ingen spillere endnu"
                copy="Invitér dine makkere til PadelMakker, så I kan finde hinanden her."
              />
            )}
          </div>
        )}
      </div>
      {totalPages > 1 && (
        <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '10px', marginTop: '16px' }}>
          <button
            onClick={() => setPage(p => Math.max(0, p - 1))}
            disabled={safePage === 0}
            style={{ ...btn(false), padding: '8px 18px', fontSize: '13px', opacity: safePage === 0 ? 0.35 : 1 }}
          >
            <ChevronLeft size={16} aria-hidden /> Forrige
          </button>
          <span style={{ fontSize: '13px', color: theme.textMid, fontWeight: 600 }}>
            <span className="pm-v4-mono">{safePage + 1} / {totalPages}</span>
          </span>
          <button
            onClick={() => setPage(p => Math.min(totalPages - 1, p + 1))}
            disabled={safePage === totalPages - 1}
            style={{ ...btn(false), padding: '8px 18px', fontSize: '13px', opacity: safePage === totalPages - 1 ? 0.35 : 1 }}
          >
            Næste <ChevronRight size={16} aria-hidden />
          </button>
        </div>
      )}
      </div>
      ) : null}

      {/* Få spillere i nærheden? Invitér makkere til appen (ejeren 16. dec. 2026). */}
      <section className="pm-makker-invite" aria-labelledby="pm-makker-invite-title">
        <span className="pm-makker-invite-text">
          <b id="pm-makker-invite-title">Mangler du nogen at spille med?</b>
          <small>Invitér dine makkere til PadelMakker, så I kan finde hinanden.</small>
        </span>
        <button
          type="button"
          className="pm-makker-invite-btn"
          onClick={async () => {
            const msg = shareResultToastMessage(await shareInviteFriendToApp());
            if (msg) showToast?.(msg);
          }}
        >
          <UserPlus size={16} aria-hidden />
          Invitér makkere
        </button>
      </section>

      {viewPlayer && (
        <PlayerProfileModal
          player={viewPlayer}
          onClose={() => setViewPlayer(null)}
          onMessage={() => openPlayerChat(navigate, viewPlayer)}
          onInviteMatch={() => setInviteTarget(viewPlayer)}
          onBlockChange={(id, blocked) => setHidden((prev) => {
            const next = new Set(prev || []);
            if (blocked) next.add(String(id));
            else next.delete(String(id));
            return next;
          })}
          closeOnEscape={!inviteTarget}
        />
      )}
      <InviteToMatchModal
        open={!!inviteTarget}
        invitee={inviteTarget}
        currentUser={user}
        showToast={showToast}
        onInviteSent={handleInviteSent}
        onCreateMatch={() => { setInviteTarget(null); navigate('/dashboard/kampe?create=1'); }}
        onClose={() => setInviteTarget(null)}
      />
    </div>
  );
}
