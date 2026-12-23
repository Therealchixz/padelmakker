/** Opret en 2v2-kamp, og find de åbne kampe, man kunne melde sig til i stedet. */

import { supabase } from './supabase';
import { isMatchForMe, spotsLeft } from './foersteKamp.js';
import { fetchProfilesByIdMap, MATCH_PLAYERS_SAFE_SELECT, PROFILE_MAKKERE_SELECT } from './profileQueries';
import { rpcJoinOpenMatch } from './matchJoinUtils';
import { notifyMatchWatchersForMatch } from './matchWatchUtils';
import { toMinutes } from './opretTid.js';

const DAY = 24 * 60;

/**
 * Åbne kampe på de dage, som brugeren kan melde sig til: plads, niveau og højst 50 km væk.
 * Kaster, hvis de ikke kunne hentes, så "ingen kampe" altid er sandt.
 *
 * @returns {Promise<{ matches: object[], profiles: Record<string, object> }>} hver kamp har
 *   `players` og `left` (ledige pladser). profiles: spillerne og opretterne, efter id.
 */
export async function findMatchesForMe(user, dates) {
  const { data, error } = await supabase
    .from('matches')
    .select('id, creator_id, date, time, time_end, court_name, level_range, current_players, max_players, match_type, status, price_per_person, payment_method')
    .in('date', dates)
    .eq('status', 'open')
    .neq('match_type', 'closed')
    .order('date')
    .order('time')
    .limit(60);
  if (error) throw error;
  if (!data?.length) return { matches: [], profiles: {} };

  const { data: joined, error: joinedError } = await supabase
    .from('match_players')
    .select(MATCH_PLAYERS_SAFE_SELECT)
    .in('match_id', data.map((m) => m.id));
  if (joinedError) throw joinedError;
  const playersOf = (m) => (joined || []).filter((p) => String(p.match_id) === String(m.id));
  const profiles = await fetchProfilesByIdMap(
    [...data.map((m) => m.creator_id), ...(joined || []).map((p) => p.user_id)],
    PROFILE_MAKKERE_SELECT,
  );
  return {
    profiles,
    matches: data
      .map((m) => ({ ...m, players: playersOf(m), left: spotsLeft(m, playersOf(m)) }))
      .filter((m) => isMatchForMe(user, m, profiles[String(m.creator_id)], m.players)),
  };
}

/**
 * De af dem, som overlapper tidsrummet. Så kan man melde sig til en af dem i stedet for at oprette
 * en kamp mere.
 */
export async function findOverlappingOpenMatches({ user, date, time, duration }) {
  const { matches } = await findMatchesForMe(user, [date]);
  const from = toMinutes(time);
  const to = from + duration;
  return matches.filter((m) => {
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
