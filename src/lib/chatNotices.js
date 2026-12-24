import { supabase } from './supabase';
import { NOTIFICATIONS_SYNC_EVENT } from './notificationDismissStorage';

/**
 * Samtalerne om mine kampe og turneringer med nyeste besked og antal ulæste, og de liga-hold, der
 * er noget ulæst fra (my_group_chats i databasen). Både listen i Beskeder og tallet på
 * Beskeder-knappen bruger den, så de altid passer sammen.
 */
export async function fetchMyGroupChatRows() {
  const { data, error } = await supabase.rpc('my_group_chats');
  if (error) throw error;
  return data || [];
}

/**
 * Chatten er åbnet, så notifikationerne om den er læst.
 *
 * @param {string} userId
 * @param {{ matchId?: string | null, entityType?: 'americano' | 'league', entityId?: string | null }} about
 * @returns {Promise<boolean>} false, hvis det ikke kunne gemmes
 */
export async function markChatNoticesRead(userId, { matchId = null, entityType, entityId = null }) {
  if (!userId || (!matchId && !entityId)) return true;
  const unread = supabase
    .from('notifications')
    .update({ read: true })
    .eq('user_id', userId)
    .eq('type', 'match_chat')
    .eq('read', false);
  const { data, error } = await (matchId
    ? unread.eq('match_id', matchId)
    : unread.eq('entity_type', entityType).eq('entity_id', entityId)
  ).select('id');
  if (error) {
    console.warn('chat læst:', error.message || error);
    return false;
  }
  if (data?.length) window.dispatchEvent(new Event(NOTIFICATIONS_SYNC_EVENT));
  return true;
}
