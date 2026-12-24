import { KampeCard, seatsLabel } from '../../components/kampe/KampeCard'
import { listDateParts } from '../../components/kampe/listDateParts.js'
import { formatTimeSlotDa } from '../../lib/matchDisplayUtils'
import { isGuestPlayer } from '../../lib/matchGuests.js'
import { levelRangeText } from '../../lib/padelLevelUtils'
import { shownTotalRounds, getAmericanoTournamentMeta, getTournamentFormatLabel } from './americanoDisplayUtils'
import type { AmericanoTournament } from './types'
import { countLabel } from '../../lib/danishCount'

type ParticipantPreview = {
  user_id: string
  display_name: string
  avatar?: string | null
  is_guest?: boolean | null
}

type Props = {
  tournament: AmericanoTournament
  courtName: string
  /** "3 km" fra spilleren, når vi kender begge steder. */
  distance?: string
  participants: ParticipantPreview[]
  status: 'registration' | 'playing' | 'completed'
  joined?: boolean
  /** Opretteren har sat dig på, og du har ikke svaret endnu. */
  asked?: boolean
  tournamentFull?: boolean
  liveRound?: number | null
  roundProgress?: {
    totalRounds: number
    completedRounds: number
    liveRound: number | null
  } | null
  myEloChange?: number | null
  onClick?: () => void
}

function levelLabel(t: AmericanoTournament): string {
  const min = t.level_min
  const max = t.level_max
  if (min != null && max != null) return levelRangeText(min, max)
  return 'Alle niveauer'
}

function priceLabel(t: AmericanoTournament): string {
  const p = Number(t.price_per_person)
  if (!Number.isFinite(p) || p <= 0 || t.payment_method === 'free') return 'Gratis'
  return p % 1 === 0 ? `${p} kr.` : `${p.toFixed(2).replace('.', ',')} kr.`
}

/**
 * Americano/Mexicano i listerne på Kampe. Samme kort som 2v2-kampene (KampeCard): tidspunkt,
 * navn og sted, mærke for formatet, hvem der er med, og én knap (ejeren 16. og 22. dec. 2026).
 * Er turneringen spillet, står datoen i stedet for klokkeslættet.
 */
export function AmericanoListCard({
  tournament,
  courtName,
  distance = '',
  participants,
  status,
  joined = false,
  asked = false,
  tournamentFull = false,
  liveRound = null,
  roundProgress = null,
  myEloChange = null,
  onClick,
}: Props) {
  const { maxPlayers, totalRounds: metaTotalRounds } = getAmericanoTournamentMeta(tournament)
  const totalRounds = shownTotalRounds(tournament.format, metaTotalRounds, roundProgress)
  const activeRound = roundProgress?.liveRound ?? liveRound
  const filled = participants.length
  const isCompleted = status === 'completed'
  const isPlaying = status === 'playing'
  const isFull = tournamentFull || (maxPlayers > 0 && filled >= maxPlayers)
  const left = maxPlayers > 0 ? Math.max(0, maxPlayers - filled) : 0
  const duration = Number(tournament.duration_minutes) || 0
  const played = isCompleted ? listDateParts(tournament.tournament_date) : null

  // Dit eget ELO-udfald, når du var med ("+12 ELO"); minus med rigtigt minustegn.
  const delta = isCompleted && joined && myEloChange != null && Number.isFinite(Number(myEloChange))
    ? Math.round(Number(myEloChange))
    : null

  const detail = isCompleted
    ? ''
    : isPlaying
      ? activeRound != null && totalRounds > 0 ? `Runde ${activeRound} af ${totalRounds}` : ''
      : `${levelLabel(tournament)} · ${priceLabel(tournament)}`

  const action = isCompleted
    ? { label: 'Se resultat', secondary: true }
    : isPlaying
      ? { label: 'Se stillingen', secondary: true }
      : asked
        ? { label: 'Svar' }
        : joined || isFull
          ? { label: 'Se turneringen', secondary: true }
          : { label: 'Tilmeld mig' }

  return (
    <KampeCard
      id={`pm-americano-${tournament.id}`}
      lead={played ? `${played.day}.` : formatTimeSlotDa(tournament.time_slot)}
      leadNote={played ? played.mon : duration > 0 ? `${duration} min` : ''}
      title={tournament.name}
      meta={[courtName, distance].filter(Boolean).join(' · ')}
      tags={[
        { label: getTournamentFormatLabel(tournament.format) },
        ...(isPlaying ? [{ label: 'I gang', tone: 'live' as const }] : []),
        ...(joined && !isCompleted ? [{ label: asked ? 'Er du med?' : 'Du er med', tone: 'mine' as const }] : []),
      ]}
      detail={detail}
      people={participants.map((p) => ({ id: p.user_id, name: p.display_name, avatar: p.avatar, guest: isGuestPlayer(p) }))}
      seats={
        isCompleted || isPlaying
          ? delta != null
            ? `${delta < 0 ? '\u2212' : '+'}${Math.abs(delta)} ELO`
            : filled > 0 ? countLabel(filled, 'spiller', 'spillere') : ''
          : seatsLabel(left)
      }
      seatsTone={status === 'registration' && left > 0 ? 'open' : 'quiet'}
      dull={status === 'registration' && isFull && !joined}
      action={action}
      onOpen={onClick}
    />
  )
}
