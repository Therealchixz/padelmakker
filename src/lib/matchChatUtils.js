import { supabase } from './supabase';
import { sanitizeText } from './platformUtils';
import { createNotificationsForUsers } from './notifications';
import { uniqueChannelName } from './realtimeChannel';

/**
 * Henter totalt antal beskeder per kamp i bulk — bruges til at vise
 * "Match chat (N)" label uden at brugeren først skal åbne chatten.
 *
 * @param {string[]} matchIds
 * @returns {Promise<Record<string, number>>} map fra match_id → antal beskeder
 */
export async function fetchMatchMessageCounts(matchIds) {
  const ids = Array.isArray(matchIds)
    ? matchIds.filter(Boolean).map((s) => String(s))
    : [];
  if (ids.length === 0) return {};

  const uuidIds = ids;
  const { data, error } = await supabase.rpc('fetch_match_message_counts', {
    p_match_ids: uuidIds,
  });

  if (!error) {
    const counts = {};
    for (const row of data || []) {
      if (row?.match_id != null) {
        counts[String(row.match_id)] = Number(row.message_count) || 0;
      }
    }
    return counts;
  }

  const msg = String(error.message || '').toLowerCase();
  if (
    !msg.includes('could not find the function')
    && !msg.includes('does not exist')
    && !msg.includes('schema cache')
  ) {
    throw error;
  }

  // Fallback for environments before migration is applied.
  const { data: rows, error: fallbackError } = await supabase
    .from('match_messages')
    .select('match_id')
    .in('match_id', ids);

  if (fallbackError) throw fallbackError;

  const counts = {};
  for (const row of rows || []) {
    const key = String(row.match_id);
    counts[key] = (counts[key] || 0) + 1;
  }
  return counts;
}

export async function fetchMatchMessages(matchId, limit = 80) {
  if (!matchId) return [];
  const safeLimit = Math.max(1, Math.min(Number(limit) || 80, 200));

  const { data, error } = await supabase
    .from('match_messages')
    .select('id, match_id, sender_id, sender_name, sender_avatar, content, created_at')
    .eq('match_id', matchId)
    // Nyeste foerst, saa graensen skaerer de aeldste fra. Vises i raekkefoelge.
    .order('created_at', { ascending: false })
    .limit(safeLimit);

  if (error) throw error;
  return (data || []).reverse();
}

export async function sendMatchMessage({
  matchId,
  senderId,
  senderName,
  senderAvatar = null,
  content,
}) {
  const trimmed = sanitizeText(String(content || '').trim());
  if (!trimmed) return null;

  const { data, error } = await supabase
    .from('match_messages')
    .insert({
      match_id: matchId,
      sender_id: senderId,
      sender_name: senderName || 'Spiller',
      sender_avatar: senderAvatar || null,
      content: trimmed,
    })
    .select('id, match_id, sender_id, sender_name, sender_avatar, content, created_at')
    .single();

  if (error) throw error;
  return data;
}

/** Giv de andre i kampen besked om en ny besked i chatten. */
export async function notifyMatchChat({ matchId, senderId, senderName, content }) {
  if (!matchId || !content) return;
  const { data, error } = await supabase.from('match_players').select('user_id').eq('match_id', matchId);
  if (error) {
    console.warn('kamp-chat, modtagere:', error.message || error);
    return;
  }
  const ids = [...new Set((data || []).map((p) => p.user_id).filter((id) => id && String(id) !== String(senderId)))];
  if (!ids.length) return;
  const preview = content.length > 90 ? `${content.slice(0, 87)}...` : content;
  const notifyError = await createNotificationsForUsers(
    ids,
    'match_chat',
    'Ny besked i kamp-chat 💬',
    `${senderName || 'Spiller'}: ${preview}`,
    matchId,
  );
  if (notifyError) console.warn('kamp-chat, besked:', notifyError.message || notifyError);
}

export async function fetchLastMatchMessage(matchId) {
  if (!matchId) return null;
  const { data, error } = await supabase
    .from('match_messages')
    .select('id, match_id, sender_id, sender_name, content, created_at')
    .eq('match_id', matchId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data || null;
}

export { formatMatchChatPreview } from './matchChatPreview';

export function subscribeToMatchMessages(matchId, onInsert) {
  if (!matchId || typeof onInsert !== 'function') return () => {};

  const channel = supabase
    .channel(uniqueChannelName(`match-chat-${matchId}`))
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'match_messages',
        filter: `match_id=eq.${matchId}`,
      },
      (payload) => onInsert(payload?.new || null),
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}
