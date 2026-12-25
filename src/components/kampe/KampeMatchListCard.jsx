import { fmtClock } from '../../lib/matchDisplayUtils';
import { formatMatchLevelRangeParts } from '../../lib/padelLevelUtils';
import { startedMatchLabel } from '../../lib/kampeListCardStatus';
import { KampeCard, seatsLabel } from './KampeCard';

/** Over 3 timer er "N min spillet" ikke længere nyttigt (fx "2880 min spillet", når et
 *  resultat aldrig blev indtastet). */
const LIVE_MINUTES_MAX = 180;

function liveMinutes(match) {
  if (!match.started_at) return null;
  const ms = Date.now() - new Date(match.started_at).getTime();
  if (!Number.isFinite(ms) || ms < 0) return null;
  const mins = Math.floor(ms / 60000);
  return mins <= LIVE_MINUTES_MAX ? mins : null;
}

/** En 2v2-kamp i listerne på Kampe (åbne kampe, kampe i gang og Mine kampe). */
export function KampeMatchListCard({
  match,
  players = [],
  profilesById = {},
  matchPrefs,
  status,
  left,
  isClosed = false,
  hasResult = false,
  joined,
  showJoined = true,
  distance = '',
  primaryAction = null,
  attentionReason = null,
  statusNote = null,
  onClick,
}) {
  const inProgress = status === 'in_progress';
  const playedLabel = inProgress ? startedMatchLabel({ match, hasResult, joined }) : null;
  const minutes = inProgress && !playedLabel ? liveMinutes(match) : null;
  const level = matchPrefs?.min != null && matchPrefs?.max != null
    ? formatMatchLevelRangeParts(matchPrefs.min, matchPrefs.max)?.niveau
    : '';
  const spots = Math.max(0, Number(left) || 0);
  const people = players.map((p) => {
    const profile = profilesById[String(p.user_id)];
    return {
      id: p.id || p.user_id,
      name: profile?.full_name || p.user_name || 'Spiller',
      avatar: profile?.avatar || p.user_emoji || null,
    };
  });
  const action = primaryAction
    ? {
      label: primaryAction.shortLabel || primaryAction.label,
      onClick: primaryAction.onClick,
      disabled: primaryAction.disabled,
      secondary: primaryAction.variant === 'secondary' || primaryAction.quietInList,
    }
    : { label: 'Se kampen', secondary: true };

  return (
    <KampeCard
      lead={fmtClock(match.time) || '—'}
      leadNote={Number(match.duration) > 0 ? `${match.duration} min` : ''}
      title={String(match.court_name || '').trim() || 'Bane ikke valgt endnu'}
      meta={[distance, level].filter(Boolean).join(' · ')}
      tags={[
        inProgress ? { label: playedLabel || 'I gang', tone: playedLabel ? 'neutral' : 'live' } : null,
        joined && showJoined ? { label: 'Du er med', tone: 'mine' } : null,
        isClosed && !inProgress ? { label: 'Lukket kamp' } : null,
      ].filter(Boolean)}
      detail={minutes == null ? '' : minutes > 0 ? `${minutes} min spillet` : 'Netop startet'}
      people={people}
      emptySeats={inProgress ? 0 : spots}
      seats={inProgress ? '' : seatsLabel(spots)}
      seatsTone={spots > 0 ? 'open' : 'quiet'}
      note={attentionReason || statusNote}
      noteDanger={Boolean(attentionReason)}
      dull={!inProgress && spots === 0 && !joined}
      action={action}
      onOpen={onClick}
    />
  );
}
