/**
 * Gruppesamtalerne i Beskeder: liga-hold, 2v2-kampe og Americano/Mexicano. De har hver sin tabel,
 * men virker ens herfra, så Beskeder ikke skal kende forskel.
 */
import { supabase } from './supabase';
import { sanitizeText } from './platformUtils';
import { fetchMyGroupChatRows, markChatNoticesRead } from './chatNotices';
import { groupRef, mergeGroupChats, parseGroupRef } from './groupChatText';
import { fetchMatchMessages, notifyMatchChat, sendMatchMessage, subscribeToMatchMessages } from './matchChatUtils';
import {
  fetchAmericanoChatPeople,
  fetchAmericanoMessages,
  notifyAmericanoChat,
  sendAmericanoMessage,
  subscribeToAmericanoMessages,
} from './americanoChatUtils';
import {
  fetchLeagueTeamConversations,
  fetchLeagueTeamMessages,
  fetchLeagueTeamMeta,
  sendLeagueTeamMessage,
  subscribeToLeagueTeamMessages,
} from './leagueTeamChatUtils';

const teamGroup = ({ teamId, teamName, leagueId, leagueName, lastMessage }) => ({
  ref: groupRef('hold', teamId),
  name: teamName,
  leagueId,
  leagueName,
  lastMessage,
});

const KINDS = {
  hold: {
    clean: (text) => String(text || '').trim(),
    /** Beskeder om kampe, baner og tider, og 👍 på en besked, findes kun i holdenes chat. */
    rich: true,
    fetch: (id) => fetchLeagueTeamMessages(id),
    subscribe: subscribeToLeagueTeamMessages,
    meta: async (id) => {
      const team = await fetchLeagueTeamMeta(id);
      return team ? teamGroup(team) : null;
    },
    send: (id, message, group) => sendLeagueTeamMessage({
      teamId: id,
      leagueId: group?.leagueId,
      senderId: message.sender_id,
      senderName: message.sender_name,
      senderAvatar: message.sender_avatar,
      content: message.content,
      messageType: message.message_type,
      payload: message.payload,
    }),
    markRead: (id, userId, group) => markChatNoticesRead(userId, { entityType: 'league', entityId: group?.leagueId }),
  },
  kamp: {
    clean: (text) => sanitizeText(text).trim(),
    rich: false,
    fetch: (id) => fetchMatchMessages(id),
    subscribe: subscribeToMatchMessages,
    meta: async (id) => {
      const { data, error } = await supabase.from('matches').select('date, time, court_name').eq('id', id).maybeSingle();
      if (error) throw error;
      return data
        ? { ref: groupRef('kamp', id), day: data.date, startTime: data.time, courtName: data.court_name || '' }
        : null;
    },
    send: async (id, message) => {
      const sent = await sendMatchMessage({
        matchId: id,
        senderId: message.sender_id,
        senderName: message.sender_name,
        senderAvatar: message.sender_avatar,
        content: message.content,
      });
      void notifyMatchChat({ matchId: id, senderId: message.sender_id, senderName: message.sender_name, content: message.content });
      return sent;
    },
    markRead: (id, userId) => markChatNoticesRead(userId, { matchId: id }),
  },
  turnering: {
    clean: (text) => sanitizeText(text).trim().slice(0, 1000),
    rich: false,
    fetch: (id) => fetchAmericanoMessages(id),
    subscribe: subscribeToAmericanoMessages,
    meta: async (id) => {
      const { data, error } = await supabase
        .from('americano_tournaments')
        .select('name, format, tournament_date, time_slot, court_name, courts(name)')
        .eq('id', id)
        .maybeSingle();
      if (error) throw error;
      return data
        ? {
          ref: groupRef('turnering', id),
          name: data.name || '',
          format: data.format,
          day: data.tournament_date,
          startTime: data.time_slot,
          courtName: data.courts?.name || data.court_name || '',
        }
        : null;
    },
    send: async (id, message) => {
      const sent = await sendAmericanoMessage({
        tournamentId: id,
        senderId: message.sender_id,
        senderName: message.sender_name,
        senderAvatar: message.sender_avatar,
        content: message.content,
      });
      void fetchAmericanoChatPeople(id)
        .then((ids) => notifyAmericanoChat({
          tournamentId: id,
          recipientIds: ids.filter((uid) => uid !== String(message.sender_id)),
          senderName: message.sender_name,
          content: message.content,
        }))
        .catch((e) => console.warn('americano-chat, besked:', e?.message || e));
      return sent;
    },
    markRead: (id, userId) => markChatNoticesRead(userId, { entityType: 'americano', entityId: id }),
  },
};

const kindOf = (ref) => {
  const group = parseGroupRef(ref);
  return { ...KINDS[group.kind], id: group.id };
};

/** Alle mine gruppesamtaler, hvor der er skrevet noget. */
export async function fetchGroupChats(userId) {
  const [rows, teams] = await Promise.all([fetchMyGroupChatRows(), fetchLeagueTeamConversations(userId)]);
  return mergeGroupChats(rows, teams.map(teamGroup));
}

export const groupIsRich = (ref) => kindOf(ref).rich;
export const cleanGroupText = (ref, text) => kindOf(ref).clean(text);

export function fetchGroupMessages(ref) {
  const kind = kindOf(ref);
  return kind.fetch(kind.id);
}

export function fetchGroupMeta(ref) {
  const kind = kindOf(ref);
  return kind.meta(kind.id);
}

export function subscribeToGroup(ref, onInsert, onUpdate) {
  const kind = kindOf(ref);
  return kind.subscribe(kind.id, onInsert, onUpdate);
}

export function sendGroupMessage(ref, message, group) {
  const kind = kindOf(ref);
  return kind.send(kind.id, message, group);
}

export function markGroupRead(ref, userId, group) {
  const kind = kindOf(ref);
  return kind.markRead(kind.id, userId, group);
}
