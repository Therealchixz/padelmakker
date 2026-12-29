import { theme } from '../lib/platformTheme';
import { LevelNumberInput } from './LevelNumberInput';
import {
  levelBandTitleForNum,
  levelDescriptionForNum,
} from '../lib/platformConstants';
import {
  clampPlaytomicLevel,
  formatPlaytomicLevel,
  PLAYTOMIC_LEVEL_MIN,
  PLAYTOMIC_LEVEL_MAX,
  DEFAULT_PLAYTOMIC_LEVEL,
} from '../lib/padelLevelUtils';
import '../styles/vindue.css';

/**
 * Ét niveau-felt: træk slideren og læs beskrivelsen undervejs.
 * @param {number|null|undefined} value
 * @param {(n: number) => void} onChange
 * @param {boolean} [admin] admin retter en andens niveau: ingen "passer på dig", og ingen ekstra ramme i vinduet
 */
export function PlaytomicLevelPicker({ value, onChange, admin = false }) {
  // Intet er valgt på forhånd (ejeren 22. dec. 2026): linjen står i midten, men tallet er
  // tomt, til man selv trækker eller skriver.
  const chosen = value != null && value !== '' && Number.isFinite(Number(value));
  const level = clampPlaytomicLevel(chosen ? value : DEFAULT_PLAYTOMIC_LEVEL);
  const bandTitle = chosen ? levelBandTitleForNum(level) : '';
  const desc = chosen ? levelDescriptionForNum(level) : null;

  const setLevel = (n) => onChange(clampPlaytomicLevel(n));

  return (
    <div className={admin ? 'pm-niveau pm-niveau--flad' : 'pm-niveau'}>
      {admin ? null : <p>Træk i linjen, til beskrivelsen passer på dig lige nu. Vær ærlig, så bliver kampene lige.</p>}

      <div className="pm-niveau-linje">
        <input
          type="range"
          min={PLAYTOMIC_LEVEL_MIN}
          max={PLAYTOMIC_LEVEL_MAX}
          step={0.1}
          value={level}
          onChange={(e) => setLevel(Number(e.target.value))}
          onInput={(e) => setLevel(Number(e.target.value))}
          aria-valuetext={chosen ? `Niveau ${formatPlaytomicLevel(level)}${bandTitle ? `, ${bandTitle}` : ''}` : 'Ikke valgt endnu'}
          aria-label={admin ? 'Træk for at vælge niveau' : 'Træk for at vælge dit padel-niveau'}
        />
        <LevelNumberInput
          value={chosen ? level : null}
          min={PLAYTOMIC_LEVEL_MIN}
          max={PLAYTOMIC_LEVEL_MAX}
          onChange={setLevel}
          style={{
            width: 72,
            minHeight: 48,
            boxSizing: 'border-box',
            padding: '8px 6px',
            fontSize: 17,
            fontWeight: 700,
            textAlign: 'center',
            borderRadius: 'var(--pm-radius-sm)',
            border: `1.5px solid ${theme.border}`,
            background: theme.surface,
            fontFamily: 'inherit',
            color: theme.text,
          }}
          ariaLabel="Niveau med ét decimal"
        />
      </div>

      <div className="pm-niveau-svar" aria-live="polite">
        <div>
          <b>{chosen ? formatPlaytomicLevel(level) : '–'}</b>
          {bandTitle ? <strong>{bandTitle}</strong> : null}
        </div>
        <p>{desc || `Træk i linjen, eller skriv ${admin ? 'niveauet' : 'dit niveau'} i feltet.`}</p>
      </div>
    </div>
  );
}
