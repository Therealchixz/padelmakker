import { useState } from 'react';
import { formatPlaytomicLevel } from '../lib/padelLevelUtils';

/**
 * Niveau-felt med komma ("4,0"), som niveauet står alle andre steder i appen.
 * Et tal-felt (type="number") viste "4.0" med punktum (ejeren 16. dec. 2026).
 * Man kan skrive med komma eller punktum; et gyldigt tal bruges med det samme,
 * og når feltet forlades, står værdien pænt igen.
 */
export function LevelNumberInput({ value, onChange, min, max, style, ariaLabel }) {
  const [draft, setDraft] = useState(null);
  const shown = draft ?? (value == null ? '' : formatPlaytomicLevel(value));
  return (
    <input
      type="text"
      inputMode="decimal"
      autoComplete="off"
      enterKeyHint="done"
      value={shown}
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => {
        const raw = e.target.value.replace(/[^0-9.,]/g, '').slice(0, 4);
        setDraft(raw);
        const n = Number(raw.replace(',', '.'));
        if (raw !== '' && Number.isFinite(n) && n >= min && n <= max) onChange(n);
      }}
      onBlur={() => setDraft(null)}
      onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
      aria-label={ariaLabel}
      style={style}
    />
  );
}
