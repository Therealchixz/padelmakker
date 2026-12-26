import { supabase } from './supabase';
import { filterRatedEloHistoryRows, sortEloHistoryChronological, statsFromEloHistoryRows } from './eloHistoryUtils';
import { eloOf } from './matchDisplayUtils';
import { fetchUsersIBlocked } from './userModeration';
import { PROFILE_SAFE_SELECT } from './profileQueries';
import { resolveAmericanoEloDisplay } from '../features/americano/americanoDisplayUtils';

/** De seneste kampe som V, T og U. Færre end tre siger ikke noget, og én tabt kamp skal ikke stå alene. */
const FORM_MATCHES = 5;
const FORM_FROM = 3;

async function fetchLeagueRecord(playerId) {
  const { data: teams, error } = await supabase
    .from('league_teams').select('id').or(`player1_id.eq.${playerId},player2_id.eq.${playerId}`);
  if (error) throw error;
  const ids = (teams || []).map((t) => t.id);
  if (!ids.length) return { games: 0, wins: 0 };
  const { data, error: matchError } = await supabase
    .from('league_matches')
    .select('winner_id')
    .eq('status', 'reported')
    .or(`team1_id.in.(${ids.join(',')}),team2_id.in.(${ids.join(',')})`);
  if (matchError) throw matchError;
  return { games: (data || []).length, wins: (data || []).filter((m) => m.winner_id && ids.includes(m.winner_id)).length };
}

/**
 * Alt det, en spillers profil viser. Kan selve profilen ikke hentes, kastes fejlen. Kan nogle af
 * kampene ikke hentes, er `partial` sand, så profilen ikke siger "Ny på PadelMakker" ved en fejl.
 *
 * @param {string} playerId
 * @param {string | undefined} viewerId den, der kigger
 */
export async function fetchPlayerProfile(playerId, viewerId) {
  const other = viewerId && String(viewerId) !== String(playerId);
  let partial = false;
  const failed = (value) => () => { partial = true; return value; };

  const [profileRes, histRes, americanoRes, league, mineRes, blocked] = await Promise.all([
    supabase.from('profiles').select(PROFILE_SAFE_SELECT).eq('id', playerId).maybeSingle(),
    supabase.from('elo_history').select('*').eq('user_id', playerId).order('date', { ascending: true }),
    supabase
      .from('americano_elo_history')
      .select('new_rating')
      .eq('user_id', playerId)
      .order('created_at', { ascending: true }),
    fetchLeagueRecord(playerId).catch(failed({ games: 0, wins: 0 })),
    other
      ? supabase.from('elo_history').select('match_id, result').eq('user_id', viewerId).not('match_id', 'is', null)
      : { data: [], error: null },
    other ? fetchUsersIBlocked(viewerId).catch(() => new Set()) : new Set(),
  ]);
  if (profileRes.error) throw profileRes.error;
  if (histRes.error || americanoRes.error) partial = true;

  const profile = profileRes.data;
  const rows = filterRatedEloHistoryRows(histRes.data || []);
  const stats = statsFromEloHistoryRows(rows, profile);
  const theirMatches = new Set((histRes.data || []).map((r) => r.match_id).filter(Boolean));
  const shared = (mineRes.data || []).filter((r) => theirMatches.has(r.match_id));
  const americanoRows = americanoRes.data || [];

  return {
    profile,
    partial,
    blocked: blocked.has(String(playerId)),
    twoVTwo: {
      elo: stats?.elo ?? eloOf(profile || {}),
      games: stats?.games ?? (Number(profile?.games_played) || 0),
      wins: stats?.wins ?? (Number(profile?.games_won) || 0),
      // Nyeste først, også når der er spillet flere kampe samme dag.
      form: rows.length < FORM_FROM ? [] : sortEloHistoryChronological(rows).reverse().slice(0, FORM_MATCHES).map((r) => r.result),
    },
    americano: {
      elo: resolveAmericanoEloDisplay(profile?.americano_elo_rating, americanoRows),
      played: Number(profile?.americano_played) || americanoRows.length,
    },
    league,
    shared: { games: shared.length, wins: shared.filter((r) => r.result === 'win').length },
  };
}
