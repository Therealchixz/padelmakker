/** Opret en 2v2-kamp, og find de åbne kampe, man kunne melde sig til i stedet. */

import { supabase } from './supabase';
import { rpcJoinOpenMatch } from './matchJoinUtils';
import { notifyMatchWatchersForMatch } from './matchWatchUtils';
import { toMinutes } from './opretTid.js';

const DAY = 24 * 60;

/**
 * Åbne kampe samme dag, som overlapper tidsrummet og har plads. Så kan man
 * melde sig til en af dem i stedet for at oprette en kamp mere.
 */
export async function findOverlappingOpenMatches({ userId, date, time, duration }) {
  const { data, error } = await supabase
    .from('matches')
    .select('id, creator_id, date, time, time_end, court_name, current_players, max_players, match_type, status')
    .eq('date', date)
    .eq('status', 'open')
    .neq('match_type', 'closed')
    .limit(20);
  if (error) {
    console.warn('findOverlappingOpenMatches:', error.message);
    return [];
  }
  const from = toMinutes(time);
  const to = from + duration;
  return (data || []).filter((m) => {
    if (userId && String(m.creator_id) === String(userId)) return false;
    if ((Number(m.current_players) || 0) >= (Number(m.max_players) || 4)) return false;
    const mFrom = toMinutes(m.time);
    let mTo = toMinutes(m.time_end);
    if (!Number.isFinite(mTo)) mTo = mFrom + 90;
    // Slutter kampen efter midnat, er slutningen et lavere tal end starten.
    if (mTo < mFrom) mTo += DAY;
    return mFrom < to && mTo > from;
  });
}

/**
 * Opret kampen, meld opretteren på hold 1 og giv besked til dem, hvis niveau og region passer.
 * Skal opretteren selv godkende spillerne, får ingen besked.
 *
 * @returns {Promise<{ match: object, notified: number }>} kaster, hvis kampen ikke kunne oprettes.
 */
export async function createMatch({ row, user, displayName, email }) {
  const { data: match, error } = await supabase.from('matches').insert(row).select().single();
  if (error) throw error;
  try {
    await rpcJoinOpenMatch({
      matchId: match.id,
      team: 1,
      userName: displayName,
      userEmail: email,
      userEmoji: user.avatar || '🎾',
    });
  } catch (joinErr) {
    // Ingen kamp uden spillere, hvis opretteren ikke kan melde sig på.
    await supabase.from('matches').delete().eq('id', match.id);
    throw joinErr;
  }
  if (row.match_type === 'closed') return { match, notified: 0 };
  const { notified } = await notifyMatchWatchersForMatch(match.id);
  return { match, notified };
}
