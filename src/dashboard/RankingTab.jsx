import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { supabase } from '../lib/supabase';
import { isScreenLoaded, markScreenLoaded, readScreenValue, useScreenState, writeScreenValue } from '../lib/screenCache';
import { theme, btn } from '../lib/platformTheme';
import { canonicalAppRegion } from '../lib/appRegions';
import { REGIONS } from '../lib/platformConstants';
import { ChevronDown, TrendingUp, TrendingDown, AlertTriangle } from 'lucide-react';
import { ScreenHeader } from '../components/ScreenHeader';
import { formatPlaytomicLevel } from '../lib/padelLevelUtils';
import {
  statsFromEloHistoryRows,
  useProfileEloBundle,
  formatLocalDateYMD,
  eloHistoryRowDateKey,
} from '../lib/eloHistoryUtils';
import { fetchRowsInChunks } from '../lib/supabaseChunkFetch';
import { PlayerProfileModal } from './PlayerProfileModal';
import { AvatarCircle } from '../components/AvatarCircle';
import { PillTabs } from '../components/PillTabs';
import {
  TWO_V_TWO_ELO_LABEL,
  TOURNAMENT_ELO_LABEL,
  TOURNAMENT_MODE_LABEL,
  TOURNAMENT_RANKING_ALL_TIME,
  TOURNAMENT_RANKING_CTA,
  TOURNAMENT_RANKING_EMPTY_MONTH,
  TOURNAMENT_RANKING_EMPTY_WEEK,
} from '../lib/tournamentCopy';
import { TabbedFilterCard } from '../components/TabbedFilterCard';
import { fetchRankingPage, RANKING_START_CURSOR } from '../lib/rankingPages';
import { countLabel } from '../lib/danishCount';

const RANKING_PAGE_SIZE = 50;
const PERIOD_HISTORY_LIMIT = 1500;

const PROFILE_RANKING_SELECT =
  'id, full_name, name, avatar, area, elo_rating, games_played, games_won, level, americano_elo_rating, americano_played, americano_wins';

const kampeLabel = (n) => `${Number(n) || 0} ${Number(n) === 1 ? 'kamp' : 'kampe'}`;
const sejreLabel = (n) => `${Number(n) || 0} ${Number(n) === 1 ? 'sejr' : 'sejre'}`;

function periodCutoffDate(period) {
  const now = new Date();
  if (period === 'week') {
    const d = new Date(now);
    const day = d.getDay();
    const diff = d.getDate() - day + (day === 0 ? -6 : 1);
    d.setDate(diff);
    d.setHours(0, 0, 0, 0);
    return d;
  }
  const d = new Date(now.getFullYear(), now.getMonth(), 1);
  d.setHours(0, 0, 0, 0);
  return d;
}

function readStoredChoice(key, fallback) {
  try {
    return localStorage.getItem(key) || fallback;
  } catch {
    return fallback;
  }
}

function readRegionFromUrl() {
  try {
    const fromUrl = new URLSearchParams(window.location.search).get('region');
    return fromUrl && REGIONS.includes(fromUrl) ? fromUrl : 'all';
  } catch {
    return 'all';
  }
}

/** Nøglen til den huskede liste: "Alle tider" pr. visning og landsdel, ellers pr. periode. */
function rankingCacheKey(userId, { period, mode = '', area = '' }) {
  return period === 'all' ? `ranking:${userId}:all:${mode}:${area}` : `ranking:${userId}:${period}`;
}

/** Startvalgene og det, ranglisten viste sidst med netop de valg (eller intet). */
function readKnownRanking(userId) {
  const mode = readStoredChoice('pm-rank-mode', '2v2');
  const period = readStoredChoice('pm-rank-period', 'all');
  const area = readRegionFromUrl();
  const key = rankingCacheKey(userId, { period, mode, area });
  const saved = isScreenLoaded(key) ? readScreenValue(key, null) : null;
  return { mode, period, area, list: period === 'all' ? saved : null, history: period === 'all' ? null : saved };
}

export function RankingTab({ user }) {
  // Ranglisten, som den stod sidst (samme visning og landsdel): vises straks, mens der hentes nyt.
  const [known] = useState(() => readKnownRanking(user.id));
  const [players, setPlayers] = useState(known.list?.players || []);
  const [profileById, setProfileById] = useScreenState(`ranking:${user.id}:profiles`, {});
  const [eloHistory, setEloHistory] = useState(known.history?.elo || []);
  const [americanoHistory, setAmericanoHistory] = useState(known.history?.americano || []);
  // Hvilken periode den hentede historik dækker ('' = intet hentet endnu).
  const [historyPeriod, setHistoryPeriod] = useState(known.history ? known.period : '');
  const [initialLoading, setInitialLoading] = useState(!(known.list || known.history));
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(known.list?.hasMore || false);
  const [visibleCount, setVisibleCount] = useState(RANKING_PAGE_SIZE);
  // Placeringen gemmes sammen med den visning, den er talt til (`rankScope`), så en
  // 2v2-placering aldrig bruges på Turnerings-ranglisten, mens den nye hentes.
  const [myRankInfo, setMyRankInfo] = useScreenState(`ranking:${user.id}:my-rank`, null);
  // Antal spillede, der er hentet, og om det er dem alle (så "af N" er endeligt).
  const [rankedCount, setRankedCount] = useState(known.list?.cursor.ranked || 0);
  const [rankedComplete, setRankedComplete] = useState(known.list?.rankedComplete || false);
  const [viewPlayer, setViewPlayer] = useState(null);
  const [rankMode, setRankMode] = useState(known.mode);
  const [period, setPeriod] = useState(known.period);
  // "Hele listen" fra Hjem åbner ranglisten for din landsdel (?region=Nordjylland).
  const [filterArea, setFilterArea] = useState(known.area);

  const profileCursorRef = useRef(RANKING_START_CURSOR);
  const profileFetchGenRef = useRef(0);
  const periodHistoryLoadedRef = useRef('');
  const rankFetchGenRef = useRef(0);
  const prevPeriodRef = useRef(period);
  const prevRankModeRef = useRef(rankMode);
  const prevAreaRef = useRef(filterArea);

  const eloSyncKey = `${user.elo_rating}|${user.games_played}|${user.games_won}`;
  const { bundleLoading: myBundleLoading, profileFresh: myProfileFresh, ratedRows: myRatedRows } =
    useProfileEloBundle(user.id, eloSyncKey);
  const myHistStats = useMemo(() => statsFromEloHistoryRows(myRatedRows, myProfileFresh), [myRatedRows, myProfileFresh]);

  const myAllTimeElo = myHistStats?.elo ?? Math.round(Number(myProfileFresh?.elo_rating ?? user.elo_rating) || 1000);
  const myAllTimeGames = myHistStats?.games ?? (myProfileFresh?.games_played ?? user.games_played ?? 0);
  const myAllTimeWins = myHistStats?.wins ?? (myProfileFresh?.games_won ?? user.games_won ?? 0);

  const myAllTimeAmericanoElo = Math.round(
    Number(myProfileFresh?.americano_elo_rating ?? user.americano_elo_rating) || 1000,
  );
  const myAllTimeAmericanoPlayed = Number(myProfileFresh?.americano_played ?? user.americano_played) || 0;
  const myAllTimeAmericanoWins = Number(myProfileFresh?.americano_wins ?? user.americano_wins) || 0;

  const americanoHistoryForStats = useMemo(
    () =>
      (americanoHistory || []).map((h) => ({
        ...h,
        date: h.created_at,
        match_id: h.tournament_id || h.id,
        result: Number(h.change) > 0 ? 'win' : Number(h.change) < 0 ? 'loss' : 'draw',
      })),
    [americanoHistory],
  );

  const myId = user?.id != null ? String(user.id) : '';
  const isAmericano = rankMode === 'americano';
  const rankScope = `${rankMode}|${filterArea}`;
  const myGlobalRank = myRankInfo?.scope === rankScope ? myRankInfo.rank : null;
  const orderColumn = isAmericano ? 'americano_elo_rating' : 'elo_rating';
  const gamesColumn = isAmericano ? 'americano_played' : 'games_played';
  const myPlayed = isAmericano ? myAllTimeAmericanoPlayed > 0 : myAllTimeGames > 0;

  useEffect(() => {
    try {
      localStorage.setItem('pm-rank-period', period);
    } catch {
      /* ignore */
    }
  }, [period]);

  useEffect(() => {
    try {
      localStorage.setItem('pm-rank-mode', rankMode);
    } catch {
      /* ignore */
    }
  }, [rankMode]);

  const fetchMyAllTimeRank = useCallback(async () => {
    if (!myId || period !== 'all') return;
    rankFetchGenRef.current += 1;
    const gen = rankFetchGenRef.current;
    const setMyGlobalRank = (rank) => {
      // Et ældre, langsomt svar må ikke overskrive et nyere.
      if (gen === rankFetchGenRef.current) setMyRankInfo(rank == null ? null : { scope: rankScope, rank });
    };
    // Uden kampe har man ingen placering (vises som —).
    if (!myPlayed) {
      setMyGlobalRank(0);
      return;
    }
    // Med en landsdel valgt tæller kun spillere derfra, og kun hvis det er din landsdel.
    if (filterArea !== 'all' && canonicalAppRegion(user.area) !== filterArea) {
      setMyGlobalRank(0);
      return;
    }
    const myScore = isAmericano ? myAllTimeAmericanoElo : myAllTimeElo;
    let rankQuery = supabase
      .from('profiles')
      .select('id', { count: 'exact', head: true })
      .gt(gamesColumn, 0)
      .gt(orderColumn, myScore);
    if (filterArea !== 'all') rankQuery = rankQuery.eq('area', filterArea);
    const { count, error } = await rankQuery;
    if (error) {
      console.warn('ranking: my placement', error.message);
      setMyGlobalRank(null);
      return;
    }
    setMyGlobalRank((count ?? 0) + 1);
  }, [myId, period, isAmericano, myPlayed, myAllTimeElo, myAllTimeAmericanoElo, orderColumn, gamesColumn, filterArea, user.area, rankScope, setMyRankInfo]);

  const loadPeriodHistory = useCallback(async (activePeriod) => {
    const cutoff = periodCutoffDate(activePeriod);
    const cutoffStr = formatLocalDateYMD(cutoff);
    const cutoffIso = cutoff.toISOString();
    const [historyData, americanoHistoryData] = await Promise.all([
      supabase
        .from('elo_history')
        .select('user_id, result, change, old_rating, new_rating, date, match_id')
        .gte('date', cutoffStr)
        .order('date', { ascending: false })
        .order('match_id', { ascending: false })
        .limit(PERIOD_HISTORY_LIMIT),
      supabase
        .from('americano_elo_history')
        .select('id, tournament_id, user_id, old_rating, new_rating, change, points, created_at')
        .gte('created_at', cutoffIso)
        .order('created_at', { ascending: false })
        .limit(PERIOD_HISTORY_LIMIT),
    ]);
    if (historyData.error) throw historyData.error;
    if (americanoHistoryData.error) throw americanoHistoryData.error;
    return { elo: historyData.data || [], americano: americanoHistoryData.data || [] };
  }, []);

  const fetchProfilePage = useCallback(
    async (append) => {
      const gen = profileFetchGenRef.current;
      const page = await fetchRankingPage({
        cursor: append ? profileCursorRef.current : RANKING_START_CURSOR,
        pageSize: RANKING_PAGE_SIZE,
        // Med en landsdel valgt hentes kun spillere derfra, så pladserne passer, også
        // når der er flere end én side (før blev kun den hentede side filtreret).
        fetchRanked: async (offset, limit) => {
          let q = supabase
            .from('profiles')
            .select(PROFILE_RANKING_SELECT)
            .gt(gamesColumn, 0);
          if (filterArea !== 'all') q = q.eq('area', filterArea);
          const { data, error } = await q
            .order(orderColumn, { ascending: false })
            .order('id', { ascending: true })
            .range(offset, offset + limit - 1);
          if (error) throw error;
          return data;
        },
        fetchUnranked: async (offset, limit) => {
          let q = supabase
            .from('profiles')
            .select(PROFILE_RANKING_SELECT)
            .or(`${gamesColumn}.is.null,${gamesColumn}.eq.0`);
          if (filterArea !== 'all') q = q.eq('area', filterArea);
          const { data, error } = await q
            .order('full_name', { ascending: true, nullsFirst: false })
            .order('id', { ascending: true })
            .range(offset, offset + limit - 1);
          if (error) throw error;
          return data;
        },
      });
      // Er der skiftet visning, mens siden blev hentet, hører svaret ikke til her længere.
      if (gen !== profileFetchGenRef.current) return;
      setPlayers((prev) => (append ? [...prev, ...page.rows] : page.rows));
      setHasMore(page.hasMore);
      setRankedCount(page.cursor.ranked);
      setRankedComplete(page.rankedComplete);
      profileCursorRef.current = page.cursor;
      if (!append) {
        const key = rankingCacheKey(user.id, { period: 'all', mode: rankMode, area: filterArea });
        writeScreenValue(key, { players: page.rows, hasMore: page.hasMore, rankedComplete: page.rankedComplete, cursor: page.cursor }, null);
        markScreenLoaded(key);
      }
    },
    [orderColumn, gamesColumn, filterArea, rankMode, user.id],
  );

  const loadAllTimeProfiles = useCallback(
    async ({ background = false, silent = false } = {}) => {
      profileFetchGenRef.current += 1;
      const gen = profileFetchGenRef.current;
      setLoadingMore(false);
      if (!silent) setHasMore(false);
      setLoadError(null);
      if (silent) {
        /* listen fra sidst bliver stående, som den er, til de nye tal er her */
      } else if (!background) {
        setInitialLoading(true);
        setPlayers([]);
        profileCursorRef.current = RANKING_START_CURSOR;
      } else {
        setRefreshing(true);
      }
      try {
        await fetchProfilePage(false);
        if (gen === profileFetchGenRef.current) void fetchMyAllTimeRank();
      } catch (e) {
        console.error(e);
        if (gen === profileFetchGenRef.current) {
          setLoadError('Kunne ikke hente ranking. Tjek din forbindelse og prøv igen.');
        }
      } finally {
        if (gen === profileFetchGenRef.current) {
          setInitialLoading(false);
          setRefreshing(false);
        }
      }
    },
    [fetchProfilePage, fetchMyAllTimeRank],
  );

  // activePeriod er MED VILJE uden standardvaerdi. Tidligere stod der
  // `activePeriod = period`, men deps er kun [loadPeriodHistory], som ikke
  // aendrer sig naar perioden skifter. Standardvaerdien laeste derfor en
  // forael'det 'period' fra foerste render, og periodCutoffDate() falder
  // tilbage til "denne maaned" for alt andet end 'week' - saa uge-ranglisten
  // kunne stille genindlaese maanedstal. Alle kaldere sender perioden selv.
  const ensurePeriodHistory = useCallback(
    async ({ background = false, silent = false, activePeriod, force = false } = {}) => {
      if (!activePeriod) return;
      if (!force && periodHistoryLoadedRef.current === activePeriod) return;
      profileFetchGenRef.current += 1;
      const gen = profileFetchGenRef.current;
      setLoadError(null);
      if (silent) { /* tallene fra sidst bliver stående */ } else if (!background) setInitialLoading(true);
      else setRefreshing(true);
      try {
        const history = await loadPeriodHistory(activePeriod);
        // Skift mellem Uge og Måned: kun svaret på det seneste valg må vises.
        if (gen !== profileFetchGenRef.current) return;
        setEloHistory(history.elo);
        setAmericanoHistory(history.americano);
        setHistoryPeriod(activePeriod);
        periodHistoryLoadedRef.current = activePeriod;
        const key = rankingCacheKey(user.id, { period: activePeriod });
        writeScreenValue(key, history, null);
        markScreenLoaded(key);
      } catch (e) {
        console.error(e);
        if (gen === profileFetchGenRef.current) {
          setLoadError('Kunne ikke hente ranking. Tjek din forbindelse og prøv igen.');
        }
      } finally {
        if (gen === profileFetchGenRef.current) {
          setInitialLoading(false);
          setRefreshing(false);
        }
      }
    },
    [loadPeriodHistory, user.id],
  );

  const resetAndLoad = useCallback(async () => {
    profileFetchGenRef.current += 1;
    setLoadingMore(false);
    setHasMore(false);
    setVisibleCount(RANKING_PAGE_SIZE);
    setProfileById({});
    profileCursorRef.current = RANKING_START_CURSOR;
    setMyRankInfo(null);
    setLoadError(null);
    periodHistoryLoadedRef.current = '';
    setEloHistory([]);
    setAmericanoHistory([]);
    setHistoryPeriod('');
    if (period === 'all') {
      await loadAllTimeProfiles({ background: false });
    } else {
      await ensurePeriodHistory({ background: false, activePeriod: period });
    }
  }, [period, loadAllTimeProfiles, ensurePeriodHistory, setMyRankInfo, setProfileById]);

  const showsKnownRef = useRef(Boolean(known.list || known.history));
  useEffect(() => {
    periodHistoryLoadedRef.current = '';
    if (showsKnownRef.current) {
      // Listen fra sidst står der allerede: hent nyt stille, uden at tømme den.
      showsKnownRef.current = false;
      if (period === 'all') void loadAllTimeProfiles({ silent: true });
      else void ensurePeriodHistory({ silent: true, activePeriod: period });
      return;
    }
    setEloHistory([]);
    setAmericanoHistory([]);
    setHistoryPeriod('');
    setVisibleCount(RANKING_PAGE_SIZE);
    if (period === 'all') {
      void loadAllTimeProfiles({ background: false });
    } else {
      void ensurePeriodHistory({ background: false, activePeriod: period });
    }
    // Kun ved ELO-sync — ikke ved skift mellem uge/måned/alle tider
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eloSyncKey]);

  useEffect(() => {
    if (prevPeriodRef.current === period) return;
    prevPeriodRef.current = period;
    setVisibleCount(RANKING_PAGE_SIZE);
    setMyRankInfo(null);
    if (period === 'all') {
      void loadAllTimeProfiles({ background: players.length > 0 });
    } else {
      periodHistoryLoadedRef.current = '';
      void ensurePeriodHistory({ background: true, activePeriod: period });
    }
  }, [period, loadAllTimeProfiles, ensurePeriodHistory, players.length, setMyRankInfo]);

  useEffect(() => {
    if (prevRankModeRef.current === rankMode) return;
    prevRankModeRef.current = rankMode;
    setVisibleCount(RANKING_PAGE_SIZE);
    if (period === 'all') void loadAllTimeProfiles({ background: true });
  }, [rankMode, period, loadAllTimeProfiles]);

  // Ny landsdel: hent "Alle tider" igen for den landsdel (uge/måned filtreres som før).
  useEffect(() => {
    if (prevAreaRef.current === filterArea) return;
    prevAreaRef.current = filterArea;
    setVisibleCount(RANKING_PAGE_SIZE);
    setMyRankInfo(null);
    if (period === 'all') void loadAllTimeProfiles({ background: players.length > 0 });
  }, [filterArea, period, loadAllTimeProfiles, players.length, setMyRankInfo]);

  useEffect(() => {
    if (period === 'all' && !myBundleLoading && myId) {
      void fetchMyAllTimeRank();
    }
  }, [period, myBundleLoading, myId, fetchMyAllTimeRank, myAllTimeElo, myAllTimeAmericanoElo, isAmericano]);

  useEffect(() => {
    let lastVisFetch = 0;
    const throttleMs = 120000;
    const onVis = () => {
      if (document.visibilityState !== 'visible') return;
      const now = Date.now();
      if (now - lastVisFetch < throttleMs) return;
      lastVisFetch = now;
      if (period === 'all') void loadAllTimeProfiles({ background: true });
      else void ensurePeriodHistory({ background: true, activePeriod: period, force: true });
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [period, loadAllTimeProfiles, ensurePeriodHistory]);

  const periodRankList = useMemo(() => {
    // Ugens kampe må ikke stå under "Måned" (eller omvendt), mens den nye periode hentes.
    if (period === 'all' || historyPeriod !== period) return [];

    const cutoffStr = formatLocalDateYMD(periodCutoffDate(period));

    if (isAmericano) {
      const periodStats = {};
      americanoHistoryForStats.forEach((h) => {
        if (h.old_rating == null || h.match_id == null) return;
        const rowDay = eloHistoryRowDateKey(h);
        if (rowDay == null || rowDay < cutoffStr) return;
        const uid = String(h.user_id);
        if (!periodStats[uid]) periodStats[uid] = { change: 0, games: 0, wins: 0, points: 0 };
        periodStats[uid].change += Number(h.change) || 0;
        periodStats[uid].games += 1;
        periodStats[uid].wins += Number(h.change) > 0 ? 1 : 0;
        periodStats[uid].points += Number(h.points) || 0;
      });

      return Object.entries(periodStats)
        .filter(([, s]) => s.games > 0)
        .map(([id, stats]) => ({
          id,
          score: stats.change,
          periodGames: stats.games,
          periodWins: stats.wins,
          periodPoints: stats.points,
        }))
        .sort((a, b) => b.score - a.score)
        .map((row, index) => ({ ...row, _globalRank: index + 1 }));
    }

    const periodStats = {};
    eloHistory.forEach((h) => {
      if (h.old_rating == null || h.match_id == null) return;
      const rowDay = eloHistoryRowDateKey(h);
      if (rowDay == null || rowDay < cutoffStr) return;
      const uid = String(h.user_id);
      if (!periodStats[uid]) periodStats[uid] = { change: 0, games: 0, wins: 0, points: 0 };
      periodStats[uid].change += Number(h.change) || 0;
      periodStats[uid].games += 1;
      if (h.result === 'win') periodStats[uid].wins += 1;
    });

    return Object.entries(periodStats)
      .filter(([, s]) => s.games > 0)
      .map(([id, stats]) => ({
        id,
        score: stats.change,
        periodGames: stats.games,
        periodWins: stats.wins,
        periodPoints: 0,
      }))
      .sort((a, b) => b.score - a.score)
      .map((row, index) => ({ ...row, _globalRank: index + 1 }));
  }, [period, historyPeriod, isAmericano, americanoHistoryForStats, eloHistory]);

  // Med en landsdel valgt skal alle ugens/månedens spillere hentes, før der kan sorteres
  // fra. Ellers manglede spillere fra landsdelen, når der var flere end én side.
  const periodVisibleCount = filterArea === 'all' ? visibleCount : periodRankList.length;

  useEffect(() => {
    if (period === 'all') return undefined;

    const slice = periodRankList.slice(0, periodVisibleCount);
    const missing = slice.map((r) => r.id).filter((id) => !profileById[String(id)]);
    if (missing.length === 0) {
      setHasMore(periodVisibleCount < periodRankList.length);
      return undefined;
    }

    let cancelled = false;
    (async () => {
      try {
        const rows = await fetchRowsInChunks(supabase, 'profiles', 'id', missing, PROFILE_RANKING_SELECT);
        if (cancelled) return;
        setProfileById((prev) => {
          const next = { ...prev };
          for (const row of rows) {
            if (row?.id != null) next[String(row.id)] = row;
          }
          // En profil, der ikke findes længere, får en tom plads. Ellers blev den hentet igen og igen.
          for (const id of missing) {
            if (!next[String(id)]) next[String(id)] = { id, full_name: 'Spiller', name: 'Spiller' };
          }
          return next;
        });
        setHasMore(periodVisibleCount < periodRankList.length);
      } catch (e) {
        console.error(e);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [period, periodRankList, periodVisibleCount, profileById, setProfileById]);

  const buildAllTimeRanking = useCallback(
    (list) =>
      list
        .map((p) => {
          const pid = String(p.id);
          const isMe = myId && pid === myId;
          const isMeReady = isMe && !myBundleLoading;

          return {
            ...p,
            _globalRank: p._globalRank,
            score: isAmericano
              ? isMeReady
                ? myAllTimeAmericanoElo
                : Math.round(Number(p.americano_elo_rating) || 1000)
              : isMeReady
                ? myAllTimeElo
                : Math.round(Number(p.elo_rating) || 1000),
            periodGames: isAmericano
              ? isMeReady
                ? myAllTimeAmericanoPlayed
                : Number(p.americano_played) || 0
              : isMeReady
                ? myAllTimeGames
                : Number(p.games_played) || 0,
            periodWins: isAmericano
              ? isMeReady
                ? myAllTimeAmericanoWins
                : Number(p.americano_wins) || 0
              : isMeReady
                ? myAllTimeWins
                : Number(p.games_won) || 0,
            periodPoints: 0,
          };
        }),
    [
      isAmericano,
      myAllTimeAmericanoElo,
      myAllTimeAmericanoPlayed,
      myAllTimeAmericanoWins,
      myAllTimeElo,
      myAllTimeGames,
      myAllTimeWins,
      myBundleLoading,
      myId,
    ],
  );

  const sorted = useMemo(() => {
    if (period === 'all') {
      return buildAllTimeRanking(players);
    }
    return periodRankList.slice(0, periodVisibleCount).map((row) => {
      const p = profileById[String(row.id)] || { id: row.id, full_name: 'Spiller', name: 'Spiller' };
      return { ...p, ...row, _globalRank: row._globalRank };
    });
  }, [period, players, buildAllTimeRanking, periodRankList, periodVisibleCount, profileById]);

  const totalRanked = period === 'all' ? null : periodRankList.length;

  const displaySorted = useMemo(
    () => filterArea === 'all' ? sorted : sorted.filter((p) => canonicalAppRegion(p.area) === filterArea),
    [sorted, filterArea],
  );

  const userRank = useMemo(() => {
    if (filterArea !== 'all') {
      const idx = displaySorted.findIndex((p) => String(p.id) === myId);
      if (idx >= 0) return displaySorted[idx]._unranked ? 0 : idx + 1;
      // Ikke på de hentede sider endnu: pladsen i landsdelen er talt i databasen.
      return period === 'all' && myGlobalRank != null ? myGlobalRank : 0;
    }
    if (period === 'all' && myGlobalRank != null) return myGlobalRank;
    const idx = sorted.findIndex((p) => String(p.id) === myId);
    if (idx >= 0) return sorted[idx]._unranked ? 0 : idx + 1;
    if (period !== 'all') {
      const globalIdx = periodRankList.findIndex((r) => String(r.id) === myId);
      return globalIdx >= 0 ? globalIdx + 1 : 0;
    }
    return 0;
  }, [period, myGlobalRank, sorted, displaySorted, filterArea, myId, periodRankList]);

  const userEntry = useMemo(() => {
    const inList = sorted.find((p) => String(p.id) === myId);
    if (inList) return inList;
    if (period === 'all') {
      return buildAllTimeRanking([user])[0];
    }
    const row = periodRankList.find((r) => String(r.id) === myId);
    if (!row) return null;
    const p = profileById[myId] || user;
    return { ...p, ...row };
  }, [sorted, myId, period, user, buildAllTimeRanking, periodRankList, profileById]);

  const displayScore =
    period === 'all'
      ? myBundleLoading
        ? null
        : isAmericano
          ? myAllTimeAmericanoElo
          : myAllTimeElo
      : userEntry?.score || 0;

  // Rank change tracking using localStorage (global/all-area only)
  // v3: ældre versioner kunne gemme placeringen fra en anden fane, så de bruges ikke.
  const rankStorageKey = myId ? `pm_prevrank_v3_${myId}_${rankMode}_${period}` : null;
  const [countryRankChange, setRankChange] = useState(0);
  // Bevægelsen er målt for hele landet og vises derfor ikke, når en landsdel er valgt.
  const rankChange = filterArea === 'all' ? countryRankChange : 0;
  const rankProcessedKeyRef = useRef('');

  // Først når tallene hører til den valgte visning, må placeringen gemmes og sammenlignes.
  // Ellers blev 2v2-placeringen gemt som Turnerings-placering, når man skiftede fane.
  const rankReady = period === 'all' ? myGlobalRank != null : historyPeriod === period;

  useEffect(() => {
    if (rankProcessedKeyRef.current !== rankStorageKey) setRankChange(0);
    if (!rankStorageKey || !rankReady || userRank <= 0 || myBundleLoading || filterArea !== 'all') return;
    if (rankProcessedKeyRef.current === rankStorageKey) return; // already processed this key
    rankProcessedKeyRef.current = rankStorageKey;
    try {
      const stored = parseInt(localStorage.getItem(rankStorageKey) || '0', 10) || 0;
      if (stored > 0 && stored !== userRank) setRankChange(stored - userRank);
      localStorage.setItem(rankStorageKey, String(userRank));
    } catch { /* ignore */ }
  }, [rankStorageKey, rankReady, userRank, myBundleLoading, filterArea]);

  const loadMore = useCallback(async () => {
    if (loadingMore || !hasMore) return;
    setLoadingMore(true);
    try {
      if (period === 'all') {
        await fetchProfilePage(true);
      } else {
        setVisibleCount((n) => Math.min(n + RANKING_PAGE_SIZE, periodRankList.length));
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoadingMore(false);
    }
  }, [loadingMore, hasMore, period, fetchProfilePage, periodRankList.length]);

  const rankModeLabel = isAmericano ? TOURNAMENT_MODE_LABEL : '2v2';

  const periodLabels = {
    week: 'Denne uge',
    month: 'Denne måned',
    all: 'Alle tider',
  };

  const periodInfo = {
    week: 'Nulstilles hver mandag',
    month: 'Nulstilles d. 1 i måneden',
    all: isAmericano ? TOURNAMENT_RANKING_ALL_TIME : `Samlet ${TWO_V_TWO_ELO_LABEL}`,
  };

  const areaRankedCount = displaySorted.filter((p) => !p._unranked).length;
  const rankTotalLabel =
    period === 'all'
      ? rankedComplete
        ? String(rankedCount)
        : `${rankedCount}+`
      : String(totalRanked ?? displaySorted.length);

  const rankModeTabs = [
    { id: '2v2', label: TWO_V_TWO_ELO_LABEL },
    { id: 'americano', label: TOURNAMENT_ELO_LABEL },
  ];
  const periodTabs = [
    { id: 'week', label: 'Uge' },
    { id: 'month', label: 'Måned' },
    { id: 'all', label: 'Alle tider' },
  ];

  const waitingForPeriod = period !== 'all' && historyPeriod !== period && !loadError;
  const showInitialLoader = (initialLoading || waitingForPeriod) && sorted.length === 0;
  // Står du allerede i listen (top 3 eller rækkerne under)? Så vises "Dig"-kortet ikke.
  const meInList = displaySorted.some((p) => String(p.id) === myId);
  const renderRankChange = () => (
    <div style={{ fontSize: 11, fontWeight: 600, color: rankChange > 0 ? theme.green : theme.loss, marginTop: 1 }}>
      {rankChange > 0
        ? <><TrendingUp size={13} aria-hidden style={{ verticalAlign: '-2px' }} /> {countLabel(rankChange, 'plads', 'pladser')}</>
        : <><TrendingDown size={13} aria-hidden style={{ verticalAlign: '-2px' }} /> {countLabel(Math.abs(rankChange), 'plads', 'pladser')}</>}
    </div>
  );
  // Podiet kræver tre, der har spillet; de står øverst i listen.
  const hasPodium = period === 'all' && !showInitialLoader && areaRankedCount >= 3;

  const renderPod = (p, place) => {
    const isFirst = place === 1;
    const isMe = String(p.id) === myId;
    const avatarSize = isFirst ? 62 : 50;
    const emojiSize = isFirst ? '19px' : '15px';
    const firstName = (p.full_name || p.name || 'Spiller').split(' ')[0];
    return (
      <div
        key={`pod-${p.id}`}
        onClick={() => !isMe && setViewPlayer(p)}
        onKeyDown={(e) => { if (!isMe && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); setViewPlayer(p); } }}
        role={isMe ? undefined : 'button'}
        tabIndex={isMe ? undefined : 0}
        style={{ flex: 1, textAlign: 'center', cursor: isMe ? 'default' : 'pointer' }}
      >
        <AvatarCircle
          avatar={p.avatar} name={p.full_name || p.name}
          size={avatarSize}
          emojiSize={emojiSize}
          alt={`${p.full_name || p.name || 'Spiller'} avatar`}
          style={{ margin: '0 auto 7px', color: 'var(--pm-on-accent)', border: `2.5px solid ${isFirst ? 'var(--pm-lime)' : 'rgba(255,255,255,0.35)'}` }}
        />
        <b style={{ display: 'block', fontSize: 14, fontWeight: 700, color: 'var(--pm-on-accent)' }}>
          {firstName}{isMe ? <span style={{ fontWeight: 500, opacity: 0.8 }}> (dig)</span> : null}
        </b>
        {/* ELO stod før både her og i det store tal nedenunder (podiet vises kun
            for "Alle tider", hvor score er ELO), og "Niveau" brød over to linjer. */}
        {p.level ? (
          <span style={{ display: 'block', fontSize: 12, color: 'var(--pm-hero-subtitle)', whiteSpace: 'nowrap' }}>
            Niveau {formatPlaytomicLevel(p.level)}
          </span>
        ) : null}
        <div style={{ fontFamily: 'var(--pm-font-display)', fontSize: isFirst ? 24 : 20, fontWeight: 800, letterSpacing: '-0.02em', marginTop: 3, color: 'var(--pm-on-accent)', whiteSpace: 'nowrap' }}>
          {p.score}
          <span style={{ fontFamily: 'var(--pm-font)', fontSize: 12, fontWeight: 600, letterSpacing: 0, color: 'var(--pm-hero-subtitle)' }}> ELO</span>
        </div>
        <div style={{
          width: 22, height: 22, borderRadius: '50%',
          background: isFirst ? 'var(--pm-lime)' : 'rgba(255,255,255,0.14)',
          color: isFirst ? 'var(--pm-on-lime)' : 'var(--pm-on-accent)',
          fontSize: 12, fontWeight: 800,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          margin: '7px auto 0',
        }}>
          {place}
        </div>
      </div>
    );
  };

  return (
    <div>
      {/* Toplinjen har kun titel og de runde knapper, som paa de andre sider. Regionen
          vaelges nu nede ved perioden, saa titlen ikke bliver afkortet (ejeren 16. dec. 2026). */}
      <ScreenHeader title="Rangliste" back="mobile" />

      {loadError && sorted.length === 0 ? (
        <div className="pm-state-card pm-state-card--error" style={{ marginBottom: '16px' }}>
          <div className="pm-state-icon" aria-hidden="true"><AlertTriangle size={24} /></div>
          <div className="pm-state-title">Kunne ikke hente ranking</div>
          <div className="pm-state-copy">{loadError}</div>
          <div className="pm-state-actions">
            <button type="button" onClick={() => void resetAndLoad()} style={{ ...btn(true), fontSize: '13px' }}>
              Prøv igen
            </button>
          </div>
        </div>
      ) : loadError ? (
        <div
          className="pm-ui-card"
          style={{
            padding: '12px 14px',
            marginBottom: '14px',
            border: `1px solid ${theme.warm}`,
            background: theme.warmBg,
            fontSize: '12px',
            color: theme.textMid,
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: '10px',
          }}
        >
          <span>{loadError}</span>
          <button type="button" onClick={() => void resetAndLoad()} style={{ ...btn(false), padding: '6px 12px', fontSize: '12px' }}>
            Prøv igen
          </button>
        </div>
      ) : null}

      <TabbedFilterCard
        tabs={rankModeTabs}
        value={rankMode}
        onTabChange={setRankMode}
        tabAriaLabel="Ranking-type"
        cardClassName="pm-ui-card pm-kampe-controls pm-filter-card"
        tabsClassName="pm-kampe-segment pm-filter-card-tabs"
        cardStyle={{ marginBottom: '10px' }}
      />

      <div className="pm-rank-filter-row">
        <PillTabs
          tabs={periodTabs}
          value={period}
          onChange={setPeriod}
          ariaLabel="Ranking-periode"
          size="sm"
          className="pm-rank-period"
        />
        {/* Rund valg-knap med telefonens egen vaelger (en usynlig <select> ligger ovenpaa). */}
        <label className={`pm-select-pill pm-rank-region${filterArea !== 'all' ? ' is-active' : ''}`}>
          <span className="pm-select-pill-value">{filterArea === 'all' ? 'Hele landet' : filterArea}</span>
          <ChevronDown size={16} aria-hidden />
          <select
            value={filterArea}
            onChange={(e) => setFilterArea(e.target.value)}
            aria-label="Vælg region"
          >
            <option value="all">Hele landet</option>
            {REGIONS.map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
        </label>
      </div>

      <div style={{ fontSize: '12px', color: theme.textLight, marginBottom: '16px', textAlign: 'center' }}>
        {rankModeLabel} · {periodLabels[period]} · {periodInfo[period]}
      </div>

      <div
        className="pm-rank-body"
        style={{
          opacity: refreshing ? 0.72 : 1,
          transition: 'opacity 0.15s ease',
          pointerEvents: refreshing ? 'none' : undefined,
        }}
      >
      {!hasPodium && (
      <div className="pm-rank-hero">
        <div className="pm-rank-hero-kicker">
          Din placering · {rankModeLabel} · {periodLabels[period]}
        </div>
        <div className="pm-rank-hero-inner">
          <div>
            <span className="pm-v4-num" style={{ fontSize: 'clamp(44px,11vw,56px)' }}>
              {period === 'all' && myBundleLoading ? '…' : userRank > 0 ? `#${userRank}` : '—'}
            </span>
            <span style={{ fontSize: '14px', marginLeft: '8px', opacity: 0.6 }}>
              {period === 'all' && myBundleLoading
                ? ''
                : userRank > 0 && (totalRanked != null || displaySorted.length > 0)
                  ? `af ${filterArea !== 'all' && period !== 'all' ? areaRankedCount : period === 'all' && myGlobalRank != null ? rankTotalLabel : totalRanked ?? displaySorted.length}`
                  : ''}
            </span>
          </div>
          <div className="pm-rank-hero-elo">
            <div className="pm-v4-num" style={{ fontSize: 'clamp(28px,7vw,34px)' }}>
              {period === 'all' && displayScore === null
                ? '…'
                : period === 'all'
                  ? displayScore
                  : displayScore > 0
                    ? `+${displayScore}`
                    : displayScore}
            </div>
            <div style={{ fontSize: '11px', opacity: 0.65 }}>
              {period === 'all' ? (isAmericano ? TOURNAMENT_ELO_LABEL : TWO_V_TWO_ELO_LABEL) : 'ELO-ændring'}
            </div>
          </div>
        </div>

        {period === 'all' && displayScore != null && (
          <div style={{ marginTop: '14px', background: 'rgba(255,255,255,0.15)', borderRadius: '6px', height: '6px' }}>
            <div
              style={{
                width: `${Math.min((displayScore / 2000) * 100, 100)}%`,
                height: '100%',
                background: 'var(--pm-lime)',
                borderRadius: '6px',
              }}
            />
          </div>
        )}

        {userEntry && (period !== 'all' || !myBundleLoading) && (
          <div style={{ marginTop: '12px', fontSize: '12px', opacity: 0.7 }}>
            {isAmericano
              ? period === 'all'
                ? `${userEntry.periodGames} Americano/Mexicano · ${userEntry.periodWins} vundne runder`
                : `${userEntry.periodGames} Americano/Mexicano · ${userEntry.periodPoints || 0} point`
              : `${kampeLabel(userEntry.periodGames)} · ${sejreLabel(userEntry.periodWins)}`}
          </div>
        )}
        {rankChange !== 0 && (
          <div style={{ marginTop: '8px', fontSize: '11px', fontWeight: 600, color: rankChange > 0 ? 'var(--pm-success-border)' : 'var(--pm-danger-border)' }}>
            {rankChange > 0 ? <><TrendingUp size={13} aria-hidden style={{ verticalAlign: '-2px' }} /> {countLabel(rankChange, 'plads', 'pladser')}</> : <><TrendingDown size={13} aria-hidden style={{ verticalAlign: '-2px' }} /> {countLabel(Math.abs(rankChange), 'plads', 'pladser')}</>}
          </div>
        )}
      </div>
      )}

      {/* Podium – top 3, only shown for 'all' period */}
      {hasPodium && (
        <div style={{
          margin: '14px 0 0',
          borderRadius: 'var(--pm-radius-lg)',
          padding: '18px 14px 14px',
          background: 'var(--pm-ink)',
          color: 'var(--pm-on-accent)',
          display: 'flex',
          alignItems: 'flex-end',
          gap: 10,
        }}>
          {renderPod(displaySorted[1], 2)}
          {renderPod(displaySorted[0], 1)}
          {renderPod(displaySorted[2], 3)}
        </div>
      )}

      {showInitialLoader ? (
        <div className="pm-state-card" style={{ textAlign: 'center', padding: '32px 20px' }}>
          <div className="pm-state-copy" style={{ color: theme.textLight, fontSize: '14px' }}>
            Indlæser ranking...
          </div>
        </div>
      ) : loadError && displaySorted.length === 0 ? null : displaySorted.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '48px 20px', color: theme.textLight }}>
          <div style={{ fontSize: '32px', marginBottom: '12px' }}>📊</div>
          <div style={{ fontSize: '15px', fontWeight: 600, color: theme.text, marginBottom: '6px' }}>
            {filterArea !== 'all'
              ? `Ingen spillere i ${filterArea} endnu`
              : period === 'week'
                ? isAmericano
                  ? TOURNAMENT_RANKING_EMPTY_WEEK
                  : 'Ingen kampe denne uge endnu'
                : period === 'month'
                  ? isAmericano
                    ? TOURNAMENT_RANKING_EMPTY_MONTH
                    : 'Ingen kampe denne måned endnu'
                  : 'Ingen spillere fundet'}
          </div>
          <div style={{ fontSize: '13px', lineHeight: 1.5 }}>
            {filterArea !== 'all'
              ? 'Prøv en anden region, eller vælg "Hele landet".'
              : isAmericano
                ? TOURNAMENT_RANKING_CTA
                : 'Spil en kamp for at komme på ranglisten!'}
          </div>
        </div>
      ) : (() => {
        const listPlayers = hasPodium ? displaySorted.slice(3) : displaySorted;
        if (listPlayers.length === 0) return null;
        return (
          <div style={{
            background: theme.surface,
            border: `1px solid ${theme.border}`,
            // Samme bredde og hjoerner som kortet med top 3 (ejeren 16. dec. 2026).
            borderRadius: 'var(--pm-radius-lg)',
            margin: '13px 0 0',
            padding: '4px 2px',
            overflow: 'hidden',
          }}>
            {listPlayers.map((p, sliceIdx) => {
              const me = String(p.id) === myId;
              const score = p.score;
              const isPositive = period !== 'all' && score > 0;
              const isNegative = period !== 'all' && score < 0;
              const place = filterArea !== 'all'
                ? (hasPodium ? sliceIdx + 4 : sliceIdx + 1)
                : (p._globalRank ?? (hasPodium ? sliceIdx + 4 : sliceIdx + 1));
              const isLast = sliceIdx === listPlayers.length - 1;
              const unranked = Boolean(p._unranked);
              const firstUnranked = unranked && (sliceIdx === 0 || !listPlayers[sliceIdx - 1]._unranked);
              return (
                <div key={p.id}>
                  {firstUnranked && (
                    <div
                      className="pm-rank-unranked-head"
                      style={{
                        padding: '14px 14px 8px',
                        background: theme.surfaceAlt,
                      }}
                    >
                      <div style={{ fontSize: 13, fontWeight: 700, color: theme.text }}>Har ikke spillet endnu</div>
                      <div style={{ fontSize: 12, color: theme.textMid, marginTop: 2 }}>Får en placering efter første kamp</div>
                    </div>
                  )}
                  <div
                    onClick={() => !me && setViewPlayer(p)}
                    onKeyDown={(e) => {
                      if (!me && (e.key === 'Enter' || e.key === ' ')) {
                        e.preventDefault();
                        setViewPlayer(p);
                      }
                    }}
                    role={me ? undefined : 'button'}
                    tabIndex={me ? undefined : 0}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 11,
                      padding: '11px 14px',
                      background: me ? theme.surfaceMuted : 'transparent',
                      cursor: me ? 'default' : 'pointer',
                      borderLeft: undefined,
                    }}
                  >
                    <div style={{
                      width: 24, textAlign: 'center', fontWeight: 700,
                      fontSize: 13, color: me ? theme.text : theme.textMid, flexShrink: 0,
                    }}>
                      {unranked ? '–' : place}
                    </div>
                    <AvatarCircle
                      avatar={p.avatar} name={p.full_name || p.name}
                      size={36}
                      emojiSize="12px"
                      alt={`${p.full_name || p.name || 'Spiller'} avatar`}
                      style={{ background: theme.surfaceAlt, border: `1px solid ${theme.border}`, flexShrink: 0 }}
                    />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 14, fontWeight: 600, letterSpacing: '-0.01em', wordBreak: 'break-word' }}>
                        {p.full_name || p.name}{me ? ' (dig)' : ''}
                      </div>
                      <div style={{ fontSize: 11, color: theme.textLight, marginTop: 1 }}>
                        {isAmericano
                          ? period === 'all'
                            ? `${p.area || '?'} · ${p.periodGames} Americano/Mexicano`
                            : `${p.periodGames} Americano/Mexicano · ${p.periodPoints || 0} point`
                          : period === 'all'
                            ? unranked
                              ? [p.area, p.level ? `Niveau ${formatPlaytomicLevel(p.level)}` : null].filter(Boolean).join(' · ')
                              : [p.level ? `Niveau ${formatPlaytomicLevel(p.level)}` : null, kampeLabel(p.periodGames)].filter(Boolean).join(' · ')
                            : `${kampeLabel(p.periodGames)} · ${sejreLabel(p.periodWins)}`}
                      </div>
                    </div>
                    <div style={{ textAlign: 'right', flexShrink: 0 }}>
                      <div style={{
                        fontSize: 14, fontWeight: 700,
                        color: period === 'all'
                          ? theme.text
                          : isPositive ? theme.green : isNegative ? theme.loss : theme.textLight,
                      }}>
                        {unranked ? null : period === 'all' ? score : score > 0 ? `+${score}` : score}
                      </div>
                      {/* Din bevægelse siden sidst står i din egen række (før i et ekstra "Dig"-kort). */}
                      {me && !unranked && rankChange !== 0 ? renderRankChange() : null}
                    </div>
                  </div>
                  {!isLast && <div style={{ height: 1, background: theme.border, margin: '0 14px' }} />}
                </div>
              );
            })}
          </div>
        );
      })()}

      {hasMore && sorted.length > 0 && (filterArea === 'all' || period === 'all') && (
        <button
          type="button"
          onClick={() => void loadMore()}
          disabled={loadingMore || refreshing}
          style={{
            ...btn(false),
            width: '100%',
            marginTop: '16px',
            justifyContent: 'center',
            padding: '12px 16px',
            fontSize: '13px',
            fontWeight: 700,
          }}
        >
          {loadingMore ? 'Indlæser…' : `Indlæs ${RANKING_PAGE_SIZE} flere`}
        </button>
      )}

      {/* "Dig"-kortet vises kun, når du ikke selv står i listen ovenfor (ejeren 16. dec.
          2026: før stod du to gange, i listen og i et kort nederst). */}
      {hasPodium && userRank > 0 && !myBundleLoading && userEntry && !meInList && (
        <div style={{
          margin: '12px 0 18px',
          background: theme.surface,
          borderRadius: 'var(--pm-radius-lg)',
          border: `1.5px solid ${theme.text}`,
          padding: '11px 14px',
          display: 'flex',
          alignItems: 'center',
          gap: 11,
        }}>
          <div style={{ width: 24, textAlign: 'center', fontWeight: 700, fontSize: 13, color: theme.text, flexShrink: 0 }}>
            {userRank}
          </div>
          <AvatarCircle
            avatar={userEntry.avatar} name={userEntry.full_name || userEntry.name}
            size={36}
            emojiSize="12px"
            style={{ background: theme.surfaceAlt, border: `1px solid ${theme.border}`, flexShrink: 0 }}
          />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 14, fontWeight: 600, letterSpacing: '-0.01em' }}>
              Dig
            </div>
            <div style={{ fontSize: 11, color: theme.textLight, marginTop: 1 }}>
              {isAmericano
                ? `${userEntry.periodGames || 0} Americano/Mexicano`
                : [userEntry.level ? `Niveau ${formatPlaytomicLevel(userEntry.level)}` : null, kampeLabel(userEntry.periodGames || 0)].filter(Boolean).join(' · ')}
            </div>
          </div>
          <div style={{ textAlign: 'right', flexShrink: 0 }}>
            <div style={{ fontSize: 14, fontWeight: 700, color: theme.text }}>
              {period === 'all' ? displayScore : displayScore > 0 ? `+${displayScore}` : displayScore}
            </div>
            {rankChange !== 0 ? renderRankChange() : null}
          </div>
        </div>
      )}
      </div>

      {viewPlayer && <PlayerProfileModal player={viewPlayer} onClose={() => setViewPlayer(null)} />}
    </div>
  );
}
