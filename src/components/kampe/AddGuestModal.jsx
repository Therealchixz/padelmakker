/**
 * "Sæt en gæst på": giver en makker uden konto en plads på kampen. Holdet vælges
 * kun, når der er plads på begge hold.
 */
import { useState } from 'react';
import { AppModal } from '../AppModal';
import { GUEST_NAME_MAX, cleanGuestName } from '../../lib/matchGuests';
import { splitPlayersByTeam } from '../../lib/matchTeams';

export function AddGuestModal({ players, myTeam = null, saving = false, onSave, onClose }) {
  const { t1, t2 } = splitPlayersByTeam(players || []);
  const freeTeams = [t1.length < 2 ? 1 : null, t2.length < 2 ? 2 : null].filter(Boolean);
  const [name, setName] = useState('');
  const [team, setTeam] = useState(() => (freeTeams.includes(myTeam) ? myTeam : freeTeams[0] ?? null));
  const [error, setError] = useState('');

  const save = (e) => {
    e.preventDefault();
    const clean = cleanGuestName(name);
    if (!clean) {
      setError('Skriv gæstens navn.');
      return;
    }
    onSave?.(clean, freeTeams.length === 1 ? freeTeams[0] : team);
  };

  return (
    <AppModal open onClose={saving ? undefined : onClose} title="Sæt en gæst på" maxWidthPreset="sm">
      <form onSubmit={save} className="pm-vindue" noValidate>
        <p className="pm-vindue-lead">
          Til en makker, der ikke er på PadelMakker. Kampen tæller så ikke i ELO for nogen af jer.
        </p>

        <label htmlFor="pm-guest-name" className="pm-vindue-label">Gæstens navn</label>
        <input
          id="pm-guest-name"
          type="text"
          className="pm-vindue-field"
          value={name}
          onChange={(e) => { setName(e.target.value.slice(0, GUEST_NAME_MAX)); setError(''); }}
          placeholder="Fx Thomas"
          autoComplete="off"
          autoCapitalize="words"
          maxLength={GUEST_NAME_MAX}
          autoFocus
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? 'pm-guest-error' : undefined}
        />
        {error ? <p id="pm-guest-error" role="alert" className="pm-vindue-error">{error}</p> : null}

        {freeTeams.length === 2 ? (
          <fieldset className="pm-vindue-choices">
            <legend className="pm-vindue-label">Hold</legend>
            <div className="pm-vindue-pills pm-vindue-pills--to">
              {[1, 2].map((num) => (
                <button key={num} type="button" aria-pressed={team === num} onClick={() => setTeam(num)}>
                  {num === myTeam ? 'Mit hold' : myTeam ? 'De andre' : `Hold ${num}`}
                </button>
              ))}
            </div>
          </fieldset>
        ) : null}

        <div className="pm-vindue-actions pm-vindue-actions--row">
          <button type="button" className="pm-knap pm-knap--kant" onClick={onClose} disabled={saving}>Fortryd</button>
          <button type="submit" className="pm-knap" disabled={saving}>{saving ? 'Gemmer…' : 'Sæt på'}</button>
        </div>
      </form>
    </AppModal>
  );
}
