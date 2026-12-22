import { DateTime } from 'luxon';
import { createNotification } from './notifications.js';
import { fmtClock } from './matchDisplayUtils.js';

/** Teksten i en invitation til en 2v2-kamp. */
export function matchInviteText(match, senderName) {
  const day = DateTime.fromISO(String(match?.date || '').slice(0, 10)).setLocale('da').toFormat('EEE d. MMM');
  const desc = match?.description ? ` - "${match.description}"` : '';
  return {
    title: `${senderName || 'En spiller'} inviterer dig til padel!`,
    body: `Du er inviteret til en kamp ${day} kl. ${fmtClock(match?.time)}${desc}. Gå til Kampe for at tilmelde dig.`,
  };
}

/** Sender invitationen. Kaster en fejl, hvis den ikke kunne sendes. */
export async function sendMatchInvite({ inviteeId, senderName, match }) {
  const { title, body } = matchInviteText(match, senderName);
  const error = await createNotification(inviteeId, 'match_invite', title, body, match.id);
  if (error) throw error;
}
