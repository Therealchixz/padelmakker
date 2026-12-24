import { formatMatchResultScore } from './matchResultScore.js';

function safePlayers(players) {
  return Array.isArray(players) ? players.filter((player) => player?.user_id) : [];
}

function playerTeamForUser(players, userId) {
  const player = safePlayers(players).find((row) => String(row.user_id) === String(userId));
  const team = Number(player?.team);
  return Number.isFinite(team) ? team : null;
}

export function canConfirmPadelMatchResult({
  result,
  players,
  confirmedBy,
  isAdmin = false,
}) {
  if (isAdmin) return { ok: true };
  if (!result?.submitted_by || !confirmedBy) {
    return { ok: false, reason: 'Resultatet skal bekræftes af en spiller fra modstanderholdet.' };
  }
  if (String(result.submitted_by) === String(confirmedBy)) {
    return { ok: false, reason: 'Resultatet skal bekræftes af en anden spiller fra modstanderholdet.' };
  }

  const submitterTeam = playerTeamForUser(players, result.submitted_by);
  const confirmerTeam = playerTeamForUser(players, confirmedBy);
  if (!confirmerTeam) {
    return { ok: false, reason: 'Resultatet skal bekræftes af en spiller fra modstanderholdet.' };
  }
  if (!submitterTeam) {
    return { ok: true };
  }
  if (submitterTeam === confirmerTeam) {
    return { ok: false, reason: 'Resultatet skal bekræftes af en spiller fra modstanderholdet.' };
  }

  return { ok: true };
}

/** Ens eget resultat, mens modstanderne ikke har svaret: det kan stadig rettes. */
export const ownPendingResult = (result, userId) =>
  (result && !result.confirmed && userId && String(result.submitted_by) === String(userId) ? result : null);

export function filterConfirmablePendingResults({
  results,
  playersByMatchId,
  userId,
  isAdmin = false,
}) {
  const rows = Array.isArray(results) ? results : [];
  return rows.filter((result) => {
    if (!result?.match_id || !userId) return false;
    if (String(result.submitted_by) === String(userId)) return false;

    const players =
      playersByMatchId instanceof Map
        ? playersByMatchId.get(result.match_id)
        : playersByMatchId?.[result.match_id];

    return canConfirmPadelMatchResult({
      result,
      players,
      confirmedBy: userId,
      isAdmin,
    }).ok;
  });
}

export async function confirmPadelMatchResult({
  supabaseClient,
  calculateAndApplyEloFn: _calculateAndApplyEloFn,
  createNotificationFn,
  createNotificationsForUsersFn,
  matchId,
  result,
  players,
  confirmedBy,
  isAdmin = false,
  showToast: _showToast,
}) {
  if (!result?.id) {
    return { ok: false, reason: 'Resultat ikke fundet.' };
  }

  const confirmationAccess = canConfirmPadelMatchResult({
    result,
    players,
    confirmedBy,
    isAdmin,
  });
  if (!confirmationAccess.ok) return confirmationAccess;

  const { data: confirmData, error: confirmError } = await supabaseClient.rpc(
    'confirm_match_result_and_apply_elo',
    { p_match_result_id: result.id },
  );
  if (confirmError) throw confirmError;
  // Den anden på holdet nåede det først, eller svaret nåede ikke frem sidste gang.
  if (/allerede bekræftet/i.test(confirmData?.error || '')) return { ok: true, eloApplied: true, already: true };
  if (confirmData?.error) {
    return { ok: false, reason: confirmData.error, eloApplied: false };
  }

  const eloPayload = confirmData?.elo || confirmData;
  const playersUpdated = Number(eloPayload?.players_updated) || 0;
  const scoreDisplay = formatMatchResultScore(result);
  const body =
    playersUpdated > 0
      ? `Kampen er afsluttet (${scoreDisplay}). Personlig ELO er opdateret.`
      : eloPayload?.guest_match
        ? `Kampen er afsluttet (${scoreDisplay}). Den tæller ikke i ELO, fordi der var en gæst med.`
        : `Kampen er afsluttet (${scoreDisplay}), men ELO blev ikke ændret.`;

  const playerIds = safePlayers(players).map((player) => player.user_id);
  if (createNotificationsForUsersFn) {
    await createNotificationsForUsersFn(
      playerIds,
      'result_confirmed',
      'Resultat bekræftet!',
      body,
      matchId,
    );
  } else {
    await Promise.allSettled(
      playerIds.map((userId) =>
        createNotificationFn(
          userId,
          'result_confirmed',
          'Resultat bekræftet!',
          body,
          matchId,
        ),
      ),
    );
  }

  return {
    ok: true,
    eloApplied: true,
    scoreDisplay,
    playersUpdated,
  };
}

/** Et resultat, der afvises, er væk, og kampen skal skrives ind igen. Derfor spørges der først. */
export const REJECT_RESULT_CONFIRM = {
  message: 'Er resultatet forkert? Så bliver det slettet, og I skal skrive det ind igen.',
  confirmLabel: 'Ja, afvis',
  danger: true,
};
export const REJECT_RESULT_TOAST = 'Resultatet er afvist. Skriv det rigtige ind fra kampen.';

export async function rejectPadelMatchResult({
  supabaseClient,
  createNotificationFn,
  createNotificationsForUsersFn,
  matchId,
  result,
  rejectedBy,
  rejecterName,
  onWarn,
}) {
  if (!result?.id) {
    return { ok: false, reason: 'Resultat ikke fundet.' };
  }

  const { data: removed, error: deleteError } = await supabaseClient
    .from('match_results')
    .delete()
    .eq('id', result.id)
    .select('id');
  if (deleteError) throw deleteError;
  if (!removed?.length) return { ok: false, reason: 'En anden har allerede svaret på resultatet.', gone: true };

  const submitterNotified = Boolean(result.submitted_by && String(result.submitted_by) !== String(rejectedBy));
  if (submitterNotified) {
    await createNotificationFn(
      result.submitted_by,
      'result_submitted',
      'Resultat afvist ❌',
      `${rejecterName || 'En spiller'} har afvist dit indberettede resultat. Indtast det igen.`,
      matchId,
    );
  }

  let adminsNotified = 0;
  try {
    const { data: admins, error } = await supabaseClient
      .from('profiles')
      .select('id')
      .eq('role', 'admin')
      .neq('id', rejectedBy);
    if (error) throw error;
    const adminRows = Array.isArray(admins) ? admins : [];
    adminsNotified = adminRows.length;
    const adminIds = adminRows.map((admin) => admin.id);
    const rejectBody = `${rejecterName || 'En spiller'} har afvist et indberettet resultat. Kampen venter på et nyt resultat.`;
    if (createNotificationsForUsersFn && adminIds.length > 0) {
      await createNotificationsForUsersFn(
        adminIds,
        'result_submitted',
        'Resultat afvist ❌',
        rejectBody,
        matchId,
      );
    } else {
      await Promise.allSettled(
        adminIds.map((adminId) =>
          createNotificationFn(
            adminId,
            'result_submitted',
            'Resultat afvist ❌',
            rejectBody,
            matchId,
          ),
        ),
      );
    }
  } catch (error) {
    if (typeof onWarn === 'function') onWarn(error);
  }

  return { ok: true, adminsNotified, submitterNotified };
}
