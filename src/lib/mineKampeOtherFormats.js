/**
 * Henter dine Americano/Mexicano-turneringer og ligakampe til "Mine kampe" (alle formater,
 * ejeren 16. dec. 2026). Omsætningen til kort står i mineKampeItems.js.
 */
import { supabase } from './supabase';
import { buildMineOtherItems } from './mineKampeItems.js';

export const EMPTY_MINE_OTHER = { upcoming: [], played: [] };

/** Henter dine turneringer og ligakampe til Mine kampe. */
export async function fetchMineOtherItems(userId) {
  if (!userId) return EMPTY_MINE_OTHER;
  const [amRes, ltRes] = await Promise.all([
    supabase.from('americano_participants')
      .select('accepted, americano_tournaments!inner(id, name, tournament_date, time_slot, status, format, completed_at)')
      .eq('user_id', userId)
      .neq('americano_tournaments.status', 'cancelled')
      .limit(60),
    supabase.from('league_teams')
      .select('id, name, league_id, leagues!inner(id, name, status, current_round)')
      .or(`player1_id.eq.${userId},player2_id.eq.${userId}`)
      .eq('status', 'ready'),
  ]);
  if (amRes.error) throw amRes.error;
  if (ltRes.error) throw ltRes.error;
  const tournaments = (amRes.data || []).filter((r) => r.americano_tournaments).map((r) => ({ ...r.americano_tournaments, asked: r.accepted === false }));
  const teams = ltRes.data || [];
  let leagueMatches = [];
  const teamNames = {};
  const leagueIds = [...new Set(teams.map((t) => t.league_id).filter(Boolean))];
  if (leagueIds.length) {
    const [lmRes, allTeamsRes] = await Promise.all([
      supabase.from('league_matches')
        .select('id, league_id, round_number, team1_id, team2_id, winner_id, score_text, status, created_at')
        .in('league_id', leagueIds),
      supabase.from('league_teams').select('id, name').in('league_id', leagueIds),
    ]);
    if (lmRes.error) throw lmRes.error;
    if (allTeamsRes.error) throw allTeamsRes.error;
    leagueMatches = lmRes.data || [];
    for (const t of allTeamsRes.data || []) teamNames[String(t.id)] = t.name;
  }
  return buildMineOtherItems({ tournaments, teams, leagueMatches, teamNames });
}
