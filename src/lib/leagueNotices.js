import { supabase } from './supabase';
import { createNotificationsForUsers } from './notifications';
import { markChatNoticesRead } from './chatNotices';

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
  await markChatNoticesRead(userId, { entityType: 'league', entityId: leagueId });
}
