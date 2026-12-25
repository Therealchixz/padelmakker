import { useState, useEffect, useCallback, useRef } from 'react';
import { supabase } from './supabase';
import { readScreenValue, useScreenState } from './screenCache.js';
import { normalizeProfileRow } from './profileUtils';
import { PROFILE_SAFE_SELECT } from './profileQueries';
import {
  compareEloHistoryChronological as compareEloHistoryChronologicalPure,
  currentEloFromSortedHistory as currentEloFromSortedHistoryPure,
  eloHistoryTimeMs as eloHistoryTimeMsPure,
  filterRatedEloHistoryRows as filterRatedEloHistoryRowsPure,
  sortEloHistoryChronological as sortEloHistoryChronologicalPure,
  statsFromEloHistoryRows as statsFromEloHistoryRowsPure,
  winStreaksFromEloHistory as winStreaksFromEloHistoryPure,
} from './eloHistoryMath';
import { rankPartnerOpponentRelations } from './partnerOpponentRanking';
import { fetchRowsInChunks } from './supabaseChunkFetch';

export { MIN_RELATION_GAMES_TOGETHER, rankPartnerOpponentRelations } from './partnerOpponentRanking';

/** Samme filter som ELO-graf / streak (kun rigtige kampe med rating). */
export function filterRatedEloHistoryRows(rows) {
  return filterRatedEloHistoryRowsPure(rows);
}

/** Kronologi: dato → created_at → match_id → id (undgår at "seneste" række bliver forkert). */
export function eloHistoryTimeMs(h) {
  return eloHistoryTimeMsPure(h);
}

export function compareEloHistoryChronological(a, b) {
  return compareEloHistoryChronologicalPure(a, b);
}

export function sortEloHistoryChronological(rows) {
  return sortEloHistoryChronologicalPure(rows);
}

/**
 * Nuværende ELO = rating før første kamp i listen + sum af alle `change`.
 * Matcher uge/måned-ranking (som summerer `change`) og ignorerer `new_rating`,
 * som i nogle DB-rækker kan være ét skridt bagud eller forkert.
 */
export function currentEloFromSortedHistory(sorted) {
  return currentEloFromSortedHistoryPure(sorted);
}

/** Nuværende ELO (fra profilen, når den er med) + kampe/sejre fra elo_history. null hvis ingen rækker. */
export function statsFromEloHistoryRows(rows, profile = null) {
  return statsFromEloHistoryRowsPure(rows, profile);
}

/** Kræver rækker med `date` og `result` ("win" / andet). Sorterer kronologisk internt. */
export function winStreaksFromEloHistory(raw) {
  return winStreaksFromEloHistoryPure(raw);
}

export function formatEloHistoryDate(dateStr) {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return String(dateStr);
  return d.toLocaleDateString('da-DK', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
}

/** Kalenderdato YYYY-MM-DD i **lokal** tid (ikke UTC via toISOString — bruges til uge/måned ranking). */
export function formatLocalDateYMD(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** elo_history.date (date eller timestamptz) → YYYY-MM-DD til sammenligning med cutoff. */
export function eloHistoryRowDateKey(h) {
  if (h?.date == null || h.date === '') return null;
  const s = String(h.date).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const t = new Date(s);
  if (Number.isNaN(t.getTime())) return s.length >= 10 ? s.slice(0, 10) : null;
  return formatLocalDateYMD(t);
}

/**
 * ELO + kampe + sejre pr. bruger, læst fra profilerne.
 *
 * Databasen opdaterer profilen, hver gang der skrives i elo_history. Før blev hele
 * kamphistorikken for op til 100 spillere hentet på én gang og lagt sammen i appen, men
 * databasen sender højst 1000 rækker ad gangen, så tallene ville blive forkerte, når der
 * er spillet nok kampe. Admins justeringer kom heller ikke med.
 *
 * Kun spillere med mindst én kamp er med i svaret (som før).
 */
export async function fetchEloStatsBatchByUserIds(userIds) {
  const ids = [...new Set((userIds || []).filter((x) => x != null).map((x) => String(x)).filter(Boolean))];
  /** @type {Record<string, { elo: number; games: number; wins: number }>} */
  const out = {};
  if (ids.length === 0) return out;
  let rows = [];
  try {
    rows = await fetchRowsInChunks(supabase, 'profiles', 'id', ids, 'id, elo_rating, games_played, games_won');
  } catch (error) {
    console.warn('elo batch:', error?.message || error);
    return out;
  }
  for (const row of rows) {
    const games = Number(row?.games_played) || 0;
    const elo = Number(row?.elo_rating);
    if (games <= 0 || row.elo_rating == null || !Number.isFinite(elo)) continue;
    out[String(row.id)] = { elo: Math.round(elo), games, wins: Number(row.games_won) || 0 };
  }
  return out;
}

/** Kun ELO pr. bruger (samme kilde som ovenfor). Navnet er historisk. */
export async function fetchEloByUserIdFromHistory(userIds) {
  const stats = await fetchEloStatsBatchByUserIds(userIds);
  return /** @type {Record<string, number>} */ (
    Object.fromEntries(Object.entries(stats).map(([id, st]) => [id, st.elo]))
  );
}

/** Delt cache mellem dashboard-faner — undgår gentagne fulde elo_history-hentninger. */
const profileEloBundleCache = new Map();
const PROFILE_ELO_CACHE_TTL_MS = 90_000;

function readProfileEloBundleCache(userId, syncKey, { allowOld = false } = {}) {
  if (!userId) return null;
  const entry = profileEloBundleCache.get(String(userId));
  if (!entry) return null;
  if (entry.syncKey !== syncKey) return null;
  if (!allowOld && Date.now() - entry.fetchedAt > PROFILE_ELO_CACHE_TTL_MS) return null;
  return entry;
}

function writeProfileEloBundleCache(userId, syncKey, profileFresh, ratedRows) {
  if (!userId) return;
  profileEloBundleCache.set(String(userId), {
    syncKey,
    profileFresh,
    ratedRows,
    fetchedAt: Date.now(),
  });
}

export function invalidateProfileEloBundleCache(userId) {
  if (userId) profileEloBundleCache.delete(String(userId));
  else profileEloBundleCache.clear();
}

/**
 * Frisk profiles-række + rated elo_history i ét trin. Ved syncKey (opdateret profil i context)
 * vises loading igen så vi ikke flasher forældede tal. Ved fokus/genvisning opdateres stille.
 */
export function useProfileEloBundle(userId, syncKey) {
  // Er profilens tal de samme (syncKey), er historikken det også. Så vises de gamle tal
  // straks, og de hentes stille igen, hvis de er mere end 90 sekunder gamle.
  const cached = readProfileEloBundleCache(userId, syncKey, { allowOld: true });
  const [loading, setLoading] = useState(() => !cached);
  const [profileFresh, setProfileFresh] = useState(() => cached?.profileFresh ?? null);
  const [ratedRows, setRatedRows] = useState(() => cached?.ratedRows ?? []);
  const syncKeyRef = useRef(syncKey);

  const fetchBundle = useCallback(
    async (showLoading) => {
      if (!userId) {
        setProfileFresh(null);
        setRatedRows([]);
        setLoading(false);
        return;
      }
      const hit = readProfileEloBundleCache(userId, syncKeyRef.current);
      if (hit && !showLoading) {
        setProfileFresh(hit.profileFresh);
        setRatedRows(hit.ratedRows);
        setLoading(false);
        return;
      }
      if (showLoading && !hit) setLoading(true);
      try {
        const [pr, hist] = await Promise.all([
          supabase.from('profiles').select(PROFILE_SAFE_SELECT).eq('id', userId).maybeSingle(),
          supabase
            .from('elo_history')
            .select('*')
            .eq('user_id', userId)
            .order('date', { ascending: true })
            .order('created_at', { ascending: true })
            .order('id', { ascending: true }),
        ]);
        // Uden dette blev en netfejl gemt som "ingen kampe" i 90 sekunder.
        if (pr.error) throw pr.error;
        if (hist.error) throw hist.error;
        const fresh = normalizeProfileRow(pr.data || null);
        const rated = filterRatedEloHistoryRows(hist.data || []);
        writeProfileEloBundleCache(userId, syncKeyRef.current, fresh, rated);
        setProfileFresh(fresh);
        setRatedRows(rated);
      } catch (e) {
        // Behold de tal, der allerede vises; der prøves igen næste gang siden åbnes.
        console.warn('elo-historik:', e?.message || e);
      } finally {
        setLoading(false);
      }
    },
    [userId]
  );

  useEffect(() => {
    syncKeyRef.current = syncKey;
    const hit = readProfileEloBundleCache(userId, syncKey);
    if (hit) {
      setProfileFresh(hit.profileFresh);
      setRatedRows(hit.ratedRows);
      setLoading(false);
      return;
    }
    fetchBundle(!readProfileEloBundleCache(userId, syncKey, { allowOld: true }));
  }, [userId, syncKey, fetchBundle]);

  useEffect(() => {
    let lastVisFetch = 0;
    const throttleMs = 120000;
    const onVis = () => {
      if (document.visibilityState !== 'visible' || !userId) return;
      const now = Date.now();
      if (now - lastVisFetch < throttleMs) return;
      lastVisFetch = now;
      fetchBundle(false);
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [userId, fetchBundle]);

  const reloadProfileEloBundle = useCallback(() => {
    invalidateProfileEloBundleCache(userId);
    void fetchBundle(true);
  }, [fetchBundle, userId]);

  return {
    bundleLoading: loading,
    profileFresh,
    ratedRows,
    reloadProfileEloBundle,
  };
}

/**
 * Henter og beregner partner- og modstander-statistik for en spiller.
 * Joiner elo_history (resultater) med match_players (hold-sammensætning).
 */
export function usePartnerOpponentStats(userId, ratedRows) {
  const matchIdsKey = (ratedRows || [])
    .map(r => r.match_id).filter(Boolean).sort().join(',');
  const cacheKey = `rel-2v2:${userId || ''}:${matchIdsKey}`;
  const [stats, setStats] = useScreenState(cacheKey, null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!userId || !matchIdsKey) {
      setStats({ partners: [], opponents: [], maxPartnerGames: 0 });
      return;
    }
    const matchIds = matchIdsKey.split(',').filter(Boolean);
    const known = readScreenValue(cacheKey, null);
    if (!known) setLoading(true);

    supabase
      .from('match_players')
      .select('match_id, user_id, team, user_name, user_emoji')
      .in('match_id', matchIds)
      .then(({ data: players, error }) => {
        if ((error || !players) && known) return;
        if (error || !players) {
          setStats({ partners: [], opponents: [], maxPartnerGames: 0 });
          setLoading(false);
          return;
        }

        // Brugerens hold pr. kamp
        const myTeamMap = {};
        for (const p of players) {
          if (p.user_id === userId) myTeamMap[p.match_id] = p.team;
        }

        // Resultat pr. kamp fra elo_history
        const resultMap = {};
        for (const r of ratedRows) {
          if (r.match_id) resultMap[r.match_id] = r.result;
        }

        // Aggregér stats pr. modspiller
        const statsMap = {};
        for (const p of players) {
          if (!p.user_id || p.user_id === userId) continue; // gæster har ingen konto
          const result = resultMap[p.match_id];
          if (!result || result === 'adjustment') continue;
          const myTeam = myTeamMap[p.match_id];
          if (myTeam == null) continue;

          const isPartner = myTeam === p.team;
          if (!statsMap[p.user_id]) {
            statsMap[p.user_id] = {
              userId: p.user_id,
              name: p.user_name || 'Ukendt',
              emoji: p.user_emoji || '👤',
              asPartner:  { games: 0, wins: 0, draws: 0 },
              asOpponent: { games: 0, wins: 0, draws: 0 },
            };
          }
          if (isPartner) {
            statsMap[p.user_id].asPartner.games++;
            if (result === 'win') statsMap[p.user_id].asPartner.wins++;
            if (result === 'draw') statsMap[p.user_id].asPartner.draws++;
          } else {
            statsMap[p.user_id].asOpponent.games++;
            if (result === 'win') statsMap[p.user_id].asOpponent.wins++;
            if (result === 'draw') statsMap[p.user_id].asOpponent.draws++;
          }
        }

        const all = Object.values(statsMap);
        const maxPartnerGames = all.reduce((max, p) => Math.max(max, p.asPartner.games), 0);

        const { partners, worstPartners, opponents, bestOpponents } = rankPartnerOpponentRelations(all);

        setStats({ partners, worstPartners, opponents, bestOpponents, maxPartnerGames });
        setLoading(false);
      });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, matchIdsKey, cacheKey, setStats]);

  return { partnerOpponentStats: stats, partnerOpponentLoading: loading };
}
