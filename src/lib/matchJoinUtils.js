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
  bad_set: 'Sættet er ikke spillet færdigt.',
  set_order: 'Sættene har ændret sig. Se stillingen, og prøv igen.',
  decided: 'Kampen er allerede afgjort.',
  match_started: 'Kampen er i gang, så den kan ikke slettes. Tryk Fortryd start først.',
};

async function rpcMatchStep(fn, matchId, more = {}) {
  const { data, error } = await supabase.rpc(fn, { p_match_id: matchId, ...more });
  if (error) throw error;
  // `refused`: serveren svarede nej, så det, man ser, er måske gammelt. Ellers er det nettet.
  if (!data?.success) throw Object.assign(new Error(START_ERRORS[data?.error] || 'Det lykkedes ikke. Prøv igen.'), { refused: true });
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

/** "Luk kampen uden resultat": den tæller ikke med, og de andre får besked. */
export function rpcMarkMatchNotPlayed(matchId) {
  return rpcMatchStep('mark_match_not_played', matchId);
}

/**
 * Gem ét sæt, mens kampen spilles. `set` = null sletter det. Uden `replace` skriver man ikke oven i
 * et sæt, en af de andre har gemt imens: så er `already` sand, og `sets` er deres.
 * @param {string} matchId @param {number} setNumber
 * @param {import('./padelSetRules.js').PadelSet | null} set
 */
export function rpcSaveMatchSet(matchId, setNumber, set, replace = false) {
  return rpcMatchStep('save_match_set', matchId, {
    p_set: setNumber,
    p_team1: set?.gamesTeam1 ?? null,
    p_team2: set?.gamesTeam2 ?? null,
    p_tb1: set?.tiebreakTeam1 ?? null,
    p_tb2: set?.tiebreakTeam2 ?? null,
    p_replace: replace,
  });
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
