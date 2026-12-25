import type { ReactNode } from 'react'
import { Plus, X } from 'lucide-react'
import '../../styles/kampdetalje.css'
import { resolveCourtNameDirectionsQuery } from '../../lib/kampeListFilterCore'
import { isAvatarUrl } from '../../lib/avatarUpload'
import { AvatarImage } from '../../components/AvatarCircle'
import { PadelRacketIcon, isDefaultAvatar } from '../../components/PadelRacketIcon'
import { shortNames } from '../../lib/americanoPlayers.js'
import { nameInitials } from '../../lib/nameInitials'
import { useSheet } from '../../lib/useSheet'
import { KampeCreateHeader } from '../../components/kampe/KampeRedesignToolbar'
import { CreatorTag } from '../../components/kampe/CreatorTag'
import { EventDetailHero } from '../../components/kampe/EventDetailHero'
import { formatMatchDateHeadlineDa } from '../../lib/matchDisplayUtils'
import { levelRangeText } from '../../lib/padelLevelUtils'
import {
  shownTotalRounds,
  formatAmericanoLiveRoundLabel,
  formatCourtsBenchDetail,
  getAmericanoTournamentMeta,
  getAmericanoDurationLabel,
  getTournamentFormatLabel,
  resolveAmericanoCourtName,
  tournamentTimeLabel,
} from './americanoDisplayUtils'
import type { AmericanoTournament } from './types'

export type AmericanoDetailPlayer = {
  id: string
  user_id: string
  name: string
  avatar?: string | null
  /** En ven uden appen. */
  guest?: boolean
  /** "Uden appen" eller "Har ikke svaret". */
  note?: string
  isMe?: boolean
  isCreator?: boolean
  elo?: number | null
  /** ELO hentes stadig: linjen holder pladsen, så kortene ikke hopper. */
  eloPending?: boolean
  points?: number | null
  eloChange?: number | null
  onView?: () => void
  onKick?: () => void
  kickBusy?: boolean
}

type Props = {
  me?: object | null
  open: boolean
  onClose: () => void
  presentation?: 'sheet' | 'page'
  tournament: AmericanoTournament | null
  courts: { id: string; name: string }[]
  dateLabel: string
  status: 'registration' | 'playing' | 'completed'
  participants: AmericanoDetailPlayer[]
  joined?: boolean
  tournamentFull?: boolean
  liveRound?: number | null
  roundProgress?: {
    totalRounds: number
    completedRounds: number
    liveRound: number | null
  } | null
  playedDurationMinutes?: number | null
  description?: string | null
  actions?: ReactNode
  /** Hvad sker der nu? Linjen over hovedknappen. */
  nextStep?: string
  extras?: ReactNode
  /** Din kamp, stilling og kampe (i gang), eller vinder og slutstilling (spillet). */
  results?: ReactNode
  /** Opretteren kan trykke på en ledig plads og sætte en på. */
  onAddPlayer?: () => void
}

function badgeToneClass(tone: string) {
  if (tone === 'live') return 'pm-kampe-v2-badge--live'
  if (tone === 'open') return 'pm-kampe-v2-badge--open'
  if (tone === 'full') return 'pm-kampe-v2-badge--full'
  if (tone === 'closed') return 'pm-kampe-v2-badge--closed'
  return 'pm-kampe-v2-badge--neutral'
}

function PlayerTile({
  player,
  shortName = '',
  onAdd,
}: {
  /** Udelades, når pladsen er ledig. */
  player?: AmericanoDetailPlayer
  shortName?: string
  onAdd?: () => void
}) {
  if (!player && onAdd) {
    return (
      <button type="button" className="pm-americano-v2-detail-player pm-americano-v2-detail-player--add" onClick={onAdd}>
        <span className="pm-americano-v2-detail-player-avatar">
          <Plus size={20} strokeWidth={2.5} aria-hidden />
        </span>
        <span className="pm-americano-v2-detail-player-name">Tilføj</span>
      </button>
    )
  }
  if (!player) {
    return (
      <div className="pm-americano-v2-detail-player pm-americano-v2-detail-player--empty">
        <div className="pm-americano-v2-detail-player-avatar pm-americano-v2-detail-player-avatar--empty">
          <Plus size={14} aria-hidden />
        </div>
        <span className="pm-americano-v2-detail-player-name">Ledig</span>
      </div>
    )
  }

  const av = player.avatar
  const initials = <span>{nameInitials(player.name) || <PadelRacketIcon size={24} />}</span>
  const avatarInner =
    av && isAvatarUrl(av) ? (
      <AvatarImage avatar={av}>{initials}</AvatarImage>
    ) : av && !isDefaultAvatar(av) ? (
      <span>{av}</span>
    ) : (
      initials
    )

  const avatarEl = (
    <div className={`pm-americano-v2-detail-player-avatar${player.guest ? ' pm-americano-v2-detail-player-avatar--guest' : ''}`}>{avatarInner}</div>
  )

  return (
    <div className="pm-americano-v2-detail-player">
      {player.onView ? (
        <button
          type="button"
          className="pm-americano-v2-detail-player-btn"
          onClick={player.onView}
          aria-label={`Se statistik for ${player.name}`}
        >
          {avatarEl}
        </button>
      ) : (
        avatarEl
      )}
      {player.onKick ? (
        <button
          type="button"
          className="pm-americano-v2-detail-player-kick"
          onClick={player.onKick}
          disabled={player.kickBusy}
          aria-label={`Fjern ${player.name}`}
        >
          <X size={14} strokeWidth={2.5} aria-hidden />
        </button>
      ) : null}
      <span className={`pm-americano-v2-detail-player-name${player.isMe ? ' pm-americano-v2-detail-player-name--me' : ''}`}>
        {shortName}
        {player.isMe ? ' (dig)' : ''}
        {player.isCreator ? <CreatorTag /> : null}
      </span>
      {player.note ? <span className="pm-americano-v2-detail-player-elo">{player.note}</span> : null}
      {!player.note && player.elo != null && Number.isFinite(player.elo) ? (
        <span className="pm-americano-v2-detail-player-elo">ELO {Math.round(player.elo)}</span>
      ) : null}
      {!player.note && player.eloPending ? (
        <span className="pm-americano-v2-detail-player-elo" aria-hidden>{'\u00a0'}</span>
      ) : null}
      {player.eloChange != null && Number.isFinite(player.eloChange) ? (
        <span
          className={`pm-americano-v2-detail-player-elo-delta${player.eloChange >= 0 ? ' pm-americano-v2-detail-player-elo-delta--up' : ' pm-americano-v2-detail-player-elo-delta--down'}`}
        >
          {player.eloChange >= 0 ? '+' : ''}
          {player.eloChange} ELO
        </span>
      ) : null}
      {player.points != null ? (
        <span className="pm-americano-v2-detail-player-points">{player.points} pt</span>
      ) : null}
    </div>
  )
}

export function AmericanoDetailSheet({
  open,
  onClose,
  presentation = 'sheet',
  tournament,
  courts,
  dateLabel,
  status,
  participants,
  joined: _joined = false,
  tournamentFull = false,
  liveRound = null,
  roundProgress = null,
  playedDurationMinutes = null,
  description,
  actions,
  nextStep = '',
  extras,
  results = null,
  onAddPlayer,
  me = null,
}: Props) {
  const isPage = presentation === 'page'
  const { sheetRef, backdropRef } = useSheet(open && !isPage, onClose)

  if (!open || !tournament) return null

  const courtName = resolveAmericanoCourtName(tournament.court_id, courts, tournament.court_name)
  const directionsQuery = resolveCourtNameDirectionsQuery(courtName)
  const isCompleted = status === 'completed'
  const { maxPlayers, totalRounds: metaTotalRounds, estMinutes, courts: courtsPerRound, bench } =
    getAmericanoTournamentMeta(tournament)
  // En afsluttet turnering har det antal runder, der blev spillet.
  const totalRounds = isCompleted
    ? roundProgress?.totalRounds ?? metaTotalRounds
    : shownTotalRounds(tournament.format, metaTotalRounds, roundProgress)
  const activeLiveRound = liveRound ?? roundProgress?.liveRound
  const courtsBenchDetail = formatCourtsBenchDetail(courtsPerRound, bench)
  const durationLabel = getAmericanoDurationLabel(status, playedDurationMinutes, estMinutes)
  const filled = participants.length
  const short = shortNames(participants.map((p) => ({ id: p.id, display_name: p.name })))
  const emptySlots = Math.max(0, maxPlayers - filled)
  const fillPct = maxPlayers > 0 ? Math.min(100, Math.round((filled / maxPlayers) * 100)) : 0
  const isPlaying = status === 'playing'

  let badgeLabel = 'Åben'
  let badgeTone = 'open'
  if (isCompleted) {
    badgeLabel = 'Afsluttet'
    badgeTone = 'closed'
  } else if (isPlaying) {
    badgeTone = 'live'
    badgeLabel =
      activeLiveRound != null && totalRounds > 0
        ? formatAmericanoLiveRoundLabel(activeLiveRound, totalRounds)
        : 'I gang'
  } else if (tournamentFull) {
    badgeLabel = 'Fuld'
    badgeTone = 'full'
  }

  // Pris — vises i samme ikon-info-kort som på 2v2-detaljen
  const priceNum = Number(tournament.price_per_person)
  const isFree = tournament.payment_method === 'free' || !Number.isFinite(priceNum) || priceNum <= 0
  const priceText = isFree ? 'Gratis' : (priceNum % 1 === 0 ? `${priceNum} kr.` : `${priceNum.toFixed(2).replace('.', ',')} kr.`)
  const paymentSub = isFree
    ? null
    : `pr. person${tournament.payment_method === 'cash' ? ' · betales ved fremmøde' : tournament.payment_method === 'mobilepay' ? ' · MobilePay' : ''}`
  const priceTag = paymentSub ? `${priceText} ${paymentSub}` : priceText

  // Samme mærke øverst til højre som på 2v2: "7 ledige", "Fuld", LIVE …
  const heroStatus =
    badgeTone === 'live'
      ? { label: `LIVE · ${badgeLabel}`, tone: 'live' }
      : badgeTone === 'open'
        ? { label: emptySlots > 0 ? `${emptySlots} ledig${emptySlots === 1 ? '' : 'e'}` : 'Åben', tone: 'open' }
        : { label: badgeLabel, tone: badgeTone }

  // Profilbilleder på banerne: 1. spiller på venstre hold, 2. på højre osv.
  const courtCount = Math.max(1, Math.min(4, courtsPerRound || 1))
  const courtPlayers: ({ name: string; avatar?: string | null } | null)[] = Array(courtCount * 4).fill(null)
  participants.slice(0, courtCount * 4).forEach((p, i) => {
    const court = Math.floor(i / 4)
    const slot = [0, 2, 1, 3][i % 4]
    courtPlayers[court * 4 + slot] = { name: p.name, avatar: p.avatar ?? null }
  })

  const detailScroll = (
        <div className="pm-americano-v2-detail-scroll">
        {/* Samme top som 2v2-detaljen (EventDetailHero) */}
        <EventDetailHero
          typeLabel={getTournamentFormatLabel(tournament.format)}
          levelLabel={
            tournament.level_min != null && tournament.level_max != null
              ? levelRangeText(tournament.level_min, tournament.level_max)
              : null
          }
          status={heroStatus}
          venue={courtName}
          directionsQuery={directionsQuery}
          tags={[{ label: priceTag, tone: isFree ? 'green' : 'navy' }]}
          dateHeadline={tournament.tournament_date ? formatMatchDateHeadlineDa(tournament.tournament_date) : dateLabel}
          timeLabel={tournamentTimeLabel(tournament.time_slot, tournament.duration_minutes)}
          courts={courtCount}
          players={courtPlayers}
          me={me}
        />

        <div className="pm-americano-v2-detail-stats">
          <div className="pm-americano-v2-detail-stat">
            <span className="pm-americano-v2-detail-stat-label">Runder</span>
            <span className="pm-americano-v2-detail-stat-value">{totalRounds}</span>
          </div>
          <div className="pm-americano-v2-detail-stat">
            <span className="pm-americano-v2-detail-stat-label">Spilletid</span>
            <span className="pm-americano-v2-detail-stat-value">{durationLabel}</span>
          </div>
          <div
            className="pm-americano-v2-detail-stat"
            aria-label={courtsBenchDetail.ariaLabel}
          >
            <span className="pm-americano-v2-detail-stat-label">Pr. runde</span>
            <span className="pm-americano-v2-detail-stat-value">{courtsBenchDetail.primary}</span>
            {courtsBenchDetail.secondary ? (
              <span className="pm-americano-v2-detail-stat-value-sub">{courtsBenchDetail.secondary}</span>
            ) : null}
          </div>
        </div>

        {/* Når der spilles, står kampen og stillingen først. Spillerne står i stillingen. */}
        {results}
        {isCompleted ? <div className="pm-ar-block">{actions}</div> : null}

        {description ? (
          <>
            <div className="pm-kd-section-h"><h3>Om turneringen</h3></div>
            <p className="pm-kd-about">{description}</p>
          </>
        ) : null}

        {!isPlaying && !isCompleted ? (
          <>
            <div className="pm-americano-v2-detail-fill">
              <div className="pm-kd-section-h">
                <h3>Spillere ({filled}/{maxPlayers})</h3>
                {!tournamentFull && emptySlots > 0 ? (
                  <span className="pm-kd-tag pm-kd-tag--amber">
                    {emptySlots} plads{emptySlots === 1 ? '' : 'er'} tilbage
                  </span>
                ) : null}
              </div>
              <div className="pm-americano-v2-detail-progress-row">
                <div
                  className={`pm-americano-v2-detail-progress${tournamentFull ? ' pm-americano-v2-detail-progress--full' : ''}`}
                >
                  <div
                    className="pm-americano-v2-detail-progress-fill"
                    style={{ width: `${tournamentFull ? 100 : fillPct}%` }}
                  />
                </div>
                <span className={`pm-americano-v2-detail-progress-count${tournamentFull ? ' pm-americano-v2-detail-progress-count--full' : ''}`}>
                  {filled}/{maxPlayers}
                </span>
              </div>
            </div>
            <div className="pm-americano-v2-detail-players-section">
              <div className="pm-americano-v2-detail-players-grid">
                {participants.map((p) => (
                  <PlayerTile key={p.id} player={p} shortName={short.get(p.id)} />
                ))}
                {Array.from({ length: emptySlots }).map((_, i) => (
                  <PlayerTile key={`empty-${i}`} onAdd={onAddPlayer} />
                ))}
              </div>
            </div>
            {nextStep ? <p className="pm-kd-next-step">{nextStep}</p> : null}
            {actions}
          </>
        ) : null}

        {extras}
        </div>
  )

  if (isPage) {
    return (
      <div className="pm-kampe-v2-detail-page pm-kampe-v2-detail-sheet pm-americano-v2-detail-sheet">
        {/* Mærket på billedet siger allerede Americano/Mexicano, så toppen viser navnet. */}
        <KampeCreateHeader title={tournament.name || getTournamentFormatLabel(tournament.format)} onBack={onClose} />
        {detailScroll}
      </div>
    )
  }

  return (
    <>
      <button
        ref={backdropRef}
        type="button"
        className="pm-kampe-v2-sheet-backdrop"
        aria-label="Luk Americano/Mexicano-detaljer"
        onClick={onClose}
      />
      <div
        ref={sheetRef}
        className="pm-kampe-v2-sheet pm-kampe-v2-detail-sheet pm-americano-v2-detail-sheet"
        role="dialog"
        aria-modal="true"
        aria-label="Americano/Mexicano-detaljer"
      >
        <div className="pm-kampe-v2-sheet-top" data-sheet-top>
          <div className="pm-kampe-v2-sheet-handle" aria-hidden />
          <div className="pm-americano-v2-detail-head">
            <div className="pm-americano-v2-detail-head-main">
              <div className="pm-americano-v2-detail-type">{getTournamentFormatLabel(tournament.format)}</div>
              <h2 className="pm-americano-v2-detail-title">{tournament.name}</h2>
            </div>
            <div className="pm-americano-v2-detail-head-right">
              <span className={`pm-kampe-v2-badge ${badgeToneClass(badgeTone)}`}>
                {badgeTone === 'live' ? <span className="pm-live-dot" /> : null}
                {badgeLabel}
              </span>
              <button
                type="button"
                className="pm-kampe-v2-detail-close"
                onClick={onClose}
                aria-label="Luk"
              >
                <X size={18} />
              </button>
            </div>
          </div>
        </div>

        {detailScroll}
      </div>
    </>
  )
}
