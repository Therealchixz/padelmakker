import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { theme, resolveModalMaxWidth } from '../lib/platformTheme';
import { dimStatusBar } from '../lib/themeColor';
import { useBackdropClose } from '../lib/useBackdropClose';
import { useCloseOnBack } from '../lib/useCloseOnBack';
import '../styles/vindue.css';

const FOCUSABLE_SELECTOR = [
  'button:not([disabled])',
  'a[href]',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

/**
 * Fælles vindue. Telefonens tilbage lukker det (ligesom Escape og et tryk udenfor). Vinduer, man
 * skal svare på, har `closeOnBack={false}`; et vindue, der hører til adressen, har det også.
 *
 * `title` giver overskriften og luk-knappen på samme linje; indholdet lægges i `.pm-vindue`
 * (styles/vindue.css), så alle vinduer ser ens ud.
 */
export function AppModal({
  open,
  onClose,
  title = '',
  ariaLabel = title,
  children,
  maxWidth,
  maxWidthPreset = 'md',
  zIndex = 1000,
  closeOnBackdrop = true,
  closeOnEscape = true,
  closeOnBack = true,
  lockBodyScroll = true,
  contentStyle = {},
  backdropStyle = {},
  footer = null,
  showClose = false,
  className = '',
}) {
  const contentRef = useRef(null);
  const openerRef = useRef(null);
  // Får vinduet en ny `onClose`, hver gang siden bag det gengives, må fokus ikke springe tilbage
  // til den første knap.
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });
  // Er lukning slået fra lige nu (fx mens der gemmes), bliver vinduet stående.
  useCloseOnBack(open && closeOnBack, closeOnEscape ? onClose : undefined);
  const onBackdropClick = useBackdropClose(open, closeOnBackdrop ? onClose : undefined);

  useEffect(() => {
    if (!open || typeof document === "undefined") return undefined;
    openerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const contentEl = contentRef.current;
    if (!contentEl) return undefined;

    const previousOverflow = document.body.style.overflow;
    if (lockBodyScroll) document.body.style.overflow = "hidden";

    // Selve vinduet får fokus, så der ikke står en ring om den første knap, og telefonens tastatur
    // ikke dækker teksten. Et felt med autoFocus beholder markøren. Tab går til den første knap.
    const rafId = window.requestAnimationFrame(() => {
      if (!contentEl.contains(document.activeElement)) contentEl.focus({ preventScroll: true });
    });

    const onKeyDown = (event) => {
      if (event.key === "Escape" && closeOnEscape) {
        event.preventDefault();
        onCloseRef.current?.();
        return;
      }

      if (event.key !== "Tab") return;
      const focusableNodes = Array.from(contentEl.querySelectorAll(FOCUSABLE_SELECTOR));
      if (!focusableNodes.length) {
        event.preventDefault();
        if (typeof contentEl.focus === "function") contentEl.focus();
        return;
      }

      const firstNode = focusableNodes[0];
      const lastNode = focusableNodes[focusableNodes.length - 1];
      const activeNode = document.activeElement;
      const isInside = contentEl.contains(activeNode);

      if (!isInside) {
        event.preventDefault();
        if (typeof firstNode.focus === "function") firstNode.focus();
        return;
      }

      if (event.shiftKey && (activeNode === firstNode || activeNode === contentEl)) {
        event.preventDefault();
        if (typeof lastNode.focus === "function") lastNode.focus();
        return;
      }

      if (!event.shiftKey && activeNode === lastNode) {
        event.preventDefault();
        if (typeof firstNode.focus === "function") firstNode.focus();
      }
    };

    document.addEventListener('keydown', onKeyDown);
    return () => {
      window.cancelAnimationFrame(rafId);
      document.removeEventListener('keydown', onKeyDown);
      if (lockBodyScroll) document.body.style.overflow = previousOverflow;
      if (openerRef.current && typeof openerRef.current.focus === "function") openerRef.current.focus();
    };
  }, [closeOnEscape, lockBodyScroll, open]);

  useEffect(() => (open ? dimStatusBar() : undefined), [open]);

  if (!open || typeof document === "undefined") return null;

  const resolvedMaxWidth = resolveModalMaxWidth(maxWidth ?? maxWidthPreset);

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={ariaLabel}
      className={className ? `pm-app-modal-backdrop ${className}` : 'pm-app-modal-backdrop'}
      onClick={onBackdropClick}
      style={{
        position: "fixed",
        inset: 0,
        zIndex,
        display: "flex",
        // flex-start + margin:auto frem for align-items:center. Med center
        // flyder en modal, der er hoejere end pladsen, ud over BEGGE kanter og
        // ignorerer polstringen - saa laa toppen under statuslinjen alligevel.
        alignItems: "flex-start",
        justifyContent: "center",
        // Sikkerhedszonen skal respekteres: uden den starter modalen under
        // iPhones statuslinje, og en lukkeknap i toppen bliver uramelig.
        // Paa skaerme uden udskaering er env() 0, saa det bliver 16px som foer.
        padding:
          "max(16px, calc(env(safe-area-inset-top, 0px) + 8px))"
          + " max(16px, env(safe-area-inset-right, 0px))"
          + " max(16px, calc(env(safe-area-inset-bottom, 0px) + 8px))"
          + " max(16px, env(safe-area-inset-left, 0px))",
        background: theme.overlay,
        backdropFilter: "blur(4px)",
        WebkitBackdropFilter: "blur(4px)",
        ...backdropStyle,
      }}
    >
      <div
        ref={contentRef}
        tabIndex={-1}
        className="pm-app-modal-content"
        onClick={(event) => event.stopPropagation()}
        style={{
          width: "min(100%, " + resolvedMaxWidth + ")",
          margin: "auto",
          maxHeight: "100%",
          overflow: "hidden",
          display: "flex",
          flexDirection: "column",
          background: theme.surface,
          border: "1px solid " + theme.border,
          borderRadius: theme.radiusXl,
          boxShadow: theme.modalShadow,
          ...contentStyle,
        }}
      >
        {title || (showClose && typeof onClose === 'function') ? (
          <div className={title ? 'pm-vindue-head' : 'pm-app-modal-close-bar'}>
            {title ? <h2 className="pm-vindue-title">{title}</h2> : null}
            {showClose && typeof onClose === 'function' ? (
              <button
                type="button"
                className="pm-app-modal-close"
                onClick={onClose}
                aria-label="Luk"
              >
                <X size={20} aria-hidden />
              </button>
            ) : null}
          </div>
        ) : null}
        {children}
        {footer ? <div className="pm-app-modal-footer">{footer}</div> : null}
      </div>
    </div>,
    document.body
  );
}
