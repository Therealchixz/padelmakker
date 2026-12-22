import { Check, TrendingDown, TrendingUp } from 'lucide-react'
import { AvatarCircle } from '../../components/AvatarCircle'
import {
  EventListCard,
  ListCardCta,
  ListRosterCount,
  ListSlots,
} from '../../components/kampe/EventListCard'
import { formatTimeSlotDa } from '../../lib/matchDisplayUtils'
import {
  getAmericanoTournamentMeta,
  getTournamentFormatLabel,
  playerInitials,
} from './americanoDisplayUtils'
import type { AmericanoTournament } from './types'
import { countLabel } from '../../lib/danishCount'

type ParticipantPreview = {
  user_id: string
  display_name: string
  avatar?: string | null
}

type Props = {
  tournament: AmericanoTournament
  courtName: string
  participants: ParticipantPreview[]
  status: 'registration' | 'playing' | 'completed'
  joined?: boolean
  tournamentFull?: boolean
  liveRound?: number | null
  roundProgress?: {
    totalRounds: number
    completedRounds: number
    liveRound: number | null
  } | null
  myEloChange?: number | null
  playedDurationMinutes?: number | null
  onClick?: () => void
}

const MAX_AVATARS = 4

function fmtLevel(v: number | null | undefined): string {
  const n = Number(v)
  if (!Number.isFinite(n)) return ''
  return n.toFixed(1).replace('.', ',')
}

function levelLabel(t: AmericanoTournament): string {
  const min = t.level_min
  const max = t.level_max
  if (min != null && max != null) return `Niveau ${fmtLevel(min)}–${fmtLevel(max)}`
  return 'Alle niveauer'
}

function endTimeLabel(timeSlot: string, durationMinutes: number | null | undefined): string {
  const [h, m] = String(timeSlot || '').split(':').map(Number)
  if (!Number.isFinite(h) || !Number.isFinite(m)) return ''
  const dur = Number(durationMinutes) || 0
  if (dur <= 0) return ''
  const end = h * 60 + m + dur
  return `${String(Math.floor(end / 60) % 24).padStart(2, '0')}:${String(end % 60).padStart(2, '0')}`
}

function priceLabel(t: AmericanoTournament): string {
  const p = Number(t.price_per_person)
  if (!Number.isFinite(p) || p <= 0 || t.payment_method === 'free') return 'Gratis'
  return p % 1 === 0 ? `${p} kr.` : `${p.toFixed(2).replace('.', ',')} kr.`
}

/**
 * Americano/Mexicano i listen på Kampe. Samme slags kort som 2v2-kampene (EventListCard):
 * dato til venstre, navn og tid/sted, mærker for format, niveau og pris, status til
 * højre, pladserne som små felter og én knap (ejeren 16. dec. 2026).
 */
export function AmericanoListCard({
  tournament,
  courtName,
  participants,
  status,
  joined = false,
  tournamentFull = false,
  liveRound = null,
  roundProgress = null,
  myEloChange = null,
  onClick,
}: Props) {
  const { maxPlayers, totalRounds: metaTotalRounds } = getAmericanoTournamentMeta(tournament)
  const totalRounds = roundProgress?.totalRounds ?? metaTotalRounds
  const filled = participants.length
  const isCompleted = status === 'completed'
  const isPlaying = status === 'playing'
  const formatLabel = getTournamentFormatLabel(tournament.format)
  const activeRound = roundProgress?.liveRound ?? liveRound

  const startTime = formatTimeSlotDa(tournament.time_slot)
  const endTime = endTimeLabel(tournament.time_slot, tournament.duration_minutes)
  const timeRange = endTime ? `${startTime}–${endTime}` : startTime

  const showMyEloDelta =
    isCompleted && joined && myEloChange != null && Number.isFinite(Number(myEloChange))
  const eloDelta = showMyEloDelta ? Number(myEloChange) : null

  const visibleParticipants = participants.slice(0, MAX_AVATARS)
  const overflow = Math.max(0, filled - MAX_AVATARS)
  const isFull = tournamentFull || (maxPlayers > 0 && filled >= maxPlayers)
  const left = maxPlayers > 0 ? Math.max(0, maxPlayers - filled) : 0

  // Samme status-mærker som på 2v2-kortene.
  const badge = isPlaying
    ? { label: 'LIVE', tone: 'live' }
    : isCompleted
      ? { label: 'Afsluttet', tone: 'warm' }
      : isFull
        ? { label: 'Fuld', tone: 'full' }
        : left === 1
          ? { label: '1 plads', tone: 'warm' }
          : { label: 'Åben', tone: 'open' }

  const chips = isCompleted
    ? [{ label: formatLabel, tone: 'neutral' as const }]
    : [
        { label: formatLabel, tone: 'neutral' as const },
        { label: levelLabel(tournament), tone: 'niveau' as const },
        ...(status === 'registration' ? [{ label: priceLabel(tournament), tone: 'neutral' as const }] : []),
      ]

  const avatarPill = filled > 0 ? (
    <div className="pm-kampe-v2-list-teams">
      <div className="pm-kampe-v2-list-team pm-kampe-v2-list-team--pill pm-kampe-v2-list-team--t1" aria-hidden>
        {visibleParticipants.map((p) => (
          <AvatarCircle
            key={p.user_id}
            avatar={p.avatar || playerInitials(p.display_name)}
            name={p.display_name}
            size={28}
            emojiSize="11px"
          />
        ))}
        {overflow > 0 ? <span className="pm-list-more">+{overflow}</span> : null}
      </div>
    </div>
  ) : null

  return (
    <EventListCard
      id={`pm-americano-${tournament.id}`}
      date={tournament.tournament_date}
      title={tournament.name}
      meta={(
        <>
          <span>Kl. {timeRange}</span>
          {courtName ? <span className="pm-kampe-v2-list-meta-place">{courtName}</span> : null}
        </>
      )}
      chips={chips}
      badge={badge}
      ariaLabel={`Åbn ${formatLabel}: ${tournament.name}`}
      onClick={onClick}
      style={{ scrollMarginTop: '88px' }}
    >
      <div className="pm-kampe-v2-list-card-bottom pm-kampe-v2-list-card-bottom--open">
        {status === 'registration' ? (
          <>
            <div className="pm-kampe-v2-list-roster">
              <ListSlots
                taken={filled}
                max={maxPlayers}
                mine={joined ? 1 : 0}
                label={`${filled} af ${maxPlayers} pladser taget${joined ? ', heraf din' : ''}`}
              />
              <ListRosterCount filled={filled} max={maxPlayers} full={isFull && !joined} />
            </div>
            {joined ? (
              <ListCardCta secondary label="Tilmeldt" icon={<Check size={15} strokeWidth={3} aria-hidden />} />
            ) : isFull ? (
              <ListCardCta secondary label="Fyldt op" />
            ) : (
              <ListCardCta label="Tilmeld mig" />
            )}
          </>
        ) : (
          <>
            <div className="pm-kampe-v2-list-roster">
              {avatarPill}
              <div className="pm-kampe-v2-list-roster-meta">
                <span className="pm-kampe-v2-list-roster-count">
                  {isPlaying
                    ? `${activeRound != null && totalRounds > 0 ? `Runde ${activeRound} af ${totalRounds}` : 'I gang'} · ${countLabel(filled, 'spiller', 'spillere')}`
                    : `${countLabel(totalRounds, 'runde', 'runder')} · ${countLabel(filled, 'spiller', 'spillere')}`}
                </span>
              </div>
            </div>
            {showMyEloDelta && eloDelta != null ? (
              <div className="pm-kampe-v2-list-roster-meta pm-kampe-v2-list-roster-meta--center">
                <span className={`pm-kampe-v2-list-elo-result${eloDelta >= 0 ? ' pm-kampe-v2-list-elo-result--up' : ' pm-kampe-v2-list-elo-result--down'}`}>
                  {eloDelta >= 0 ? <TrendingUp size={13} aria-hidden /> : <TrendingDown size={13} aria-hidden />}
                  Elo {eloDelta >= 0 ? '+' : '−'}{Math.abs(eloDelta)}
                </span>
              </div>
            ) : null}
            <ListCardCta secondary label={isPlaying ? 'Se stillingen' : 'Se detaljer →'} />
          </>
        )}
      </div>
    </EventListCard>
  )
}
