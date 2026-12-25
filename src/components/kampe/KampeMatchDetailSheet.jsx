import { X } from 'lucide-react';
import { formatMatchDateHeadlineDa, formatMatchPricePerPerson, matchTimeLabel } from '../../lib/matchDisplayUtils';
import { getKampeDetailStatusBadge } from '../../lib/kampeListCardStatus';
import { resolveMatchDirectionsQuery } from '../../lib/kampeListFilterCore';
import { btn } from '../../lib/platformTheme';
import { formatMatchLevelRangeLabel } from '../../lib/padelLevelUtils';
import { useSheet } from '../../lib/useSheet';
import { MatchResultStrip } from '../MatchResultStrip';
import { MatchCompletedDetail } from './MatchCompletedDetail';
import { MatchCourtView } from './MatchCourtView';
import { ResultatTavle } from './ResultatTavle';
import { EventDetailHero } from './EventDetailHero';
import { MatchPhotosSection } from './MatchPhotosSection';
import { teamSlotsBySide } from '../../lib/matchPlayerCourtSide';
import { isGuestPlayer } from '../../lib/matchGuests';
import { KampeCreateHeader } from './KampeRedesignToolbar';
import '../../styles/kampdetalje.css';

export function KampeMatchDetailSheet({
  open,
  onClose,
  presentation = 'sheet',
  match,
  profilesById = {},
  matchPrefs,
  statusLabel,
  status,
  isClosed = false,
  left = 0,
  isFull = false,
  teamStats,
  winnerTeam,
  matchResult = null,
  myEloChange = null,
  myTeam = null,
  description,
  primaryAction,
  /** Knappen ved siden af hovedknappen: "Afslut kampen", mens der spilles. */
  secondAction = null,
  /** Stillingen, mens der spilles: { team1, team2, sets } (de sæt, der er gemt). */
  liveScore = null,
  nextStepNote = '',
  joinRequestsPanel = null,
  managePanel = null,
  unreadCount = 0,
  joined = false,
  matchId = null,
  busyId = null,
  isCreator = false,
  isAdmin = false,
  currentUserId = null,
  onSwitchPlayerTeam,
  onMoveToSeat,
  onKickPlayer,
  onAddGuest = null,
  onRemoveGuest = null,
  onProfileClick,
  onJoin = null,
  invitePanel = null,
  me = null,
}) {
  const isPage = presentation === 'page';
  const { sheetRef, backdropRef } = useSheet(open && !isPage, onClose);

  if (!open || !match) return null;

  // En spillet kamp skal ikke stå med "Bane ikke booket".
  const isFinished = status === 'completed' || winnerTeam != null;
  // Billeder kan lægges op, så snart nogen har skrevet et resultat, også før det er bekræftet.
  const isPlayed = isFinished || matchResult != null;
  const venue =
    !isFinished && matchPrefs?.booked === false && !String(match.court_name || '').trim()
      ? 'Bane ikke booket endnu'
      : (match.court_name || 'Padelbane');
  const showBooked = matchPrefs?.booked != null && !isFinished;
  // Prisen, opretteren har sat, skal kunne ses før man tilmelder sig.
  const priceLabel = isFinished ? null : formatMatchPricePerPerson(match);
  const directionsQuery = resolveMatchDirectionsQuery(match, profilesById);
  const statusBadge = getKampeDetailStatusBadge({
    match,
    hasResult: matchResult != null,
    status,
    isClosed,
    left,
    isFull,
    statusLabel,
    winnerTeam,
    joined,
    myTeam,
  });

  // Pladserne på banen set oppefra: hold 1 til venstre (vender mod højre, så
  // dets venstre side er øverst), hold 2 til højre (dets venstre er nederst).
  const courtPlayer = (player) => {
    if (!player) return null;
    if (isGuestPlayer(player)) return { name: player.user_name || 'Gæst', avatar: null };
    const prof = profilesById[String(player.user_id)] || {};
    return { name: prof.full_name || prof.name || '', avatar: prof.avatar || null };
  };
  const [t1Left, t1Right] = teamSlotsBySide(teamStats?.t1).map((x) => courtPlayer(x.player));
  const [t2Left, t2Right] = teamSlotsBySide(teamStats?.t2).map((x) => courtPlayer(x.player));
  const courtPlayers = [t1Left, t1Right, t2Right, t2Left];

  const primaryButton = primaryAction ? (
    <button
      type="button"
      // Hovedhandlingen er lime med moerk tekst (H-designet); sekundaere beholder den rolige knap.
      className={primaryAction.variant !== 'secondary' ? 'pm-kampe-v2-detail-primary pm-kd-primary' : 'pm-kampe-v2-detail-primary'}
      style={primaryAction.variant !== 'secondary' ? undefined : btn(false, { size: 'md', fontWeight: 600 })}
      onClick={primaryAction.onClick}
      disabled={primaryAction.disabled}
    >
      {primaryAction.label}
    </button>
  ) : null;

  const detailBody = (
    <>
      <EventDetailHero
        typeLabel="2v2"
        levelLabel={
          matchPrefs?.min != null && matchPrefs?.max != null
            ? formatMatchLevelRangeLabel(matchPrefs.min, matchPrefs.max)
            : null
        }
        status={statusBadge}
        venue={venue}
        directionsQuery={directionsQuery}
        tags={[
          showBooked
            ? { label: matchPrefs.booked ? 'Bane booket' : 'Bane ikke booket', tone: matchPrefs.booked ? 'green' : 'amber' }
            : null,
          priceLabel ? { label: priceLabel, tone: 'navy' } : null,
          unreadCount > 0 ? { label: `${unreadCount} ulæst i chat`, tone: 'amber' } : null,
        ]}
        dateHeadline={formatMatchDateHeadlineDa(match.date)}
        timeLabel={matchTimeLabel(match)}
        players={courtPlayers}
        me={me}
      />

      {description ? (
        <>
          <div className="pm-kd-section-h"><h3>Om kampen</h3></div>
          <p className="pm-kd-about">{description}</p>
        </>
      ) : null}

      {status === 'completed' && matchResult?.confirmed ? (
        <MatchCompletedDetail
          matchResult={matchResult}
          teamStats={teamStats}
          winnerTeam={winnerTeam}
          currentUserId={currentUserId}
          profilesById={profilesById}
        />
      ) : null}

      {liveScore ? (
        <>
          <div className="pm-kd-section-h"><h3>Stillingen</h3></div>
          <ResultatTavle team1={liveScore.team1} team2={liveScore.team2} sets={liveScore.sets} />
        </>
      ) : null}

      <MatchCourtView
        teamStats={teamStats}
        status={status}
        winnerTeam={winnerTeam}
        profilesById={profilesById}
        readOnly={status === 'completed'}
        joined={joined}
        myTeam={myTeam}
        matchId={matchId}
        busyId={busyId}
        isCreator={isCreator}
        isAdmin={isAdmin}
        currentUserId={currentUserId}
        onSwitchPlayerTeam={onSwitchPlayerTeam}
        onMoveToSeat={onMoveToSeat}
        onKickPlayer={onKickPlayer}
        onAddGuest={onAddGuest}
        onRemoveGuest={onRemoveGuest}
        onProfileClick={onProfileClick}
        onJoin={onJoin}
        creatorId={match.creator_id}
      />

      {status === 'completed' && matchResult && !matchResult.confirmed ? (
        <MatchResultStrip
          matchResult={matchResult}
          myTeam={
            myTeam === 1 ? 'team1' : myTeam === 2 ? 'team2' : null
          }
          eloChange={myEloChange}
        />
      ) : null}

      {isPlayed && (joined || isCreator || isAdmin) ? (
        <MatchPhotosSection
          matchId={matchId}
          currentUserId={currentUserId}
          canUpload={joined}
          isAdmin={isAdmin}
          profilesById={profilesById}
        />
      ) : null}

      {joinRequestsPanel}

      {nextStepNote ? <p className="pm-kd-next-step">{nextStepNote}</p> : null}

      {primaryButton && secondAction ? (
        <div className="pm-kd-answer">
          <button type="button" className="pm-kd-second" onClick={secondAction.onClick} disabled={secondAction.disabled}>
            {secondAction.label}
          </button>
          {primaryButton}
        </div>
      ) : primaryButton}

      {invitePanel}

      {managePanel ? (
        <div className="pm-kampe-v2-detail-manage">{managePanel}</div>
      ) : null}
    </>
  );

  if (isPage) {
    return (
      <div className="pm-kampe-v2-detail-page pm-kampe-v2-detail-sheet">
        <KampeCreateHeader title="2v2-kamp" onBack={onClose} />
        <div className="pm-kampe-v2-detail-scroll">{detailBody}</div>
      </div>
    );
  }

  return (
    <>
      <button
        ref={backdropRef}
        type="button"
        className="pm-kampe-v2-sheet-backdrop"
        aria-label="Luk kampdetaljer"
        onClick={onClose}
      />
      <div
        ref={sheetRef}
        className="pm-kampe-v2-sheet pm-kampe-v2-detail-sheet"
        role="dialog"
        aria-modal="true"
        aria-label="Kampdetaljer"
      >
        <div className="pm-kampe-v2-sheet-top" data-sheet-top>
          <div className="pm-kampe-v2-sheet-handle" aria-hidden />
          <div className="pm-kampe-v2-detail-head pm-kampe-v2-detail-head--hero">
            <div className="pm-kampe-v2-detail-head-toolbar">
              <div className="pm-kampe-v2-detail-type">2v2-kamp</div>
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

        <div className="pm-kampe-v2-detail-scroll">{detailBody}</div>
      </div>
    </>
  );
}
