import { useId } from 'react';
import { labelStyle } from '../lib/platformTheme';
import { chipStyle } from '../lib/onboardingStyles';

const ON_CARD = { background: 'var(--pm-surface-muted)', borderColor: 'transparent', color: 'var(--pm-text)' };

/**
 * Et spørgsmål med runde knapper, der må fylde flere linjer. Det valgte er blåt.
 * PillTabs er til faner på én linje: brydes den, bliver den runde kasse til en klump
 * (ejeren 24. dec. 2026).
 *
 * @param {{ value: string, label: string }[]} options
 * @param {string[]} selected
 * @param {(value: string) => void} onPick
 * @param {boolean} [oneRow] korte svar (ugens dage) deler én linje ligeligt
 * @param {boolean} [onCard] på et hvidt kort: de ledige valg er grå i stedet for hvide
 * @param {object} [headingStyle] filtersidernes større overskrift
 * @param {boolean} [hideLabel] overskriften læses kun op, når vinduets egen overskrift siger det samme
 */
export function ChipGroup({ label, options, selected, onPick, oneRow = false, onCard = false, headingStyle = labelStyle, hideLabel = false }) {
  const id = useId();

  return (
    <div className={`pm-chip-group${oneRow ? ' pm-chip-group--row' : ''}`}>
      <div id={id} className={hideLabel ? 'pm-sr-only' : undefined} style={hideLabel ? undefined : headingStyle}>{label}</div>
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
              style={chipStyle(active, { padding: oneRow ? '8px 0' : '8px 12px', ...(onCard && !active ? ON_CARD : null) })}
            >
              {text}
            </button>
          );
        })}
      </div>
    </div>
  );
}
