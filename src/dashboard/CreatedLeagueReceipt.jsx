/** Kvitteringen, når en liga er oprettet. */
import { OpretKvittering } from '../components/opret/OpretKvittering';
import { buildKampeLigaDetailPath } from '../lib/kampeDetailRoutes';
import { shortDay } from '../lib/opretTid';
import { absoluteUrl } from '../lib/siteMeta';
import { OpenLeagueCard } from './LigaOverview';

/**
 * @param {{
 *   league: any,
 *   showToast: (message: string, type?: 'error' | 'success' | 'info') => void,
 *   onClose: () => void,
 *   onOpen: (leagueId: string) => void,
 *   onShare: (league: any) => void,
 * }} props
 */
export function CreatedLeagueReceipt({ league, showToast, onClose, onOpen, onShare }) {
  return (
    <OpretKvittering
      title="Ligaen er oprettet"
      when={`Spilles ${shortDay(league.start_date)} – ${shortDay(league.end_date)}`}
      news={`Hold kan tilmelde sig nu. Sidste dag er ${shortDay(league.registration_deadline)}`}
      inviteTitle="Kender du nogen, der vil med?"
      invite="Send den på WhatsApp, Messenger eller SMS. De kan tilmelde et hold med det samme."
      url={absoluteUrl(buildKampeLigaDetailPath(league.id))}
      onShare={() => onShare(league)}
      onClose={onClose}
      showToast={showToast}
    >
      <OpenLeagueCard
        item={{ league, regionLabel: league.region || '', regCount: 0, maxTeams: league.max_teams, joined: false }}
        onOpen={() => onOpen(league.id)}
        quiet
      />
    </OpretKvittering>
  );
}
