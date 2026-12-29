import { ArrowLeftRight, Plus, UserPlus, X } from 'lucide-react';
import { AvatarCircle } from '../AvatarCircle';
import { CreatorTag } from './CreatorTag';
import { levelAndEloLabel } from '../../lib/padelLevelUtils';
import { toPersonNameCase } from '../../lib/profileUtils';
import {
  courtSideLabel,
  oppositeCourtSide,
  teamSlotsBySide,
} from '../../lib/matchPlayerCourtSide';
import { canRemoveGuest, guestDisplayName, hasGuest, isGuestPlayer } from '../../lib/matchGuests';
import { DELETED_PLAYER_NAME, isDeletedPlayer } from '../../lib/deletedPlayer';

const SLOTS_PER_TEAM = 2;

export function MatchCourtView({
  teamStats,
  status,
  profilesById = {},
  readOnly = false,
  joined = false,
  myTeam = null,
  matchId = null,
  busyId = null,
  isCreator = false,
  isAdmin = false,
  currentUserId = null,
  onProfileClick,
  onKickPlayer,
  onSwitchPlayerTeam,
  onMoveToSeat,
  onAddGuest = null,
  onRemoveGuest = null,
  onJoin = null,
  creatorId = null,
}) {
  const t1 = teamStats?.t1 || [];
  const t2 = teamStats?.t2 || [];
  const filledCount = t1.length + t2.length;
  const sidesEditable = !readOnly && (status === 'open' || status === 'full' || status === 'in_progress');

  /** ELO nu, eller ved en færdig kamp: ELO, da kampen begyndte. */
  const playerElo = (p) => teamStats?.playerEloByUserId?.[String(p.user_id)] ?? 1000;
  const playerEloChange = (p) => teamStats?.playerEloChangeByUserId?.[String(p.user_id)];

  // En gæst har ingen profil og ingen ELO: kun navn, "Gæst" og evt. fjern-knap.
  const renderGuestSlot = (player, side) => {
    const removable =
      !readOnly &&
      Boolean(onRemoveGuest) &&
      canRemoveGuest({ player, status, currentUserId, isCreator, isAdmin });
    return (
      <li key={player.id || `guest-${side}`} className="pm-kd-slot">
        <AvatarCircle avatar={null} name={player.user_name} size={40} emojiSize="17px" />
        <div className="pm-kd-slot-copy">
          <span className="pm-kd-slot-name pm-kd-slot-name--guest">{guestDisplayName(player.user_name) || 'Gæst'}</span>
          <p className="pm-kd-slot-meta">{courtSideLabel(side)} · Gæst</p>
        </div>
        {removable ? (
          <button
            type="button"
            className="pm-kd-slot-action pm-kd-slot-action--danger"
            onClick={() => onRemoveGuest(player)}
            disabled={busyId === matchId + '-kick-' + player.id}
            aria-label={`Fjern gæsten ${player.user_name || ''} fra kampen`}
          >
            <X size={16} aria-hidden />
          </button>
        ) : null}
      </li>
    );
  };

  // Spilleren har slettet sin konto: kampen står der stadig, men der er ingen profil at åbne.
  const renderDeletedSlot = (player, side) => (
    <li key={player.id || `slettet-${side}`} className="pm-kd-slot">
      <AvatarCircle avatar={null} name={DELETED_PLAYER_NAME} size={40} emojiSize="17px" />
      <div className="pm-kd-slot-copy">
        <span className="pm-kd-slot-name pm-kd-slot-name--guest">{DELETED_PLAYER_NAME}</span>
        <p className="pm-kd-slot-meta">{courtSideLabel(side)}</p>
      </div>
    </li>
  );

  const renderPlayerSlot = (player, teamNum, side) => {
    if (isGuestPlayer(player)) return renderGuestSlot(player, side);
    if (isDeletedPlayer(player)) return renderDeletedSlot(player, side);
    const prof = profilesById[String(player.user_id)];
    const games = Number(prof?.games_played) || 0;
    const otherTeam = teamNum === 1 ? 2 : 1;
    const canKick =
      !readOnly &&
      (isCreator || isAdmin) &&
      String(player.user_id) !== String(currentUserId) &&
      (status === 'open' || status === 'full');
    const kickingBusy = busyId === matchId + '-kick-' + player.user_id;
    const otherTeamPlayerCount = otherTeam === 1 ? t1.length : t2.length;
    const canSwitchPlayer =
      !readOnly &&
      Boolean(onSwitchPlayerTeam) &&
      (isCreator || isAdmin) &&
      (status === 'open' || status === 'full') &&
      otherTeamPlayerCount < SLOTS_PER_TEAM;
    const canChangeSide =
      sidesEditable &&
      Boolean(onMoveToSeat) &&
      (isCreator || isAdmin || String(player.user_id) === String(currentUserId));

    const delta = playerEloChange(player);
    const newElo = delta != null ? Math.round(playerElo(player) + delta) : null;
    // Efter kampen står den nye ELO til højre, så her er niveauet nok. Før kampen står begge dele.
    const ratingLabel = levelAndEloLabel({ level: prof?.level, elo: playerElo(player), games: newElo != null ? 0 : games })
      || (newElo != null ? '' : 'Ny spiller');
    const sideText = courtSideLabel(side);
    const openProfile = () => {
      if (prof && onProfileClick) onProfileClick(prof);
    };

    return (
      <li key={player.id || player.user_id || `t${teamNum}-${side}`} className="pm-kd-slot">
        <button
          type="button"
          className="pm-kd-slot-avatar-btn"
          onClick={openProfile}
          aria-label={`Åbn profil for ${player.user_name || 'spiller'}`}
        >
          <AvatarCircle
            avatar={prof?.avatar || player.user_emoji || '🎾'}
            name={prof?.full_name || player.user_name}
            size={40}
            emojiSize="17px"
          />
        </button>
        <div className="pm-kd-slot-copy">
          <button type="button" className="pm-kd-slot-name" onClick={openProfile}>
            {toPersonNameCase(player.user_name) || 'Spiller'}
            {creatorId != null && String(player.user_id) === String(creatorId) ? <CreatorTag /> : null}
          </button>
          <p className="pm-kd-slot-meta">
            {canChangeSide ? (
              <button
                type="button"
                className="pm-kd-slot-side--btn"
                onClick={() => onMoveToSeat(matchId, player.user_id, teamNum, oppositeCourtSide(side))}
                aria-label={`${sideText}. Skift til ${courtSideLabel(oppositeCourtSide(side)).toLowerCase()} side`}
              >
                {sideText}
              </button>
            ) : sideText}
            {ratingLabel ? ` · ${ratingLabel}` : ''}
          </p>
        </div>
        {newElo != null ? (
          <div className="pm-kd-slot-elo-end">
            <b><span className="pm-sr-only">Ny ELO </span>{newElo}</b>
            <small className={delta > 0 ? 'pm-kd-delta--up' : delta < 0 ? 'pm-kd-delta--down' : undefined}>
              {delta > 0 ? '+' : ''}{delta}
            </small>
          </div>
        ) : null}
        {canSwitchPlayer ? (
          <button
            type="button"
            className="pm-kd-slot-action"
            onClick={() => onSwitchPlayerTeam(matchId, player.user_id, otherTeam)}
            aria-label={`Flyt ${player.user_name || 'spiller'} til Hold ${otherTeam}`}
          >
            <ArrowLeftRight size={16} aria-hidden />
          </button>
        ) : null}
        {canKick && onKickPlayer ? (
          <button
            type="button"
            className="pm-kd-slot-action pm-kd-slot-action--danger"
            onClick={() => onKickPlayer(matchId, player.user_id, player.user_name)}
            disabled={kickingBusy}
            aria-label={`Fjern ${player.user_name || 'spiller'} fra kampen`}
          >
            <X size={16} aria-hidden />
          </button>
        ) : null}
      </li>
    );
  };

  const renderEmptySlot = (teamNum, side) => {
    const otherTeam = teamNum === 1 ? 2 : 1;
    const canMove = sidesEditable && joined && Boolean(onMoveToSeat);
    const canSwitchTeam = canMove && myTeam === otherTeam && (status === 'open' || status === 'full');
    const canClaimSide = canMove && myTeam === teamNum;
    // Er man ikke med endnu, er en ledig plads også en vej ind (før skete der ingenting).
    const canJoinHere = !readOnly && !joined && Boolean(onJoin);
    const clickable = canSwitchTeam || canClaimSide || canJoinHere;
    const onClick = () => {
      if (canClaimSide || canSwitchTeam) onMoveToSeat(matchId, currentUserId, teamNum, side);
      else if (canJoinHere) onJoin({ team: teamNum, side });
    };

    return (
      <li key={`empty-t${teamNum}-${side}`}>
        <button
          type="button"
          className={`pm-kd-slot pm-kd-slot--empty${clickable ? ' pm-kd-slot--clickable' : ''}`}
          onClick={clickable ? onClick : undefined}
          disabled={!clickable}
          aria-label={
            canClaimSide
              ? `Skift til ${courtSideLabel(side).toLowerCase()} side`
              : canSwitchTeam
                ? `Skift til Hold ${teamNum}, ${courtSideLabel(side).toLowerCase()} side`
                : canJoinHere
                  ? `Tilmeld dig: ledig plads på Hold ${teamNum}, ${courtSideLabel(side).toLowerCase()} side`
                  : `Ledig plads på Hold ${teamNum}`
          }
        >
          <span className="pm-kd-ghost"><Plus size={16} aria-hidden /></span>
          <span className="pm-kd-slot-copy">
            <b className="pm-kd-slot-name">Ledig plads</b>
            <span className="pm-kd-slot-meta">{courtSideLabel(side)}</span>
          </span>
          {clickable ? <span className="pm-kd-empty-sub">{canJoinHere ? 'Tag pladsen' : 'Skift hertil'}</span> : null}
        </button>
      </li>
    );
  };

  const renderTeam = (teamNum, players) => (
    <section key={`team-${teamNum}`} className="pm-kd-team" aria-label={`Hold ${teamNum}`}>
      <h4>Hold {teamNum}</h4>
      <ul>
        {teamSlotsBySide(players).map(({ side, player }) => (
          player ? renderPlayerSlot(player, teamNum, side) : renderEmptySlot(teamNum, side)
        ))}
      </ul>
    </section>
  );

  return (
    <div className="pm-kampe-v2-court-wrap">
      <div className="pm-kd-section-h">
        <h3>Holdene</h3>
        {status !== 'completed' ? <span className="pm-kd-count">{filledCount} af 4</span> : null}
      </div>
      {renderTeam(1, t1)}
      {renderTeam(2, t2)}
      {onAddGuest ? (
        <button type="button" className="pm-kd-add-guest" onClick={onAddGuest}>
          <UserPlus size={18} aria-hidden />
          Sæt en gæst på
        </button>
      ) : null}
      {hasGuest([...t1, ...t2]) ? (
        <p className="pm-kd-guest-note">
          {status === 'completed' ? 'Kampen talte ikke i ELO, fordi der var en gæst med.' : 'Kampen tæller ikke i ELO, fordi der er en gæst med.'}
        </p>
      ) : null}
    </div>
  );
}
