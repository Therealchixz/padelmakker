import { useEffect, useRef } from 'react';
import { Check } from 'lucide-react';
import { ChatActionSheet } from './chat/ChatActionSheet';

/** Så længe ses fluebenet på det nye svar, før arket lukker. */
const SHOW_PICK_MS = 180;

/**
 * Ét svar fra en liste: arket kommer op fra bunden, og et tryk vælger og lukker.
 * Arket bliver et øjeblik, så man ser fluebenet flytte sig, og så det andet tryk i et dobbelttryk
 * ikke rammer det, der ligger bagved.
 *
 * @param {{ value: string, label: string }[]} options
 * @param {(value: string) => void} onPick
 */
export function ChoiceSheet({ open, title, hint = '', options, value, onPick, onClose }) {
  const closing = useRef(0);
  useEffect(() => {
    closing.current = 0;
    return () => window.clearTimeout(closing.current);
  }, [open]);

  return (
    <ChatActionSheet open={open} title={title} onClose={onClose}>
      {hint ? <p className="pm-region-sheet-hint">{hint}</p> : null}
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            className={`pm-region-sheet-option${active ? ' pm-region-sheet-option--active' : ''}`}
            aria-pressed={active}
            onClick={() => {
              if (closing.current) return;
              onPick(option.value);
              closing.current = window.setTimeout(onClose, SHOW_PICK_MS);
            }}
          >
            <span>{option.label}</span>
            {active ? <Check size={18} aria-hidden /> : null}
          </button>
        );
      })}
    </ChatActionSheet>
  );
}
