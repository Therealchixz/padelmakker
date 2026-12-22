import { useMemo, useState } from 'react';
import { Check } from 'lucide-react';
import { nearbyPlayerLine, pickNearbyPlayers } from '../../lib/nearbyPlayers';
import { useNearbyPlayers } from '../../lib/useNearbyPlayers';
import { getPendingInviteChecks, recordInviteSent } from '../../lib/matchmakingTelemetry';
import { parseMatchLevelRange } from '../../lib/matchLevelRange';
import { sendMatchInvite } from '../../lib/matchInvite';
import { PlayerRowList } from '../PlayerRowList';

const FIRST_ROWS = 4;
const MAX_ROWS = 12;

function alreadyInvited(userId, matchId) {
  return new Set(
    getPendingInviteChecks(userId).filter((r) => r.matchId === String(matchId)).map((r) => r.candidateId),
  );
}

/**
 * "Invitér spillere nær dig" på ens egen kamp, når der mangler spillere. Før skulle man gå til
 * Find makker, åbne en profil, vælge "Invitér" og vælge kampen igen, for hver spiller.
 */
export default function MatchInviteNearby({ user, senderName, match, takenIds, showToast, onOpenPlayer }) {
  const { players, loading } = useNearbyPlayers(user?.id);
  const [invited, setInvited] = useState(() => alreadyInvited(user?.id, match.id));
  const [sendingId, setSendingId] = useState(null);
  const [showAll, setShowAll] = useState(false);
  const takenKey = takenIds.map(String).sort().join(',');
  const picks = useMemo(() => {
    const { min, max } = parseMatchLevelRange(match.level_range);
    return pickNearbyPlayers(user, players, {
      limit: MAX_ROWS, excludeIds: takenKey.split(','), eloMin: min, eloMax: max,
    });
  }, [user, players, takenKey, match.level_range]);

  if (!loading && picks.length === 0) return null;
  const shown = showAll ? picks : picks.slice(0, FIRST_ROWS);

  const invite = async (p, name) => {
    if (sendingId) return;
    setSendingId(p.id);
    try {
      await sendMatchInvite({ inviteeId: p.id, senderName, match });
      recordInviteSent(user.id, { candidateId: p.id, matchId: match.id });
      setInvited((prev) => new Set(prev).add(String(p.id)));
    } catch {
      showToast?.(`Kunne ikke invitere ${name}. Prøv igen.`, 'error');
    } finally {
      setSendingId(null);
    }
  };

  return (
    <section className="pm-match-invite" aria-labelledby="pm-match-invite-title">
      <h3 id="pm-match-invite-title">Invitér spillere nær dig</h3>
      <p>De får besked i appen og en mail, hvis de ikke har set den.</p>
      <PlayerRowList
        loading={loading && picks.length === 0}
        ghostRows={FIRST_ROWS}
        rows={shown.map((p) => ({ player: p, line: nearbyPlayerLine(user, p), onOpen: () => onOpenPlayer(p) }))}
        renderAction={(p, name) => (invited.has(String(p.id)) ? (
          <span className="pm-prow-done" role="status"><Check size={16} strokeWidth={2.5} aria-hidden /> Inviteret</span>
        ) : (
          <button
            type="button"
            className="pm-prow-btn"
            disabled={sendingId === p.id}
            onClick={() => { void invite(p, name); }}
            aria-label={`Invitér ${name} til kampen`}
          >
            {sendingId === p.id ? 'Sender…' : 'Invitér'}
          </button>
        ))}
      />
      {!showAll && picks.length > FIRST_ROWS ? (
        <button type="button" className="pm-match-invite-more" onClick={() => setShowAll(true)}>Vis flere spillere</button>
      ) : null}
    </section>
  );
}
