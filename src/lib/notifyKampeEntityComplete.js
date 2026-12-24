import { supabase } from './supabase';
import { createNotificationsForUsers } from './notifications';
import { TOURNAMENT_ELO_LABEL, tournamentDefaultName, tournamentFormatLabel } from './tournamentCopy.js';

function isMissingEntityRpc(error) {
  const msg = String(error?.message || error || '').toLowerCase();
  return msg.includes('p_entity_type') || msg.includes('could not find the function');
}

/** Underret alle deltagere i en afsluttet Americano (undtagen actor). noElo: der var spillere uden appen med. */
export async function notifyAmericanoTournamentCompleted(tournament, actorUserId, { noElo = false } = {}) {
  if (!tournament?.id) return;
  const { data: parts, error } = await supabase
    .from('americano_participants')
    .select('user_id')
    .eq('tournament_id', tournament.id);
  if (error) {
    console.warn('notifyAmericano participants:', error.message);
    return;
  }
  const name = tournamentDefaultName(tournament);
  const ids = [...new Set((parts || []).map((p) => p.user_id).filter(Boolean))]
    .filter((id) => String(id) !== String(actorUserId));
  if (ids.length === 0) return;

  const title = `${tournamentFormatLabel(tournament.format)} er slut 🏆`;
  const body = noElo
    ? `Se, hvordan det gik i "${name}".`
    : `Se stillingen i "${name}", og hvad du fik i ${TOURNAMENT_ELO_LABEL}.`;

  const err = await createNotificationsForUsers(ids, 'americano_completed', title, body, null, {
    entityType: 'americano',
    entityId: tournament.id,
  });
  if (err && isMissingEntityRpc(err)) {
    console.warn(
      'Americano-notifikationer kræver notifications_kampe_entity_focus.sql i Supabase.',
    );
  }
}
