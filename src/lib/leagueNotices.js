import { supabase } from './supabase';
import { createNotificationsForUsers } from './notifications';

/** Spillerne på et hold. En makker, der ikke har sagt ja endnu, tæller ikke med. */
export function leagueTeamPlayerIds(team) {
  if (!team) return [];
  return [team.player1_id, team.status === 'pending' ? null : team.player2_id].filter(Boolean).map(String);
}

/**
 * Hvem skal have besked om en ny besked i et holds chat: holdet selv og dem, der har skrevet med.
 * Kun spillere, der stadig er med i ligaen, for databasen afviser andre.
 *
 * @param {{ teams: Array<object>, teamId: string, writerIds?: string[], senderId: string }} args
 */
export function leagueChatRecipientIds({ teams, teamId, writerIds = [], senderId }) {
  const inLeague = new Set((teams || []).flatMap(leagueTeamPlayerIds));
  const team = (teams || []).find((t) => String(t.id) === String(teamId));
  return [...new Set([...leagueTeamPlayerIds(team), ...writerIds.filter(Boolean).map(String)])]
    .filter((id) => inLeague.has(id) && id !== String(senderId));
}

async function notifyLeague(leagueId, ids, type, title, body) {
  if (!leagueId || !ids.length) return;
  const error = await createNotificationsForUsers(ids, type, title, body, null, {
    entityType: 'league',
    entityId: leagueId,
  });
  if (error) console.warn('liga-besked:', error.message || error);
}

/** Holdene i en liga aftaler deres kampe i chatten, så en ny besked må ikke ligge og vente. */
export async function notifyLeagueTeamChat({ leagueId, teamId, senderId, senderName, content }) {
  if (!leagueId || !teamId || !senderId) return;
  const [teamsRes, writersRes] = await Promise.all([
    supabase.from('league_teams').select('id, status, player1_id, player2_id').eq('league_id', leagueId),
    supabase
      .from('league_team_messages')
      .select('sender_id')
      .eq('team_id', teamId)
      .order('created_at', { ascending: false })
      .limit(80),
  ]);
  if (teamsRes.error || writersRes.error) {
    console.warn('liga-chat modtagere:', (teamsRes.error || writersRes.error).message);
    return;
  }
  const ids = leagueChatRecipientIds({
    teams: teamsRes.data,
    teamId,
    writerIds: (writersRes.data || []).map((m) => m.sender_id),
    senderId,
  });
  const text = String(content || '');
  const preview = text.length > 90 ? `${text.slice(0, 87)}...` : text;
  await notifyLeague(leagueId, ids, 'match_chat', 'Ny besked i liga-chat 💬', `${senderName || 'Spiller'}: ${preview}`);
}

/** Chatten er åbnet, så beskederne om den er læst. */
export async function markLeagueChatNoticesRead(userId, leagueId) {
  if (!userId || !leagueId) return;
  const { data, error } = await supabase
    .from('notifications')
    .update({ read: true })
    .eq('user_id', userId)
    .eq('type', 'match_chat')
    .eq('entity_type', 'league')
    .eq('entity_id', leagueId)
    .eq('read', false)
    .select('id');
  if (error) {
    console.warn('liga-chat læst:', error.message || error);
    return;
  }
  if (data?.length) window.dispatchEvent(new Event('pm-notifications-sync'));
}

/** De tre andre i kampen får at vide, hvad der er skrevet ind. */
export async function notifyLeagueResult({ league, match, winner, loser, score, reportedBy }) {
  const ids = [...new Set([...leagueTeamPlayerIds(winner), ...leagueTeamPlayerIds(loser)])]
    .filter((id) => id !== String(reportedBy));
  await notifyLeague(
    league?.id,
    ids,
    'result_confirmed',
    'Jeres ligakamp har et resultat 🎾',
    `Runde ${match?.round_number || 1}: ${winner?.name} vandt over ${loser?.name}${score ? ` (${score})` : ''}.`,
  );
}

/** En ny runde er sat i gang: holdene skal finde en dag at spille. */
export async function notifyLeagueRoundReady({ league, teams, round, actorUserId }) {
  const ids = [...new Set((teams || []).flatMap(leagueTeamPlayerIds))].filter((id) => id !== String(actorUserId));
  const name = String(league?.name || 'Liga').trim() || 'Liga';
  await notifyLeague(
    league?.id,
    ids,
    'league_started',
    `Runde ${round} er klar 🎾`,
    `Se, hvem I skal møde i "${name}", og aftal en dag.`,
  );
}
