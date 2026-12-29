import { AnswerGroup } from '../AnswerList';

/**
 * Det, kun opretteren (eller admin) kan på en 2v2-kamp, en Americano/Mexicano og en liga: linjer i
 * et hvidt kort som i indstillingerne. Før var det en gul boks, man først skulle folde ud.
 *
 * @param {{ title: string, children: import('react').ReactNode }} props
 */
export function OpretterKort({ title, children }) {
  return (
    <div className="pm-opretter">
      <AnswerGroup title={title}>{children}</AnswerGroup>
    </div>
  );
}

/**
 * Én handling. `danger` er til det, der ikke kan fortrydes.
 *
 * @param {{
 *   icon: import('react').ElementType, children: import('react').ReactNode, onClick: () => void,
 *   danger?: boolean, disabled?: boolean, pressed?: boolean,
 * }} props
 */
export function OpretterLinje({ icon: Icon, children, onClick, danger = false, disabled = false, pressed = undefined }) {
  return (
    <li>
      <button
        type="button"
        className={`pm-svar pm-svar--handling${danger ? ' pm-svar--slet' : ''}`}
        aria-pressed={pressed}
        disabled={disabled}
        onClick={onClick}
      >
        <Icon size={18} aria-hidden />
        <span>{children}</span>
      </button>
    </li>
  );
}
