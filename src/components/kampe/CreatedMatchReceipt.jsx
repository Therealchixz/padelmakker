/** Kvitteringen, når en 2v2-kamp er oprettet. */
import { OpretKvittering } from '../opret/OpretKvittering';
import { KampeMatchListCard } from './KampeMatchListCard';
import { countLabel } from '../../lib/danishCount';
import { parseMatchLevelRange } from '../../lib/matchLevelRange';
import { matchTimeLabel } from '../../lib/matchDisplayUtils';
import { dayText } from '../../lib/opretTid';
import { SITE_ORIGIN } from '../../lib/siteMeta';
import { shareMatchUrl, shareSpotsLeft } from '../../lib/matchShareText.js';

function newsText(m, isClosed) {
  if (isClosed) return 'Den står på Kampe nu. Du siger ja eller nej til dem, der vil med.';
  if (m.notified > 0) return `${countLabel(m.notified, 'spiller', 'spillere')} på dit niveau har fået besked.`;
  return 'Den står på Kampe nu, så andre kan melde sig til.';
}

/**
 * @param {{
 *   match: any,
 *   user: any,
 *   displayName: string,
 *   showToast: (message: string, type?: 'error' | 'success' | 'info') => void,
 *   onClose: () => void,
 *   onOpen: (matchId: string) => void,
 *   onAddToCalendar: (match: any) => void,
 *   onShare: (match: any) => void,
 * }} props
 */
export function CreatedMatchReceipt({ match: m, user, displayName, showToast, onClose, onOpen, onAddToCalendar, onShare }) {
  const isClosed = m.match_type === 'closed';
  return (
    <OpretKvittering
      title="Kampen er oprettet"
      when={`${dayText(m.date)} ${matchTimeLabel(m)}`}
      news={newsText(m, isClosed)}
      inviteTitle="Kender du nogen, der vil med?"
      invite={`Send den på WhatsApp, Messenger eller SMS. De kan ${isClosed ? 'bede om en plads' : 'melde sig til'} med det samme.`}
      url={shareMatchUrl(SITE_ORIGIN, m.id)}
      onShare={() => onShare(m)}
      onAddToCalendar={() => onAddToCalendar(m)}
      onClose={onClose}
      showToast={showToast}
    >
      <KampeMatchListCard
        match={m}
        players={[{ user_id: user.id, user_name: displayName, user_emoji: user.avatar }]}
        matchPrefs={parseMatchLevelRange(m.level_range)}
        status="open"
        left={shareSpotsLeft(m)}
        isClosed={isClosed}
        joined
        onClick={() => onOpen(m.id)}
      />
    </OpretKvittering>
  );
}
