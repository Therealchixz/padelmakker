import { useState, useEffect } from 'react';
import { supabase } from './supabase';
import { fetchDmHiddenUserIds } from './userModeration';
import { messagePreview } from './chatMessageUtils';
import { sanitizeText } from './platformUtils';
import { uniqueChannelName } from './realtimeChannel';
import { fetchMyGroupChatRows } from './chatNotices';
import { NOTIFICATIONS_SYNC_EVENT } from './notificationDismissStorage';

/** Seneste beskeder der dækker samtalelisten (undgår fuld tabel-scan). */
const CONVERSATION_SCAN_LIMIT = 800;

const DM_MESSAGE_SELECT = 'id, sender_id, receiver_id, content, created_at, is_read, message_type, payload, reaction';

function mapRpcConversationRows(rows) {
  return (rows || []).map((row) => ({
    otherId: row.other_user_id,
    lastMessage: {
      id: row.last_message_id,
      sender_id: row.last_sender_id,
      receiver_id: row.last_receiver_id,
      content: row.last_content ?? '',
      created_at: row.last_created_at,
      is_read: row.last_is_read,
    },
    unread: Number(row.unread_count) || 0,
  }));
}

async function fetchConversationsViaRpc() {
  const { data, error } = await supabase.rpc('list_dm_conversation_summaries', {
    p_scan_limit: CONVERSATION_SCAN_LIMIT,
  });
  if (error) {
    const msg = String(error.message || '').toLowerCase();
    if (
      msg.includes('could not find the function')
      || msg.includes('does not exist')
      || msg.includes('schema cache')
    ) {
      return null;
    }
    throw error;
  }
  return mapRpcConversationRows(data);
}

function filterConversationsByBlocks(conversations, hiddenIds) {
  if (!hiddenIds?.size) return conversations;
  return conversations.filter((c) => !hiddenIds.has(String(c.otherId)));
}

/** Hent alle samtaler for userId — én per samtalepartner, sorteret nyeste først. */
export async function fetchConversations(userId) {
  // Samtidig: listen kommer hurtigere frem, og på dårligt net ventes der kun én gang.
  const [hiddenIds, rpcRows] = await Promise.all([fetchDmHiddenUserIds(userId), fetchConversationsViaRpc()]);
  if (rpcRows) return filterConversationsByBlocks(rpcRows, hiddenIds);

  const { data: baseRows, error } = await supabase
    .from('messages')
    .select('id, sender_id, receiver_id, created_at, is_read')
    .or(`sender_id.eq.${userId},receiver_id.eq.${userId}`)
    .order('created_at', { ascending: false })
    .limit(CONVERSATION_SCAN_LIMIT);

  if (error) throw error;

  const convoMap = {};
  const latestMessageIds = [];
  for (const msg of baseRows || []) {
    const otherId = msg.sender_id === userId ? msg.receiver_id : msg.sender_id;
    if (!convoMap[otherId]) {
      convoMap[otherId] = {
        otherId,
        lastMessage: { ...msg, content: '' },
        unread: 0,
      };
      latestMessageIds.push(msg.id);
    }
    if (msg.receiver_id === userId && !msg.is_read) {
      convoMap[otherId].unread++;
    }
  }

  if (latestMessageIds.length > 0) {
    const { data: lastMessages } = await supabase
      .from('messages')
      .select(DM_MESSAGE_SELECT)
      .in('id', latestMessageIds);

    const lastMessageMap = {};
    for (const msg of lastMessages || []) {
      lastMessageMap[msg.id] = msg;
    }

    for (const convo of Object.values(convoMap)) {
      const hydrated = lastMessageMap[convo.lastMessage.id];
      if (hydrated) convo.lastMessage = hydrated;
    }
  }

  return filterConversationsByBlocks(
    Object.values(convoMap).sort(
      (a, b) => new Date(b.lastMessage.created_at) - new Date(a.lastMessage.created_at)
    ),
    hiddenIds
  );
}

const DM_THREAD_LIMIT = 500;

/** Hent de seneste beskeder i samtalen mellem to brugere, kronologisk. */
export async function fetchMessages(userId, otherId) {
  const { data, error } = await supabase
    .from('messages')
    .select(DM_MESSAGE_SELECT)
    .or(
      `and(sender_id.eq.${userId},receiver_id.eq.${otherId}),and(sender_id.eq.${otherId},receiver_id.eq.${userId})`
    )
    // Nyeste foerst, saa graensen skaerer de aeldste fra. Vises i raekkefoelge.
    .order('created_at', { ascending: false })
    .limit(DM_THREAD_LIMIT);

  if (error) throw error;
  return (data || []).reverse();
}

/** Send en besked (tekst eller rich card). */
export async function sendMessage(senderId, receiverId, content, options = {}) {
  const messageType = options.messageType || 'text';
  const payload = options.payload ?? null;
  const trimmed = sanitizeText(String(content || '').trim());
  const preview = trimmed || messagePreview({ message_type: messageType, payload, content: trimmed });

  const { data, error } = await supabase
    .from('messages')
    .insert({
      sender_id: senderId,
      receiver_id: receiverId,
      content: preview,
      message_type: messageType,
      payload,
    })
    .select(DM_MESSAGE_SELECT)
    .single();
  if (error) throw error;
  return data;
}

export async function setDmMessageReaction(messageId, reaction) {
  const { data, error } = await supabase.rpc('set_dm_message_reaction', {
    p_message_id: messageId,
    p_reaction: reaction || '',
  });
  if (error) throw error;
  return data;
}

export async function fetchChatPartnerProfile(otherId) {
  if (!otherId) return null;
  const { data, error } = await supabase
    .from('profiles')
    .select('id, full_name, name, avatar, elo_rating, level, last_active_at')
    .eq('id', otherId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

/** Markér alle ulæste beskeder fra otherId til userId som læste. */
export async function markMessagesRead(userId, otherId) {
  await supabase
    .from('messages')
    .update({ is_read: true })
    .eq('receiver_id', userId)
    .eq('sender_id', otherId)
    .eq('is_read', false);
}

/** Antal ulæste indgående beskeder for userId. */
export async function fetchUnreadMessageCount(userId) {
  if (!userId) return 0;
  const { count, error } = await supabase
    .from('messages')
    .select('id', { count: 'exact', head: true })
    .eq('receiver_id', userId)
    .eq('is_read', false);
  if (error) return 0;
  return count || 0;
}

/**
 * Hook: returnerer antal ulæste beskeder og opdaterer live via Supabase realtime. Beskeder fra
 * spillere og fra gruppesamtalerne (kampe, turneringer og liga-hold) tælles sammen.
 */
export function useUnreadMessageCount(userId) {
  const [count, setCount] = useState(0);
  const [groupCount, setGroupCount] = useState(0);

  useEffect(() => {
    if (!userId) {
      setCount(0);
      setGroupCount(0);
      return;
    }

    let cancelled = false;
    let groupTimer = 0;
    const syncCount = async () => {
      const n = await fetchUnreadMessageCount(userId);
      if (!cancelled) setCount(n);
    };
    const syncGroups = async () => {
      try {
        const rows = await fetchMyGroupChatRows();
        if (!cancelled) setGroupCount(rows.reduce((sum, r) => sum + (Number(r.unread) || 0), 0));
      } catch (e) {
        console.warn('ulæste gruppebeskeder:', e?.message || e);
      }
    };
    const scheduleGroups = () => {
      clearTimeout(groupTimer);
      groupTimer = setTimeout(syncGroups, 150);
    };

    const applyDeltaFromPayload = (payload) => {
      if (cancelled) return;
      const event = payload?.eventType;
      const next = payload?.new || {};
      const prev = payload?.old || {};
      const nextUnread = next?.receiver_id === userId && next?.is_read === false;
      const prevHasReadField = Object.prototype.hasOwnProperty.call(prev, 'is_read');
      const prevUnread = prev?.receiver_id === userId && prev?.is_read === false;

      if (event === 'INSERT') {
        if (nextUnread) setCount((v) => v + 1);
        return;
      }

      if (event === 'UPDATE') {
        if (!prevHasReadField) {
          void syncCount();
          return;
        }
        if (prevUnread === nextUnread) return;
        setCount((v) => Math.max(0, v + (nextUnread ? 1 : -1)));
      }
    };

    void syncCount();
    void syncGroups();

    const channel = supabase
      .channel(uniqueChannelName(`msg-unread-${userId}`))
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'messages', filter: `receiver_id=eq.${userId}` },
        applyDeltaFromPayload
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'notifications', filter: `user_id=eq.${userId}` },
        scheduleGroups
      )
      .subscribe();
    window.addEventListener(NOTIFICATIONS_SYNC_EVENT, scheduleGroups);

    // iPhone lukker live-forbindelsen, når appen ligger i baggrunden: tæl igen, når den er fremme.
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      void syncCount();
      scheduleGroups();
    };
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      cancelled = true;
      clearTimeout(groupTimer);
      window.removeEventListener(NOTIFICATIONS_SYNC_EVENT, scheduleGroups);
      document.removeEventListener('visibilitychange', onVisible);
      supabase.removeChannel(channel);
    };
  }, [userId]);

  return count + groupCount;
}
