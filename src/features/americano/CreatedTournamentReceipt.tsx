import { OpretKvittering } from '../../components/opret/OpretKvittering'
import { tidTekst } from '../../components/opret/OpretDele'
import { SITE_ORIGIN } from '../../lib/siteMeta'
import { shareTournamentUrl } from '../../lib/tournamentShareText.js'
import { AmericanoListCard } from './AmericanoListCard'
import type { AmericanoTournament } from './types'

type Props = {
  tournament: AmericanoTournament
  creator: { user_id: string; display_name: string; avatar?: string | null }
  showToast: (message: string, type?: 'error' | 'success' | 'info') => void
  onClose: () => void
  onOpen: (tournamentId: string) => void
  onShare: (tournament: AmericanoTournament) => void
  onAddToCalendar: (tournament: AmericanoTournament) => void
}

/** Kvitteringen, når en Americano/Mexicano er oprettet. */
export function CreatedTournamentReceipt({ tournament: t, creator, showToast, onClose, onOpen, onShare, onAddToCalendar }: Props) {
  return (
    <OpretKvittering
      title="Turneringen er oprettet"
      when={tidTekst({ date: t.tournament_date, time: t.time_slot, duration: t.duration_minutes })}
      news={t.is_public === false
        ? 'Kun dem, du sender den til, kan se den.'
        : 'Den står på Kampe nu, så andre kan melde sig til.'}
      inviteTitle="Kender du nogen, der vil med?"
      invite="Send den på WhatsApp, Messenger eller SMS. De kan melde sig til med det samme."
      url={shareTournamentUrl(SITE_ORIGIN, t.id)}
      onShare={() => onShare(t)}
      onAddToCalendar={() => onAddToCalendar(t)}
      onClose={onClose}
      showToast={showToast}
    >
      <AmericanoListCard
        tournament={t}
        courtName={t.court_name || 'Bane ikke valgt'}
        participants={[creator]}
        status="registration"
        joined
        onClick={() => onOpen(t.id)}
      />
    </OpretKvittering>
  )
}
