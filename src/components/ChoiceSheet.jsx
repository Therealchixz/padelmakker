import { useEffect, useRef } from 'react';
import { Check } from 'lucide-react';
import { isSecondTap } from '../lib/useBackdropClose';
import { BottomSheet } from './BottomSheet';

/** Så længe ses fluebenet på det nye svar, før arket lukker. */
const SHOW_PICK_MS = 180;

/**
 * Ét svar fra en liste: arket kommer op fra bunden, og et tryk vælger og lukker.
 * Arket bliver et øjeblik, så man ser fluebenet flytte sig, og så det andet tryk i et dobbelttryk
 * ikke rammer det, der ligger bagved.
 *
 * Er `value` en liste, kan man vælge flere: arket bliver åbent, til man selv lukker det.
 *
 * @param {{ value: string, label: string }[]} options
 * @param {string | string[]} value
 * @param {(value: string) => void} onPick
 */
export function ChoiceSheet({ open, title, hint = '', options, value, onPick, onClose }) {
  const many = Array.isArray(value);
  const closing = useRef(0);
  const openedAt = useRef(0);
  useEffect(() => {
    closing.current = 0;
    openedAt.current = performance.now();
    return () => window.clearTimeout(closing.current);
  }, [open]);

  return (
    <BottomSheet open={open} title={title} onClose={onClose}>
      {hint ? <p className="pm-region-sheet-hint">{hint}</p> : null}
      {options.map((option) => {
        const active = many ? value.includes(option.value) : option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            className={`pm-region-sheet-option${active ? ' pm-region-sheet-option--active' : ''}`}
            aria-pressed={active}
            onClick={() => {
              // Det andet tryk i et dobbelttryk på linjen må ikke vælge det, der kom op under fingeren.
              if (closing.current || isSecondTap(openedAt.current, performance.now())) return;
              onPick(option.value);
              if (many) return;
              closing.current = window.setTimeout(onClose, SHOW_PICK_MS);
            }}
          >
            <span>{option.label}</span>
            {active ? <Check size={18} aria-hidden /> : null}
          </button>
        );
      })}
    </BottomSheet>
  );
}
