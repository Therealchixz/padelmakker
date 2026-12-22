import { AvatarCircle } from './AvatarCircle';
import '../styles/player-rows.css';

/**
 * Korte rækker med spillere og én knap ("Skriv", "Invitér"). Tryk på spilleren åbner profilen.
 * Mens spillerne hentes, holdes pladsen, så siden ikke hopper.
 */
export function PlayerRowList({ rows, loading = false, ghostRows = 3, renderAction }) {
  if (loading) {
    return (
      <ul className="pm-prow-list" aria-busy="true" aria-label="Henter spillere">
        {Array.from({ length: ghostRows }, (_, i) => (
          <li key={i} className="pm-prow pm-prow--ghost" aria-hidden="true">
            <span className="pm-prow-ghost-face" />
            <span className="pm-prow-ghost-text" />
          </li>
        ))}
      </ul>
    );
  }
  return (
    <ul className="pm-prow-list">
      {rows.map(({ player, line, onOpen }) => {
        const name = player.full_name || player.name || 'Spiller';
        return (
          <li key={player.id} className="pm-prow">
            <button type="button" className="pm-prow-main" onClick={onOpen} aria-label={`Se profil: ${name}`}>
              <AvatarCircle avatar={player.avatar} name={name} size={44} emojiSize="16px" style={{ flexShrink: 0 }} />
              <span className="pm-prow-copy">
                <span className="pm-prow-name">{name}</span>
                <span className="pm-prow-line">{line}</span>
              </span>
            </button>
            {renderAction(player, name)}
          </li>
        );
      })}
    </ul>
  );
}
