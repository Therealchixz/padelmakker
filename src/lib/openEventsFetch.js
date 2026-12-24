/** Henter åbne turneringer og ligaer til "Alle" på Kampe. Omsætningen står i openEvents.js. */
import { supabase } from './supabase';
import { fetchCourtsCached } from './courtsCache';
import { fetchProfilesByIdMap } from './profileQueries';
import { fetchRowsInChunks } from './supabaseChunkFetch';
import { copenhagenTodayYmd } from './matchDisplayUtils';
import { buildOpenEvents, EMPTY_OPEN_EVENTS } from './openEvents.js';

/** @param {string} userId */
export async function fetchOpenEvents(userId) {
  if (!userId) return EMPTY_OPEN_EVENTS;
  const [courts, tournamentRes, leagueRes] = await Promise.all([
    fetchCourtsCached(),
    supabase
      .from('americano_tournaments')
      .select('*')
      .eq('status', 'registration')
      .gte('tournament_date', copenhagenTodayYmd())
      .order('tournament_date', { ascending: true })
      .limit(150),
    supabase
      .from('leagues')
      .select('*')
      .eq('status', 'registration')
      .order('start_date', { ascending: true })
      .limit(50),
  ]);
  if (tournamentRes.error) throw tournamentRes.error;
  if (leagueRes.error) throw leagueRes.error;
  const tournaments = tournamentRes.data || [];
  const leagues = leagueRes.data || [];
  const [participants, teams] = await Promise.all([
    fetchRowsInChunks(supabase, 'americano_participants', 'tournament_id', tournaments.map((t) => t.id), 'tournament_id, user_id, display_name, joined_at, is_guest, accepted'),
    fetchRowsInChunks(supabase, 'league_teams', 'league_id', leagues.map((l) => l.id), 'id, league_id, player1_id, player2_id, status'),
  ]);
  const profilesById = await fetchProfilesByIdMap([
    ...participants.map((p) => p.user_id),
    ...tournaments.map((t) => t.creator_id),
    ...leagues.map((l) => l.created_by),
  ]);
  return buildOpenEvents({ tournaments, participants, leagues, teams, profilesById, courts: courts || [] }, userId);
}
