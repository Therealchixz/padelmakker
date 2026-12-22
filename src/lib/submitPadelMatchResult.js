import { buildMatchResultInsertPayload } from './matchResultPayload.js';
import { validateMatchRosterForElo, validateSubmittedPadelResult } from './padelResultGuards.js';

function defaultTeamOf(player) {
  return Number(player?.team);
}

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

  const { error } = await supabaseClient.from('match_results').insert(payload);
  if (error) throw error;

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
    : `${submitterName || 'En spiller'} har indsendt et resultat (${scoreDisplay}). Bekræft venligst.`;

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
