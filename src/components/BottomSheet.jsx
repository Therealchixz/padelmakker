import { createPortal } from 'react-dom';
import { useBackdropClose } from '../lib/useBackdropClose';
import { useCloseOnBack } from '../lib/useCloseOnBack';
import { useDialogFocus } from '../lib/useDialogFocus';
import { useSheet } from '../lib/useSheet';

/**
 * Et ark, der glider op nedefra. Det lukkes ved at trække det ned, trykke uden for det, trykke
 * Escape, gå tilbage på telefonen eller med en knap i arket. Se useSheet.js om bevægelsen.
 *
 * `title` giver overskriften med "Luk", og så går indholdet helt ud til kanten. Uden titel har
 * arket selv en overskrift i indholdet, og `ariaLabel` er dets navn.
 *
 * `asks`: `onClose` spørger først, fordi noget ikke er gemt.
 */
export function BottomSheet({ open, onClose, title = '', ariaLabel = title, asks = false, children, className = '' }) {
  const { sheetRef, backdropRef } = useSheet(open, onClose, { asks });
  useCloseOnBack(open, onClose);
  useDialogFocus(open, sheetRef, onClose);
  const onBackdropClick = useBackdropClose(open, onClose);

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <>
      <button ref={backdropRef} type="button" className="pm-sheet-backdrop" aria-label="Luk" tabIndex={-1} onClick={onBackdropClick} />
      <div
        ref={sheetRef}
        role="dialog"
        aria-modal="true"
        aria-label={ariaLabel}
        tabIndex={-1}
        className={className ? `pm-sheet ${className}` : 'pm-sheet'}
      >
        <div className="pm-sheet-top" data-sheet-top>
          <div className="pm-sheet-grip" aria-hidden="true" />
          {title ? (
            <div className="pm-sheet-head">
              <h2>{title}</h2>
              <button type="button" className="pm-hit-44" onClick={onClose}>Luk</button>
            </div>
          ) : null}
        </div>
        <div className={title ? 'pm-sheet-scroll pm-sheet-scroll--rows' : 'pm-sheet-scroll'}>{children}</div>
      </div>
    </>,
    document.body,
  );
}
