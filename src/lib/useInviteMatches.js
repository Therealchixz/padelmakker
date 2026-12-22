import { useEffect, useMemo, useState } from 'react';
import { supabase } from './supabase';
import { CHAT_MESSAGE_TYPES } from './chatMessageUtils';

/** Kampene bag invitationerne i en samtale, som de er lige nu. Huskes, så kortene ikke hopper. */
const known = new Map(); // match-id → { live, joined }

export function useInviteMatches(messages, userId, refreshKey = null) {
  const ids = useMemo(() => {
    const found = messages
      .filter((m) => (m.message_type || m.messageType) === CHAT_MESSAGE_TYPES.MATCH_INVITE)
      .map((m) => m.payload?.match_id)
      .filter(Boolean);
    return [...new Set(found)].sort().join(',');
  }, [messages]);
  const [, redraw] = useState(0);

  useEffect(() => {
    if (!ids || !userId) return undefined;
    let cancelled = false;
    const list = ids.split(',');
    Promise.all([
      supabase
        .from('matches')
        .select('id, date, time, status, match_type, current_players, max_players, court_name')
        .in('id', list),
      supabase.from('match_players').select('match_id').eq('user_id', userId).in('match_id', list),
    ]).then(([matches, mine]) => {
      if (matches.error) return;
      const byId = new Map((matches.data || []).map((m) => [String(m.id), m]));
      const joined = new Set((mine.data || []).map((r) => String(r.match_id)));
      list.forEach((id) => known.set(`${userId}:${id}`, { live: byId.get(id) || null, joined: joined.has(id) }));
      if (!cancelled) redraw((n) => n + 1);
    }).catch(() => { /* kortet viser det, der blev delt */ });
    return () => {
      cancelled = true;
    };
  }, [ids, userId, refreshKey]);

  return (matchId) => known.get(`${userId}:${matchId}`) || { live: undefined, joined: false };
}
