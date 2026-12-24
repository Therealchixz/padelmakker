import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useBackdropClose } from '../../lib/useBackdropClose';
import { useCloseOnBack } from '../../lib/useCloseOnBack';

export function ChatActionSheet({ open, title, onClose, children }) {
  useCloseOnBack(open, onClose);
  const onBackdropClick = useBackdropClose(open, onClose);
  const sheetRef = useRef(null);
  const closeRef = useRef(onClose);
  useEffect(() => { closeRef.current = onClose; });
  // Tastatur: man står i arket, når det åbner, Escape lukker det, og bagefter står man, hvor man var.
  useEffect(() => {
    if (!open) return undefined;
    const opener = document.activeElement;
    sheetRef.current?.focus({ preventScroll: true });
    const onKey = (event) => {
      if (event.key === 'Escape') closeRef.current?.();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      // Har et valg i arket selv flyttet markøren (fx til skrivefeltet), bliver den dér.
      if (document.activeElement === document.body && opener instanceof HTMLElement) opener.focus({ preventScroll: true });
    };
  }, [open]);
  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <>
      <button type="button" className="pm-chat-v2-sheet-backdrop" aria-label="Luk" onClick={onBackdropClick} />
      <div ref={sheetRef} tabIndex={-1} className="pm-chat-v2-action-sheet" role="dialog" aria-modal="true" aria-label={title}>
        <div className="pm-chat-v2-action-sheet-head">
          <h3>{title}</h3>
          <button type="button" onClick={onClose}>Luk</button>
        </div>
        <div className="pm-chat-v2-action-sheet-body">{children}</div>
      </div>
    </>,
    document.body,
  );
}
