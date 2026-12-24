import { useId } from 'react';
import { labelStyle } from '../lib/platformTheme';
import { chipStyle } from '../lib/onboardingStyles';

/**
 * Et spørgsmål med runde knapper, der må fylde flere linjer. Det valgte er blåt.
 * PillTabs er til faner på én linje: brydes den, bliver den runde kasse til en klump
 * (ejeren 24. dec. 2026).
 *
 * @param {{ value: string, label: string }[]} options
 * @param {string[]} selected
 * @param {(value: string) => void} onPick
 * @param {boolean} [oneRow] korte svar (ugens dage) deler én linje ligeligt
 * @param {object} [headingStyle] filtersidernes større overskrift
 */
export function ChipGroup({ label, hint = '', options, selected, onPick, oneRow = false, headingStyle = labelStyle }) {
  const id = useId();

  return (
    <div className={`pm-chip-group${oneRow ? ' pm-chip-group--row' : ''}`}>
      <div id={id} style={headingStyle}>{label}</div>
      {hint ? <p>{hint}</p> : null}
      <div role="group" aria-labelledby={id}>
        {options.map(({ value, label: text }) => {
          const active = selected.includes(value);
          return (
            <button
              key={value}
              type="button"
              className="pm-hit-44"
              aria-pressed={active}
              onClick={() => onPick(value)}
              style={chipStyle(active, { padding: oneRow ? '8px 0' : '8px 12px' })}
            >
              {text}
            </button>
          );
        })}
      </div>
    </div>
  );
}
