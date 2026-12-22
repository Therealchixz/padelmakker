import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { nearbyPlayerLine, pickNearbyPlayers } from '../lib/nearbyPlayers';
import { useNearbyPlayers } from '../lib/useNearbyPlayers';
import { openPlayerChat } from '../lib/playerChat';
import { PlayerRowList } from './PlayerRowList';

/**
 * "Makkere nær dig" på Hjem. Er der ingen kamp at melde sig til, er spillerne det bedste sted
 * at starte: tryk "Skriv", så er samtalen åben med et forslag til den første besked.
 */
export default function HomeMakkere({ user, onOpenPlayer, onSeeAll }) {
  const navigate = useNavigate();
  const { players, loading } = useNearbyPlayers(user?.id);
  const picks = useMemo(() => pickNearbyPlayers(user, players, { limit: 3 }), [user, players]);
  if (!loading && picks.length === 0) return null;

  return (
    <section className="pm-home-section" aria-labelledby="pm-home-makkere-title">
      <div className="pm-home-section-head">
        <h2 id="pm-home-makkere-title" className="pm-home-h">Makkere nær dig</h2>
        <button type="button" className="pm-home-link" onClick={onSeeAll}>Se alle</button>
      </div>
      <PlayerRowList
        loading={loading && picks.length === 0}
        rows={picks.map((p) => ({ player: p, line: nearbyPlayerLine(user, p), onOpen: () => onOpenPlayer(p) }))}
        renderAction={(p, name) => (
          <button type="button" className="pm-prow-btn" onClick={() => openPlayerChat(navigate, p)} aria-label={`Skriv til ${name}`}>
            Skriv
          </button>
        )}
      />
    </section>
  );
}
