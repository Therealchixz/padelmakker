import { useRef, useState } from 'react';
import { Plus, X } from 'lucide-react';
import { AvatarCircle } from '../AvatarCircle';
import { findPlayers, sameName, typedName } from '../../lib/americanoPlayers.js';
import { GUEST_NAME_MAX } from '../../lib/matchGuests.js';
import { formatPlaytomicLevel } from '../../lib/padelLevelUtils';
import { useNearbyPlayers } from '../../lib/useNearbyPlayers';

/** @typedef {import('../../lib/americanoPlayers.js').NewPlayer} Spiller */

/** Trykket må ikke lukke tastaturet, så man kan skrive det næste navn med det samme. */
const keepKeyboard = (e) => e.preventDefault();

/** Én linje pr. spiller. @param {{ player: Spiller, note?: string, onRemove?: () => void }} props */
export function SpillerRaekke({ player, note = player.note, onRemove = undefined }) {
  return (
    <li className="pm-hvem-row">
      <AvatarCircle avatar={player.avatar} name={player.name} size={38} emojiSize="17px" guest={!player.user_id} />
      <span className="pm-hvem-name">
        <b>{player.name}</b>
        {note ? <small>{note}</small> : null}
      </span>
      {onRemove ? (
        <button type="button" className="pm-hvem-x" aria-label={`Fjern ${player.name}`} onClick={onRemove}>
          <X size={18} aria-hidden />
        </button>
      ) : null}
    </li>
  );
}

/**
 * Sæt spillere på: skriv et navn, og tryk "Tilføj", eller vælg en, der er på PadelMakker, på listen,
 * der kommer frem, mens man skriver. Feltet er klar til det næste navn med det samme.
 *
 * @param {{
 *   userId: string,
 *   players: Spiller[],
 *   text: string,
 *   onText: (text: string) => void,
 *   onAdd: (player: Spiller) => void,
 *   busy?: boolean,
 * }} props
 *   userId: den, der skriver. players: dem, der allerede er på.
 */
export function SpillerFelt({ userId, players, text, onText, onAdd, busy = false }) {
  const inputRef = useRef(null);
  const [error, setError] = useState('');
  const { players: known } = useNearbyPlayers(userId);
  const found = findPlayers(known, text, new Set(players.map((p) => String(p.user_id))));

  const write = (value) => {
    onText(value);
    setError('');
  };

  const add = (player) => {
    if (busy) return;
    const same = sameName(players, player.name);
    if (same) {
      setError(`${same.name} er allerede på. Skriv et efternavn med.`);
      return;
    }
    write('');
    onAdd(player);
    inputRef.current?.focus();
  };

  const addTyped = () => {
    const name = typedName(text);
    if (name) add({ name, note: 'Uden appen' });
    else inputRef.current?.focus();
  };

  return (
    <div>
      <div className="pm-hvem-field">
        <input
          ref={inputRef}
          type="text"
          className="pm-trin-input"
          value={text}
          onChange={(e) => write(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') addTyped(); }}
          placeholder="Skriv et navn"
          aria-label="Spillerens navn"
          aria-invalid={error ? true : undefined}
          maxLength={GUEST_NAME_MAX}
          autoComplete="off"
          autoCapitalize="words"
          enterKeyHint="done"
        />
        <button type="button" disabled={busy} onMouseDown={keepKeyboard} onClick={addTyped}>Tilføj</button>
      </div>
      {error ? <p role="alert" className="pm-hvem-error">{error}</p> : null}
      {found.length > 0 ? (
        <div className="pm-hvem-found" role="group" aria-label="Spillere på PadelMakker">
          <p>På PadelMakker</p>
          {found.map((p) => {
            const name = String(p.full_name || p.name || '').trim();
            const level = p.level == null ? '' : `Niveau ${formatPlaytomicLevel(p.level)}`;
            return (
              <button
                key={p.id}
                type="button"
                disabled={busy}
                onMouseDown={keepKeyboard}
                onClick={() => add({ name, user_id: p.id, avatar: p.avatar, note: [level, 'skal selv sige ja'].filter(Boolean).join(' · ') })}
              >
                <AvatarCircle avatar={p.avatar} name={name} size={34} emojiSize="16px" />
                <span className="pm-hvem-name">
                  <b>{name}</b>
                  <small>{[level, p.area].filter(Boolean).join(' · ')}</small>
                </span>
                <Plus size={18} strokeWidth={2.5} aria-hidden />
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
