import { Plus, UserPlus } from 'lucide-react';
import { AvatarCircle } from '../AvatarCircle';
import { CreatorTag } from './CreatorTag';
import { levelAndEloLabel } from '../../lib/padelLevelUtils';
import { toPersonNameCase } from '../../lib/profileUtils';
import {
  getMatchCourtHeaderLabel,
} from '../../lib/matchCourtOutcomeClasses';
import {
  courtSideLabel,
  oppositeCourtSide,
  teamSlotsBySide,
} from '../../lib/matchPlayerCourtSide';
import { kampeCount } from '../../lib/danishCount';
import { canRemoveGuest, hasGuest, isGuestPlayer } from '../../lib/matchGuests';
import { DELETED_PLAYER_NAME, isDeletedPlayer } from '../../lib/deletedPlayer';

const SLOTS_PER_TEAM = 2;

export function MatchCourtView({
  teamStats,
  status,
  winnerTeam = null,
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
  onSwitchTeam,
  onSwitchPlayerTeam,
  onClaimCourtSide,
  onSetCourtSide,
  onAddGuest = null,
  onRemoveGuest = null,
  onJoin = null,
  creatorId = null,
}) {
  const t1 = teamStats?.t1 || [];
  const t2 = teamStats?.t2 || [];
  const filledCount = t1.length + t2.length;
  const left = Math.max(0, 4 - filledCount);
  const showEloChanges = status === 'completed';
  const outcomeCtx = { status, winnerTeam, joined, myTeam };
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
      <div key={player.id || `guest-${side}`} className="pm-kd-slot">
        <div className="pm-kd-slot-main">
          <AvatarCircle avatar={null} name={player.user_name} size={43} emojiSize="18px" />
          <div className="pm-kd-slot-copy">
            <span className="pm-kd-slot-name pm-kd-slot-name--guest">{toPersonNameCase(player.user_name) || 'Gæst'}</span>
            <div className="pm-kd-slot-meta">
              <span className="pm-kd-lvl-badge">Gæst</span>
            </div>
            <div className="pm-kd-slot-side">{courtSideLabel(side)}</div>
          </div>
        </div>
        {removable ? (
          <button
            type="button"
            className="pm-kd-slot-action pm-kd-slot-action--danger"
            onClick={() => onRemoveGuest(player)}
            disabled={busyId === matchId + '-kick-' + player.id}
            aria-label={`Fjern gæsten ${player.user_name || ''} fra kampen`}
          >
            ×
          </button>
        ) : null}
      </div>
    );
  };

  // Spilleren har slettet sin konto: kampen står der stadig, men der er ingen profil at åbne.
  const renderDeletedSlot = (player, side) => (
    <div key={player.id || `slettet-${side}`} className="pm-kd-slot">
      <div className="pm-kd-slot-main">
        <AvatarCircle avatar={null} name={DELETED_PLAYER_NAME} size={43} emojiSize="18px" />
        <div className="pm-kd-slot-copy">
          <span className="pm-kd-slot-name pm-kd-slot-name--guest">{DELETED_PLAYER_NAME}</span>
          <div className="pm-kd-slot-side">{courtSideLabel(side)}</div>
        </div>
      </div>
    </div>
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
      otherTeamPlayerCount < SLOTS_PER_TEAM &&
      !String(busyId || '').startsWith(String(matchId) + '-switch-player-' + player.user_id);
    const canChangeSide =
      sidesEditable &&
      Boolean(onSetCourtSide) &&
      (isCreator || isAdmin || String(player.user_id) === String(currentUserId)) &&
      busyId !== matchId + '-side';

    const delta = playerEloChange(player);
    const newElo = delta != null ? Math.round(playerElo(player) + delta) : null;
    // Er kampen spillet, har spilleren en ELO, også hvis det var den første.
    const ratingLabel = levelAndEloLabel({ level: prof?.level, elo: playerElo(player), games: delta != null ? 1 : games })
      || 'Ny spiller';
    const sideText = courtSideLabel(side);

    return (
      <div key={player.id || player.user_id || `t${teamNum}-${side}`} className="pm-kd-slot">
        <div className="pm-kd-slot-main">
          <button
            type="button"
            className="pm-kd-slot-avatar-btn"
            onClick={() => {
              if (prof && onProfileClick) onProfileClick(prof);
            }}
            aria-label={`Åbn profil for ${player.user_name || 'spiller'}`}
          >
            <AvatarCircle
              avatar={prof?.avatar || player.user_emoji || '🎾'}
              name={prof?.full_name || player.user_name}
              size={43}
              emojiSize="18px"
            />
          </button>
          <div className="pm-kd-slot-copy">
            <button
              type="button"
              className="pm-kd-slot-name"
              onClick={() => {
                if (prof && onProfileClick) onProfileClick(prof);
              }}
            >
              {toPersonNameCase(player.user_name) || 'Spiller'}
              {creatorId != null && String(player.user_id) === String(creatorId) ? <CreatorTag /> : null}
            </button>
            <div className="pm-kd-slot-meta">
              {ratingLabel ? <span className="pm-kd-lvl-badge">{ratingLabel}</span> : null}
              {!showEloChanges && games > 0 ? (
                <span className="pm-kd-slot-kampe">{kampeCount(games)}</span>
              ) : null}
            </div>
            {canChangeSide ? (
              <button
                type="button"
                className="pm-kd-slot-side pm-kd-slot-side--btn"
                onClick={() => onSetCourtSide(matchId, player.user_id, oppositeCourtSide(side))}
                aria-label={`Skift til ${courtSideLabel(oppositeCourtSide(side)).toLowerCase()} side`}
              >
                {sideText}
              </button>
            ) : (
              <div className="pm-kd-slot-side">{sideText}</div>
            )}
          </div>
        </div>
        {showEloChanges && newElo != null && delta != null ? (
          <div className="pm-kd-slot-elo-end">
            <span className="pm-kd-eyebrow">Ny ELO</span>
            <span className="pm-kd-slot-new-elo">
              {newElo}
              <small className={delta >= 0 ? 'pm-kd-delta--up' : 'pm-kd-delta--down'}>
                ({delta >= 0 ? '+' : ''}
                {delta})
              </small>
            </span>
          </div>
        ) : null}
        {canSwitchPlayer ? (
          <button
            type="button"
            className="pm-kd-slot-action"
            onClick={() => onSwitchPlayerTeam(matchId, player.user_id, otherTeam)}
            aria-label={`Flyt ${player.user_name || 'spiller'} til Hold ${otherTeam}`}
          >
            ⇄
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
            ×
          </button>
        ) : null}
      </div>
    );
  };

  const renderEmptySlot = (teamNum, side) => {
    const otherTeam = teamNum === 1 ? 2 : 1;
    const canSwitchTeam =
      sidesEditable &&
      joined &&
      myTeam === otherTeam &&
      (status === 'open' || status === 'full') &&
      busyId !== matchId + '-switch';
    const canClaimSide =
      sidesEditable &&
      joined &&
      myTeam === teamNum &&
      Boolean(onClaimCourtSide) &&
      busyId !== matchId + '-side';
    // Er man ikke med endnu, er en ledig plads også en vej ind (før skete der ingenting).
    const canJoinHere = !readOnly && !joined && Boolean(onJoin);
    const clickable = canSwitchTeam || canClaimSide || canJoinHere;
    const onClick = () => {
      if (canClaimSide) onClaimCourtSide(matchId, teamNum, side);
      else if (canSwitchTeam && onSwitchTeam) onSwitchTeam(matchId, teamNum, side);
      else if (canJoinHere) onJoin({ team: teamNum, side });
    };

    return (
      <button
        key={`empty-t${teamNum}-${side}`}
        type="button"
        className={`pm-kd-slot pm-kd-slot--empty${clickable ? ' pm-kd-slot--clickable' : ''}`}
        onClick={clickable ? onClick : undefined}
        disabled={!clickable}
        aria-label={
          canClaimSide
            ? `Skift til ${courtSideLabel(side).toLowerCase()} side`
            : canSwitchTeam
              ? `Skift til Hold ${teamNum}`
              : canJoinHere
                ? `Tilmeld dig: ledig plads på Hold ${teamNum}, ${courtSideLabel(side).toLowerCase()} side`
                : `Ledig plads på Hold ${teamNum}`
        }
      >
        <div className="pm-kd-ghost">
          {clickable ? <Plus size={16} aria-hidden /> : <UserPlus size={16} aria-hidden />}
        </div>
        <div>
          <b>Ledig plads</b>
          <span className="pm-kd-slot-side">{courtSideLabel(side)}</span>
          {canJoinHere ? <span className="pm-kd-empty-sub">Tag pladsen</span> : clickable ? <span className="pm-kd-empty-sub">Skift hertil</span> : null}
        </div>
      </button>
    );
  };

  const renderTeam = (teamNum, players) => {
    const headerLabel = getMatchCourtHeaderLabel(teamNum, outcomeCtx);
    const teamAvg = teamNum === 1 ? teamStats?.t1Avg : teamStats?.t2Avg;
    const slots = teamSlotsBySide(players);

    return (
      <div key={`team-${teamNum}`}>
        <div className="pm-kd-team-label">
          {headerLabel}
          {teamAvg != null ? ` · Gns. ELO ${teamAvg}` : ''}
        </div>
        {slots.map(({ side, player }) =>
          player ? renderPlayerSlot(player, teamNum, side) : renderEmptySlot(teamNum, side)
        )}
      </div>
    );
  };

  return (
    <div className="pm-kampe-v2-court-wrap">
      <div className="pm-kd-section-h">
        <h3>{showEloChanges ? 'Deltagere' : `Holdene (${filledCount}/4)`}</h3>
        {left > 0 && status !== 'completed' && status !== 'in_progress' ? (
          <span className="pm-kd-tag pm-kd-tag--amber">
            {left} {left === 1 ? 'plads' : 'pladser'} tilbage
          </span>
        ) : null}
      </div>
      {renderTeam(1, t1)}
      {renderTeam(2, t2)}
      {onAddGuest ? (
        <button type="button" className="pm-kd-add-guest" onClick={onAddGuest}>
          <UserPlus size={16} aria-hidden />
          <span>
            <b>Sæt en gæst på</b>
            <small>Til en makker, der ikke er på PadelMakker</small>
          </span>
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
