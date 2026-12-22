/**
 * "Sæt en gæst på": giver en ven uden konto en plads på kampen. Holdet vælges
 * kun, når der er plads på begge hold.
 */
import { useState } from 'react';
import { AppModal } from '../AppModal';
import { btn, inputStyle, labelStyle, theme } from '../../lib/platformTheme';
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
    <AppModal open onClose={saving ? undefined : onClose} ariaLabel="Sæt en gæst på" maxWidthPreset="sm">
      <form onSubmit={save} style={{ padding: '18px 18px 16px' }} noValidate>
        <h2 style={{ fontSize: 18, fontWeight: 800, margin: '0 0 4px', color: theme.text }}>Sæt en gæst på</h2>
        <p style={{ fontSize: 14, color: theme.textMid, margin: '0 0 16px', lineHeight: 1.45 }}>
          Til en ven, der ikke er på PadelMakker. Kampen tæller så ikke i ELO for nogen af jer.
        </p>

        <label htmlFor="pm-guest-name" style={labelStyle}>Gæstens navn</label>
        <input
          id="pm-guest-name"
          type="text"
          value={name}
          onChange={(e) => { setName(e.target.value.slice(0, GUEST_NAME_MAX)); setError(''); }}
          placeholder="Fx Thomas"
          autoComplete="off"
          autoCapitalize="words"
          maxLength={GUEST_NAME_MAX}
          autoFocus
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? 'pm-guest-error' : undefined}
          style={{ ...inputStyle, fontSize: '16px' }}
        />
        {error ? (
          <div id="pm-guest-error" role="alert" style={{ color: theme.red, fontSize: 13, margin: '6px 0 0' }}>{error}</div>
        ) : null}

        {freeTeams.length === 2 ? (
          <fieldset style={{ border: 0, padding: 0, margin: '14px 0 0' }}>
            <legend style={{ ...labelStyle, padding: 0 }}>Hold</legend>
            <div style={{ display: 'flex', gap: 8 }}>
              {[1, 2].map((num) => (
                <button
                  key={num}
                  type="button"
                  aria-pressed={team === num}
                  onClick={() => setTeam(num)}
                  style={{
                    ...btn(false),
                    flex: 1,
                    justifyContent: 'center',
                    ...(team === num ? { borderColor: theme.accent, background: theme.accentBg, color: theme.accent } : null),
                  }}
                >
                  {num === myTeam ? 'Mit hold' : myTeam ? 'De andre' : `Hold ${num}`}
                </button>
              ))}
            </div>
          </fieldset>
        ) : null}

        <div style={{ display: 'flex', gap: 8, marginTop: 18 }}>
          <button type="button" onClick={onClose} disabled={saving} style={{ ...btn(false), flex: 1, justifyContent: 'center' }}>
            Fortryd
          </button>
          <button type="submit" disabled={saving} style={{ ...btn(true), flex: 1, justifyContent: 'center' }}>
            {saving ? 'Gemmer…' : 'Sæt på'}
          </button>
        </div>
      </form>
    </AppModal>
  );
}
