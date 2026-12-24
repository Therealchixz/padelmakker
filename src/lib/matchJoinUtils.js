import { supabase } from './supabase.js';
import { mapJoinMatchError, mapLeaveMatchError, mapKickMatchError } from './matchJoinErrorUtils.js';

export { mapJoinMatchError, mapLeaveMatchError, mapKickMatchError } from './matchJoinErrorUtils.js';

export async function rpcJoinOpenMatch({
  matchId,
  team = null,
  courtSide = null,
  userName,
  userEmail,
  userEmoji,
}) {
  const { data, error } = await supabase.rpc('join_open_match', {
    p_match_id: matchId,
    p_team: team,
    p_court_side: courtSide || null,
    p_user_name: userName || null,
    p_user_email: userEmail || null,
    p_user_emoji: userEmoji || '🎾',
  });
  const msg = mapJoinMatchError(data, error);
  if (msg) throw new Error(msg);
  return data;
}

export async function rpcLeaveMatch(matchId) {
  const { data, error } = await supabase.rpc('leave_match', {
    p_match_id: matchId,
  });
  const msg = mapLeaveMatchError(data, error);
  if (msg) throw new Error(msg);
  return data;
}

const START_ERRORS = {
  not_in_match: 'Kun spillerne i kampen kan gøre det.',
  match_locked: 'Kampen er allerede afsluttet eller aflyst.',
  match_not_found: 'Kampen findes ikke længere.',
  not_full: 'I skal være to på hvert hold, før kampen kan starte.',
  too_early: 'Det er for tidligt endnu.',
  has_result: 'Der er allerede tastet et resultat.',
  not_creator: 'Kun kampens opretter kan gøre det.',
  match_started: 'Kampen er i gang, så den kan ikke slettes. Tryk Fortryd start først.',
};

async function rpcMatchStep(fn, matchId) {
  const { data, error } = await supabase.rpc(fn, { p_match_id: matchId });
  if (error) throw error;
  if (!data?.success) throw new Error(START_ERRORS[data?.error] || 'Det lykkedes ikke. Prøv igen.');
  return data;
}

/** "Start kamp": alle fire spillere, fra en time før. */
export function rpcStartMatch(matchId) {
  return rpcMatchStep('start_full_match', matchId);
}

/** "Fortryd start": blev der trykket for tidligt, kan holdene ændres, eller en gæst sættes på igen. */
export function rpcUndoMatchStart(matchId) {
  return rpcMatchStep('undo_match_start', matchId);
}

/** "Slet kamp" for opretteren: de andre får besked, og kampen er væk, i ét hug. */
export function rpcCancelMatch(matchId) {
  return rpcMatchStep('cancel_open_match', matchId);
}

/** "Kampen blev ikke spillet": lukker kampen og giver de andre besked. */
export function rpcMarkMatchNotPlayed(matchId) {
  return rpcMatchStep('mark_match_not_played', matchId);
}

export async function rpcKickPlayer(matchId, targetUserId) {
  const { data, error } = await supabase.rpc('kick_player_from_match', {
    p_match_id: matchId,
    p_target_user_id: targetUserId,
  });
  const msg = mapKickMatchError(data, error);
  if (msg) throw new Error(msg);
  return data;
}
