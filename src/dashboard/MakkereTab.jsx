import { Fragment, useState, useEffect, useMemo, useCallback, useRef, Suspense } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { fetchMakkerePlayerProfiles, fetchMakkerePlayerProfileById } from '../lib/profileQueries';
import { theme, btn, inputStyle } from '../lib/platformTheme';
import { REGIONS, PLAY_STYLES, INTENTS, COURT_SIDES } from '../lib/platformConstants';
import { isSeekingActiveProfile } from '../lib/seekingFeedTtl';
import { eloOf } from '../lib/matchDisplayUtils';
import { Search, SlidersHorizontal, ChevronLeft, ChevronRight, AlertTriangle, Map as MapIcon, Star, UserPlus } from 'lucide-react';
// Rækkerne (.pm-makker-row) bruges også uden kort, så stilen hentes her og ikke kun med kortet.
import '../styles/makker-map.css';
import { canonicalAppRegion } from '../lib/appRegions';
import { makkerSheetTitle, sameLevelFirst } from '../lib/makkerLevelSplit';
import { ScreenHeader } from '../components/ScreenHeader';
import { ScreenSkeleton } from '../components/ScreenSkeleton';
import { preloadable } from '../lib/preloadable';
import { isScreenLoaded, markScreenLoaded, useScreenState } from '../lib/screenCache';

import { formatPlaytomicLevel } from '../lib/padelLevelUtils';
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
import {
  normalizeMakkerSearchPrefs,
  isMakkerFilterActive,
  describeMakkerFilter,
} from '../lib/makkerSearchFilterUtils';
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
  const [filterElo, setFilterElo]     = useState('all');
  const [filterArea, setFilterArea]   = useState('all');
  const [filterStyle, setFilterStyle] = useState('all');
  const [filterIntent, setFilterIntent] = useState('all');
  const [filterCourtSide, setFilterCourtSide] = useState('all');
  const [filterSeeking, setFilterSeeking] = useState(() => shouldShowSeekingFromUrl);
  const [filterFav, setFilterFav]     = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  // Spillerne huskes (screenCache), så siden står der med det samme, når man kommer tilbage.
  const cacheKey = `makkere:${user.id}`;
  const [players, setPlayers]         = useScreenState(`${cacheKey}:players`, []);
  const [loading, setLoading]         = useState(() => !isScreenLoaded(cacheKey));
  const [loadError, setLoadError]     = useState(null);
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
  const makkerFilterPrefs = useMemo(
    () => normalizeMakkerSearchPrefs(user?.makker_search_prefs, user),
    [user],
  );
  const makkerFilterOn = isMakkerFilterActive(makkerFilterPrefs, user);

  useEffect(() => {
    const pid = new URLSearchParams(location.search).get('profile');
    if (!pid) return undefined;
    const p = players.find((row) => String(row.id) === String(pid));
    if (p) {
      setViewPlayer(p);
      return undefined;
    }
    let cancelled = false;
    fetchMakkerePlayerProfileById(pid)
      .then((row) => {
        if (!cancelled && row) setViewPlayer(row);
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [location.search, players]);

  useEffect(() => {
    if (!shouldShowSeekingFromUrl) return;
    setFilterSeeking(true);
    setShowFilters(true);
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
    setLoadError(null);
    try {
      const data = await fetchMakkerePlayerProfiles();
      const list = (data || []).filter((p) => p.id !== user.id);
      setPlayers(list);
      markScreenLoaded(cacheKey);
    } catch (e) {
      console.error(e);
      if (hasList) return; // listen, vi allerede har, bliver stående
      const msg = 'Kunne ikke hente spillere. Tjek din forbindelse og prøv igen.';
      setLoadError(msg);
      showToast(msg, 'error');
    } finally {
      setLoading(false);
    }
  }, [user.id, showToast, cacheKey, setPlayers]);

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
        for (const r of results || []) {
          if (r?.match_winner === 'team1' || r?.match_winner === 'team2') {
            winnerByMatch[String(r.match_id)] = r.match_winner === 'team1' ? 1 : 2;
          }
        }
        /** map: otherUserId → { asTeammate, winsAsTeammate, asOpponent, winsAgainst } */
        const map = {};
        for (const row of allPlayers || []) {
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
          } else {
            entry.asOpponent += 1;
            if (winnerTeam === myTeam) entry.winsAgainst += 1;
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
      if (filterArea !== 'all' && canonicalAppRegion(p.area) !== filterArea) return false;
      if (filterElo === 'close' && !(Math.abs(Number(p.level) - Number(user?.level)) <= 0.5)) return false;
      if (filterStyle !== 'all' && p.play_style !== filterStyle) return false;
      if (filterIntent !== 'all' && p.intent_now !== filterIntent) return false;
      if (filterCourtSide !== 'all' && p.court_side !== filterCourtSide) return false;
      if (filterSeeking && !isSeekingActive(p)) return false;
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
    players, search, user, filterArea, filterElo,
    filterStyle, filterIntent, filterCourtSide, filterSeeking, filterFav, favorites,
    eloByUserId, gamesByUserId, inviteStatsByUserId,
    exposureCountByUserId, pastMatchesByUserId,
  ]);

  const activeFilterCount = [
    filterElo !== 'all', filterArea !== 'all', filterStyle !== 'all',
    filterIntent !== 'all', filterCourtSide !== 'all', filterSeeking,
  ].filter(Boolean).length;

  const PAGE_SIZE = 20;
  const totalPages = Math.max(1, Math.ceil(rankedSearch.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages - 1);
  const paginated = rankedSearch.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);

  const handleFilterChange = (fn) => { fn(); setPage(0); };
  const resetCriteria = () => {
    setFilterElo('all');
    setFilterArea('all');
    setFilterStyle('all');
    setFilterIntent('all');
    setFilterCourtSide('all');
    setFilterSeeking(false);
    setFilterFav(false);
    setPage(0);
  };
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
        const hasMap = user?.latitude != null && user?.longitude != null;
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

      {/* "Besked om nye makkere" hører til kortvisningen (eller står alene, når der ingen forslag er). */}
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
        <div className="pm-state-card pm-state-card--error" style={{ marginBottom: '16px' }}>
          <div className="pm-state-icon" aria-hidden="true"><AlertTriangle size={24} /></div>
          <div className="pm-state-title">Kunne ikke hente spillere</div>
          <div className="pm-state-copy">{loadError}</div>
          <div className="pm-state-actions">
            <button type="button" onClick={() => void loadPlayers()} style={{ ...btn(true), fontSize: '13px' }}>
              Prøv igen
            </button>
          </div>
        </div>
      ) : null}

      </div>

      {/* Listevisningen: alle spillere, bedste match først. Kortet er skjult imens. */}
      {makkerListMode ? (
      <div ref={listTopRef} style={{ scrollMarginTop: '86px' }}>
      {hasSuggestionSheet ? (
        <div className="pm-listhead">
          <button type="button" className="pm-listhead-back" onClick={() => setShowAllSuggestions(false)}>
            <MapIcon size={16} strokeWidth={2.2} aria-hidden />
            <span>Vis kort</span>
          </button>
        </div>
      ) : null}
      <div ref={seekingResultsRef} style={{ margin: '0 18px 8px', scrollMarginTop: '86px' }}>
        <h3 style={{ fontSize: 17, fontWeight: 700, letterSpacing: '-0.01em', color: theme.text, margin: 0 }}>Alle spillere</h3>
        <p style={{ margin: '6px 0 0', fontSize: 13, lineHeight: 1.45, color: theme.textMid }}>
          Bedste match først. Tæt på dig står øverst.
        </p>
      </div>

      {makkerFilterOn && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, margin: '0 18px 12px', padding: '10px 13px', borderRadius: 'var(--pm-radius-sm)', background: theme.surfaceMuted, border: `1px solid ${theme.border}` }}>
          <SlidersHorizontal size={15} color={theme.textMid} style={{ flexShrink: 0 }} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: theme.text }}>Dine makker-kriterier</div>
            <div style={{ fontSize: 12, color: theme.textMid, marginTop: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {describeMakkerFilter(makkerFilterPrefs, user).summary}
            </div>
          </div>
          <button
            type="button"
            onClick={() => navigate('/dashboard/makker-filter', { state: { filterReturnTo: FILTER_RETURN_MAKKERE } })}
            style={{ flexShrink: 0, fontSize: 12, fontWeight: 700, color: theme.accent, background: 'none', border: 'none', cursor: 'pointer', padding: '4px 2px' }}
          >
            Justér
          </button>
        </div>
      )}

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
          onClick={() => setShowFilters((v) => !v)}
          className={`pm-ui-btn-chip pm-hit-44 ${showFilters || activeFilterCount > 0 ? 'pm-ui-btn-chip-active' : ''}`}
          style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '8px 12px', fontSize: '13px' }}
        >
          <SlidersHorizontal size={13} />
          Kriterier
          {activeFilterCount > 0 && (
            <span
              style={{
                background: showFilters || activeFilterCount > 0 ? 'color-mix(in srgb, var(--pm-on-accent) 30%, transparent)' : theme.accent,
                color: theme.onAccent,
                borderRadius: 'var(--pm-radius-sm)',
                fontSize: '11px',
                fontWeight: 800,
                padding: '1px 6px',
                marginLeft: '2px',
              }}
            >
              {activeFilterCount}
            </span>
          )}
        </button>
        {(activeFilterCount > 0 || filterFav) && (
          <button
            type="button"
            onClick={resetCriteria}
            style={{ fontSize: '12px', color: theme.red, background: 'none', border: 'none', cursor: 'pointer', padding: '4px', fontWeight: 600 }}
          >
            Nulstil
          </button>
        )}
        {!makkerFilterOn && (
          <button
            className="pm-hit-44"
            type="button"
            onClick={() => navigate('/dashboard/makker-filter', { state: { filterReturnTo: FILTER_RETURN_MAKKERE } })}
            style={{ fontSize: '12px', fontWeight: 700, color: theme.accent, background: 'none', border: 'none', cursor: 'pointer', padding: '4px 2px' }}
          >
            Flere kriterier
          </button>
        )}
      </div>

      {showFilters && (
        <div className="pm-filter-panel">
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <select value={filterElo} onChange={e => handleFilterChange(() => setFilterElo(e.target.value))} style={{ ...inputStyle, width: 'auto', padding: '8px 12px', fontSize: '13px', flex: '1 1 140px', minHeight: 'var(--pm-control-h)' }}>
              <option value="all">Alle niveauer</option>
              <option value="close" disabled={user?.level == null}>Tæt på dit niveau{user?.level != null ? ` (${formatPlaytomicLevel(user.level)})` : ''}</option>
            </select>
            <select value={filterArea} onChange={e => handleFilterChange(() => setFilterArea(e.target.value))} style={{ ...inputStyle, width: 'auto', padding: '8px 12px', fontSize: '13px', flex: '1 1 140px', minHeight: 'var(--pm-control-h)' }}>
              <option value="all">Alle regioner</option>
              {REGIONS.map((r) => <option key={r} value={r}>{r.replace('Region ', '')}</option>)}
            </select>
          </div>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <select value={filterStyle} onChange={e => handleFilterChange(() => setFilterStyle(e.target.value))} style={{ ...inputStyle, width: 'auto', padding: '8px 12px', fontSize: '13px', flex: '1 1 140px', minHeight: 'var(--pm-control-h)' }}>
              <option value="all">Alle spillestile</option>
              {PLAY_STYLES.filter(s => s !== 'Ved ikke endnu').map(s => <option key={s} value={s}>{s}</option>)}
            </select>
            <select value={filterIntent} onChange={e => handleFilterChange(() => setFilterIntent(e.target.value))} style={{ ...inputStyle, width: 'auto', padding: '8px 12px', fontSize: '13px', flex: '1 1 140px', minHeight: 'var(--pm-control-h)' }}>
              <option value="all">Alle intentioner</option>
              {INTENTS.map(i => <option key={i.value} value={i.value}>{i.label}</option>)}
            </select>
          </div>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <select value={filterCourtSide} onChange={e => handleFilterChange(() => setFilterCourtSide(e.target.value))} style={{ ...inputStyle, width: 'auto', padding: '8px 12px', fontSize: '13px', flex: '1 1 140px', minHeight: 'var(--pm-control-h)' }}>
              <option value="all">Alle bandesider</option>
              {COURT_SIDES.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
            <button
              type="button"
              onClick={() => handleFilterChange(() => setFilterSeeking((v) => !v))}
              className={`pm-ui-btn-chip ${filterSeeking ? 'pm-ui-btn-chip-active' : ''}`}
              style={{ padding: '8px 14px', fontSize: '13px' }}
            >
              ⚡ {filterSeeking ? 'Kun søgende spillere' : 'Vis kun søgende spillere'}
            </button>
            <button
              type="button"
              onClick={resetCriteria}
              disabled={activeFilterCount === 0}
              style={{
                ...btn(false),
                padding: '8px 14px',
                fontSize: '13px',
                minHeight: 44,
                opacity: activeFilterCount === 0 ? 0.45 : 1,
              }}
            >
              Nulstil kriterier
            </button>
          </div>
        </div>
      )}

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
        {rankedSearch.length === 0 && !loadError && (
          <div className="pm-makker-cardlist-full" style={{ textAlign: 'center', padding: '48px 20px', color: theme.textLight }}>
            <div style={{ fontSize: '32px', marginBottom: '12px' }}>🔍</div>
            <div style={{ fontSize: '15px', fontWeight: 600, color: theme.text, marginBottom: '6px' }}>
              {filterFav && favorites.size === 0
                ? 'Ingen favoritter endnu'
                : activeFilterCount > 0 || filterFav || search.trim()
                  ? 'Ingen spillere matcher dine kriterier'
                  : 'Ingen spillere at vise'}
            </div>
            <div style={{ fontSize: '13px', lineHeight: 1.5 }}>
              {filterFav && favorites.size === 0
                ? 'Tryk på stjernen ved en spiller for at gemme vedkommende som favorit.'
                : activeFilterCount > 0 || filterFav || search.trim()
                  ? 'Prøv at ændre kriterier eller søg med et andet navn.'
                  : 'Der er endnu få spillere — prøv igen senere.'}
            </div>
            {filterFav && favorites.size === 0 ? (
              <button
                type="button"
                onClick={() => handleFilterChange(() => setFilterFav(false))}
                style={{ ...btn(true), marginTop: '14px', fontSize: '13px' }}
              >
                Vis alle spillere
              </button>
            ) : (
              <button
                type="button"
                onClick={() => navigate('/dashboard/makker-filter', { state: { filterReturnTo: FILTER_RETURN_MAKKERE } })}
                style={{ ...btn(true), marginTop: '14px', fontSize: '13px' }}
              >
                Justér makker-kriterier
              </button>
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

      {/* Få spillere i nærheden? Invitér venner til appen (ejeren 16. dec. 2026). */}
      <section className="pm-makker-invite" aria-labelledby="pm-makker-invite-title">
        <span className="pm-makker-invite-text">
          <b id="pm-makker-invite-title">Mangler du nogen at spille med?</b>
          <small>Invitér dine venner til PadelMakker, så I kan finde hinanden.</small>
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
          Invitér venner
        </button>
      </section>

      {viewPlayer && (
        <PlayerProfileModal
          player={viewPlayer}
          onClose={() => setViewPlayer(null)}
          onMessage={() => openPlayerChat(navigate, viewPlayer)}
          onInviteMatch={() => setInviteTarget(viewPlayer)}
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
