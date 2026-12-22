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

/**
 * Ét niveau-felt: træk slideren og læs beskrivelsen undervejs.
 * @param {number|null|undefined} value
 * @param {(n: number) => void} onChange
 */
export function PlaytomicLevelPicker({ value, onChange }) {
  // Intet er valgt på forhånd (ejeren 22. dec. 2026): linjen står i midten, men tallet er
  // tomt, til man selv trækker eller skriver.
  const chosen = value != null && value !== '' && Number.isFinite(Number(value));
  const level = clampPlaytomicLevel(chosen ? value : DEFAULT_PLAYTOMIC_LEVEL);
  const bandTitle = chosen ? levelBandTitleForNum(level) : '';
  const desc = chosen ? levelDescriptionForNum(level) : null;

  const setLevel = (n) => onChange(clampPlaytomicLevel(n));

  return (
    <div
      style={{
        background: theme.surfaceAlt,
        border: `1px solid ${theme.accent}`,
        borderRadius: 'var(--pm-radius-sm)',
        padding: '14px',
      }}
    >
      <p style={{ fontSize: 12, color: theme.textLight, margin: '0 0 14px', lineHeight: 1.45 }}>
        Træk i linjen, til beskrivelsen passer på dig lige nu. Vær ærlig, så bliver kampene lige.
      </p>

      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14 }}>
        <input
          type="range"
          min={PLAYTOMIC_LEVEL_MIN}
          max={PLAYTOMIC_LEVEL_MAX}
          step={0.1}
          value={level}
          onChange={(e) => setLevel(Number(e.target.value))}
          onInput={(e) => setLevel(Number(e.target.value))}
          style={{ flex: 1, accentColor: theme.accent }}
          aria-valuetext={chosen ? `Niveau ${formatPlaytomicLevel(level)}${bandTitle ? `, ${bandTitle}` : ''}` : 'Ikke valgt endnu'}
          aria-label="Træk for at vælge dit padel-niveau"
        />
        <LevelNumberInput
          value={chosen ? level : null}
          min={PLAYTOMIC_LEVEL_MIN}
          max={PLAYTOMIC_LEVEL_MAX}
          onChange={setLevel}
          style={{
            width: 64,
            padding: '8px 6px',
            fontSize: 15,
            fontWeight: 700,
            textAlign: 'center',
            borderRadius: 'var(--pm-radius-sm)',
            border: `1px solid ${theme.border}`,
            fontFamily: 'inherit',
            color: theme.text,
          }}
          ariaLabel="Niveau med ét decimal"
        />
      </div>

      <div
        style={{
          background: theme.surface,
          border: `1px solid ${theme.border}`,
          borderRadius: 'var(--pm-radius-sm)',
          padding: '12px 14px',
        }}
        aria-live="polite"
      >
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
          <span style={{ fontSize: 22, fontWeight: 800, color: theme.text, lineHeight: 1 }}>
            {chosen ? formatPlaytomicLevel(level) : '–'}
          </span>
          {bandTitle && (
            <span style={{ fontSize: 13, fontWeight: 700, color: theme.text }}>{bandTitle}</span>
          )}
        </div>
        {desc ? (
          <p style={{ fontSize: 13, color: theme.textMid, margin: 0, lineHeight: 1.55 }}>{desc}</p>
        ) : (
          <p style={{ fontSize: 13, color: theme.textLight, margin: 0 }}>Træk i linjen, eller skriv dit niveau i feltet.</p>
        )}
      </div>
    </div>
  );
}
