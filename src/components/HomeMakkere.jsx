import { useLayoutEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { pickHomeMakkere, seekerLine } from '../lib/homeMakkere';
import { nearbyPlayerLine } from '../lib/nearbyPlayers';
import { useNearbyPlayers } from '../lib/useNearbyPlayers';
import { openPlayerChat } from '../lib/playerChat';
import { AvatarCircle } from './AvatarCircle';
import { HomeGhost, HOME_MAKKERE_HEIGHT } from './HomeGhost';
import { PlayerRowList } from './PlayerRowList';

function WriteButton({ player, name }) {
  const navigate = useNavigate();
  return (
    <button type="button" className="pm-prow-btn" onClick={() => openPlayerChat(navigate, player)} aria-label={`Skriv til ${name}`}>
      Skriv
    </button>
  );
}

/**
 * Spillere at skrive til på Hjem: "Søger makker" som kort, man bladrer i til siden, eller
 * "Makkere nær dig", når få i nærheden søger, og man ingen kamp har. Aldrig begge dele.
 * `onShown` får at vide, hvem der står her, så de ikke også står i "Nyt på PadelMakker".
 */
export default function HomeMakkere({ user, planned = false, onOpenPlayer, onSeeAll, onShown }) {
  const { players, loading } = useNearbyPlayers(user?.id);
  const show = useMemo(() => pickHomeMakkere(user, players, { planned }), [user, players, planned]);
  const waiting = loading && !show;
  // Før skærmen tegnes, så listen nedenunder ikke når at vise dem og fjerne dem igen.
  useLayoutEffect(() => {
    if (!waiting) onShown?.(new Set((show?.players || []).map((p) => String(p.id))));
  }, [waiting, show, onShown]);
  if (waiting) return <HomeGhost blocks={[HOME_MAKKERE_HEIGHT]} />;
  if (!show) return null;

  const seekers = show.kind === 'soeger';
  return (
    <section className="pm-home-section" aria-labelledby="pm-home-makkere-title">
      <div className="pm-home-section-head">
        <h2 id="pm-home-makkere-title" className="pm-home-h">{seekers ? 'Søger makker' : 'Makkere nær dig'}</h2>
        <button type="button" className="pm-home-link" onClick={() => onSeeAll(seekers)}>
          {seekers ? `Se alle ${show.total}` : 'Se alle'}
        </button>
      </div>
      {seekers ? (
        <ul className="pm-soeger">
          {show.players.map((p) => {
            const name = p.full_name || p.name || 'Spiller';
            return (
              <li key={p.id}>
                <button type="button" className="pm-soeger-open" onClick={() => onOpenPlayer(p)} aria-label={`Se profil: ${name}`}>
                  <AvatarCircle avatar={p.avatar} name={name} size={52} emojiSize="22px" />
                  <b>{name}</b>
                  <small>{seekerLine(user, p)}</small>
                </button>
                <WriteButton player={p} name={name} />
              </li>
            );
          })}
        </ul>
      ) : (
        <PlayerRowList
          rows={show.players.map((p) => ({ player: p, line: nearbyPlayerLine(user, p), onOpen: () => onOpenPlayer(p) }))}
          renderAction={(p, name) => <WriteButton player={p} name={name} />}
        />
      )}
    </section>
  );
}
