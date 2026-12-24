import { OpretKvittering } from '../../components/opret/OpretKvittering'
import { tidTekst } from '../../components/opret/OpretDele'
import { asParticipants, namesText, type NewPlayer } from '../../lib/americanoPlayers.js'
import { firstNameOrDeleted } from '../../lib/deletedPlayer.js'
import { SITE_ORIGIN } from '../../lib/siteMeta'
import { shareTournamentUrl } from '../../lib/tournamentShareText.js'
import { AmericanoListCard } from './AmericanoListCard'
import type { AmericanoTournament } from './types'

type Props = {
  tournament: AmericanoTournament
  creator: NewPlayer
  /** Dem, opretteren har sat på. */
  people: NewPlayer[]
  showToast: (message: string, type?: 'error' | 'success' | 'info') => void
  onClose: () => void
  onOpen: (tournamentId: string) => void
  onShare: (tournament: AmericanoTournament) => void
  onAddToCalendar: (tournament: AmericanoTournament) => void
}

/** Kvitteringen, når en Americano/Mexicano er oprettet. */
export function CreatedTournamentReceipt({ tournament: t, creator, people, showToast, onClose, onOpen, onShare, onAddToCalendar }: Props) {
  const full = people.length + 1 >= t.player_slots
  const asked = people.filter((p) => p.user_id).map((p) => firstNameOrDeleted(p.name))
  const next = full
    ? `Du starter turneringen, når ${asked.length > 0 ? 'alle har svaret, og ' : ''}I står på banen.`
    : t.is_public === false
      ? 'Kun dem, du sender den til, kan se den.'
      : 'Turneringen står på Kampe nu, så andre kan melde sig til.'
  return (
    <OpretKvittering
      title="Turneringen er oprettet"
      when={tidTekst({ date: t.tournament_date, time: t.time_slot, duration: t.duration_minutes })}
      news={[asked.length > 0 ? `${namesText(asked)} har fået besked og skal selv sige ja.` : '', next].filter(Boolean).join(' ')}
      {...(full ? { onOpen: () => onOpen(t.id) } : {
        inviteTitle: 'Kender du nogen, der vil med?',
        invite: 'Send den på WhatsApp, Messenger eller SMS. De kan melde sig til med det samme.',
      })}
      url={shareTournamentUrl(SITE_ORIGIN, t.id)}
      onShare={() => onShare(t)}
      onAddToCalendar={() => onAddToCalendar(t)}
      onClose={onClose}
      showToast={showToast}
    >
      <AmericanoListCard
        tournament={t}
        courtName={t.court_name || 'Bane ikke valgt'}
        participants={asParticipants([creator, ...people])}
        tournamentFull={full}
        status="registration"
        joined
        onClick={() => onOpen(t.id)}
      />
    </OpretKvittering>
  )
}
