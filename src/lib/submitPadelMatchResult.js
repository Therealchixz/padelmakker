import { playerFirstName } from './matchPlayerCourtSide.js';
import { scoreSeenFrom } from './matchResultScore.js';
import { buildMatchResultInsertPayload } from './matchResultPayload.js';
import { validateMatchRosterForElo, validateSubmittedPadelResult } from './padelResultGuards.js';

function defaultTeamOf(player) {
  return Number(player?.team);
}

/**
 * Der ligger allerede et resultat (databasen tager kun ét pr. kamp). Er det mit eget, nåede svaret
 * bare ikke frem sidste gang. Ellers var en anden hurtigere.
 */
async function existingResult({ supabaseClient, matchId, roster, submittedBy, scoreDisplay, getTeam }) {
  const { data, error } = await supabaseClient
    .from('match_results')
    .select('submitted_by, score_display, confirmed')
    .eq('match_id', matchId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return { reason: 'Resultatet blev ikke gemt. Prøv igen.', code: 'gone' };
  if (String(data.submitted_by) === String(submittedBy) && data.score_display === scoreDisplay) return { mine: true };
  if (data.confirmed) return { reason: 'Resultatet er allerede bekræftet.', code: 'taken' };
  const myTeam = getTeam(roster.find((p) => String(p.user_id) === String(submittedBy)));
  const writer = roster.find((p) => p.user_id && String(p.user_id) === String(data.submitted_by));
  return {
    reason: `${writer ? playerFirstName(writer) : 'En anden'} har allerede skrevet ${scoreSeenFrom(data.score_display, myTeam)} ind. Passer det?`,
    code: 'taken',
  };
}

/** `replaces`: ens eget resultat, der ikke er bekræftet endnu, og som bliver rettet. */
export async function submitPadelMatchResult({
  supabaseClient,
  createNotificationFn,
  createNotificationsForUsersFn,
  matchId,
  players,
  submittedBy,
  submitterName,
  result,
  getTeam = defaultTeamOf,
  replaces = null,
}) {
  const roster = Array.isArray(players) ? players : [];
  const rosterCheck = validateMatchRosterForElo(roster, getTeam);
  if (!rosterCheck.ok) {
    return {
      ok: false,
      reason: rosterCheck.reason || 'Kampen har ikke en gyldig 2v2-holdopsætning.',
      code: 'invalid_roster',
    };
  }

  const resultCheck = validateSubmittedPadelResult(result);
  if (!resultCheck.ok) {
    return {
      ok: false,
      reason: resultCheck.reason || 'Resultatet er ikke gyldigt.',
      code: 'invalid_result',
    };
  }

  const payload = buildMatchResultInsertPayload({
    matchId,
    players: roster,
    submittedBy,
    result,
  });
  const scoreDisplay = payload.score_display;

  if (replaces?.id) {
    const { error: removeError } = await supabaseClient.from('match_results').delete().eq('id', replaces.id).eq('confirmed', false);
    if (removeError) throw removeError;
  }
  const { error } = await supabaseClient.from('match_results').insert(payload);
  if (error) {
    // 23505: der er allerede et resultat. P0001: det er endda bekræftet, så kampen er slut.
    if (!['23505', 'P0001'].includes(error.code)) throw error;
    const existing = await existingResult({ supabaseClient, matchId, roster, submittedBy, scoreDisplay, getTeam });
    if (existing.code === 'gone' && error.code === 'P0001') throw error;
    if (!existing.mine) return { ok: false, ...existing };
  }

  const opponentIds = roster
    .filter((player) => player.user_id != null && String(player.user_id) !== String(submittedBy))
    .map((player) => player.user_id);
  // Er begge modstandere gæster, gælder resultatet med det samme (databasen
  // bekræfter det selv), så ingen skal bekræfte noget.
  const submitterTeam = getTeam(roster.find((player) => String(player.user_id) === String(submittedBy)));
  const opponents = roster.filter((player) => getTeam(player) !== submitterTeam);
  const settledAtOnce = Number.isFinite(submitterTeam) && opponents.length === 2 && opponents.every((p) => p.is_guest === true);
  const submitBody = settledAtOnce
    ? `${submitterName || 'En spiller'} har tastet resultatet (${scoreDisplay}). Kampen er afsluttet.`
    : `${submitterName || 'En spiller'} har ${replaces?.id ? 'rettet resultatet til' : 'indsendt et resultat'} ${replaces?.id ? scoreDisplay : `(${scoreDisplay})`}. Bekræft venligst.`;

  if (createNotificationsForUsersFn && opponentIds.length > 0) {
    await createNotificationsForUsersFn(
      opponentIds,
      'result_submitted',
      'Resultat indsendt 📊',
      submitBody,
      matchId,
    );
  } else {
    await Promise.all(
      opponentIds.map((userId) =>
        createNotificationFn(
          userId,
          'result_submitted',
          'Resultat indsendt 📊',
          submitBody,
          matchId,
        ),
      ),
    );
  }

  return { ok: true, scoreDisplay, payload, settledAtOnce };
}
