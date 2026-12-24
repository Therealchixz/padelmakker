import { supabase } from './supabase';
import { buildMatchInvitePayload } from './chatMessageUtils';
import { rpcJoinOpenMatch } from './matchJoinUtils';
import { listShareableCourts } from './chatVenueShareUtils';
import { createNotificationsForUsers, sendPushNotificationsForUsers } from './notifications';
import { joinAskNotice, matchJoinPushContent } from './matchJoinNotice';
import { copenhagenTodayYmd } from './matchDisplayUtils';

export { mapBanerVenueToShareableCourt } from './chatVenueShareUtils';
export async function fetchInvitableMatches(userId) {
  if (!userId) return [];

  const { data: playerRows, error: playerErr } = await supabase
    .from('match_players')
    .select('match_id')
    .eq('user_id', userId);

  if (playerErr) throw playerErr;

  const matchIds = [...new Set((playerRows || []).map((r) => r.match_id).filter(Boolean))];
  if (matchIds.length === 0) return [];

  const { data: matches, error: matchErr } = await supabase
    .from('matches')
    .select('id, creator_id, court_name, date, time, status, max_players, current_players, match_type')
    .in('id', matchIds)
    .in('status', ['open', 'full'])
    .order('date', { ascending: true });

  if (matchErr) throw matchErr;

  const today = copenhagenTodayYmd();
  return (matches || []).filter((m) => !m.date || m.date >= today);
}

export async function fetchMatchPlayerCount(matchId) {
  const { count, error } = await supabase
    .from('match_players')
    .select('id', { count: 'exact', head: true })
    .eq('match_id', matchId);
  if (error) return 0;
  return count || 0;
}

export async function buildInvitePayloadForMatch(match) {
  const count = await fetchMatchPlayerCount(match.id);
  return buildMatchInvitePayload(match, count);
}

export async function joinMatchFromChatInvite({
  matchId,
  userId,
  userName,
  userEmail,
  userAvatar,
  confirmLevel = null,
}) {
  const { data: matchRow, error: matchErr } = await supabase
    .from('matches')
    .select('id, status, match_type, current_players, max_players, creator_id, date, time, time_end, court_name, level_range')
    .eq('id', matchId)
    .maybeSingle();
  if (matchErr) throw matchErr;
  if (!matchRow) throw new Error('Kampen findes ikke længere.');

  const { data: existingPlayer } = await supabase
    .from('match_players')
    .select('user_id')
    .eq('match_id', matchId)
    .eq('user_id', userId)
    .maybeSingle();
  if (existingPlayer) return { alreadyJoined: true };

  const matchType = matchRow.match_type || 'open';
  const status = (matchRow.status || 'open').toLowerCase();
  if (!['open', 'full'].includes(status)) {
    throw new Error('Kampen accepterer ikke tilmeldinger lige nu.');
  }
  const maxPlayers = Number(matchRow.max_players) || 4;
  if (matchType !== 'closed' && Number(matchRow.current_players) >= maxPlayers) {
    throw new Error('Kampen er allerede fuld.');
  }
  if (confirmLevel && !(await confirmLevel(matchRow))) return { cancelled: true };
  if (matchType === 'closed') {
    const { error } = await supabase.from('match_join_requests').insert({
      match_id: matchId,
      user_id: userId,
      user_name: userName || 'Spiller',
      user_emoji: userAvatar || '🎾',
      status: 'pending',
    });
    if (error) {
      if (error.code === '23505') return { alreadyRequested: true };
      throw error;
    }
    const notice = joinAskNotice({ name: userName, match: matchRow });
    const { error: nErr } = await supabase.rpc('notify_creator_join_request', {
      p_match_id: matchId,
      p_title: notice.title,
      p_body: notice.body,
    });
    if (nErr) console.warn('notify_creator_join_request (chat invite):', nErr.message || nErr);
    return { requested: true };
  }

  const result = await rpcJoinOpenMatch({
    matchId,
    team: null,
    userName,
    userEmail,
    userEmoji: userAvatar || '🎾',
  });

  const alreadyJoined = result?.already_joined === true;
  const teamNum = result?.team;
  const isFull = result?.is_full === true;

  if (!alreadyJoined) {
    const fallbackBody = `${userName || 'En spiller'} har tilmeldt sig Hold ${teamNum} i din kamp.`;
    const { data: joinNotice, error: nErr } = await supabase.rpc('notify_match_creator_on_join', {
      p_match_id: matchId,
      p_title: 'Ny spiller tilmeldt!',
      p_body: fallbackBody,
    });
    if (nErr) console.warn('notify_match_creator_on_join (chat invite):', nErr.message || nErr);
    else if (matchRow.creator_id && userId && String(matchRow.creator_id) !== String(userId)) {
      const push = matchJoinPushContent(joinNotice, fallbackBody);
      if (push) {
        void sendPushNotificationsForUsers([matchRow.creator_id], 'match_join', push.title, push.body, matchId);
      }
    }
  }

  if (isFull && userId) {
    const { data: playerRows } = await supabase
      .from('match_players')
      .select('user_id')
      .eq('match_id', matchId);
    const fullNotifyIds = (playerRows || [])
      .filter((p) => p.user_id && String(p.user_id) !== String(userId))
      .map((p) => p.user_id);
    if (fullNotifyIds.length) {
      void createNotificationsForUsers(
        fullNotifyIds,
        'match_full',
        'Kampen er fuld! 🎾',
        'Alle 4 pladser er fyldt — kampen er klar til at starte.',
        matchId,
      );
    }
  }

  return {
    alreadyJoined,
    teamNum,
    isFull,
  };
}

export async function fetchShareableCourts(limit = 200) {
  return listShareableCourts(limit);
}
