import { Info, TriangleAlert } from 'lucide-react';
import { theme } from '../lib/platformTheme';
import { useBackdropClose } from '../lib/useBackdropClose';
import { useCloseOnBack } from '../lib/useCloseOnBack';
import { splitQuestion } from '../lib/confirmText';
import '../styles/vindue.css';

/**
 * "Er du sikker?" og korte beskeder. Et spørgsmål har altid en overskrift: `title`, eller selve
 * spørgsmålet i `message`. En kort besked (`notice`) klarer sig uden.
 */
export function ConfirmDialog({
  message,
  title: givenTitle,
  description: givenText,
  confirmLabel = 'Ja, fortsæt',
  cancelLabel = 'Fortryd',
  onConfirm,
  onCancel,
  danger = false,
  notice = false,
}) {
  const split = givenTitle || givenText || notice ? null : splitQuestion(message);
  const title = split?.title ?? givenTitle;
  const description = split?.description ?? givenText;
  const structured = Boolean(title || description);
  const Icon = danger ? TriangleAlert : Info;
  // Telefonens tilbage er det samme som Fortryd (eller OK, når der kun er den knap).
  useCloseOnBack(true, notice ? onConfirm : onCancel);
  const onBackdropClick = useBackdropClose(true, notice ? undefined : onCancel);

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-label={title || message}
      // Over de vinduer, der spørger herfra (højst: "Bekræft resultat", 2900).
      style={{ position: 'fixed', inset: 0, background: theme.overlay, display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 3500, padding: '20px' }}
      onClick={onBackdropClick}
    >
      <div
        className="pm-vindue"
        style={{
          flex: '0 1 auto', background: theme.surface, borderRadius: 'var(--pm-radius-lg)',
          maxWidth: 380, width: '100%', maxHeight: '100%', boxShadow: theme.modalShadow,
        }}
        onClick={e => e.stopPropagation()}
      >
        {structured ? (
          <>
            <div className={danger ? 'pm-vindue-mark pm-vindue-mark--roed' : 'pm-vindue-mark'} aria-hidden>
              <Icon size={26} strokeWidth={2.25} />
            </div>
            <h2 className="pm-vindue-title">{title || message}</h2>
            {description ? <p className="pm-vindue-lead" style={{ marginBottom: 0 }}>{description}</p> : null}
          </>
        ) : (
          <p style={{ fontSize: '17px', fontWeight: 600, margin: 0, lineHeight: 1.4, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
            {message}
          </p>
        )}

        <div className="pm-vindue-actions">
          <button
            type="button"
            className={danger ? 'pm-knap pm-knap--roed' : 'pm-knap'}
            onClick={onConfirm}
            autoFocus={notice}
          >
            {notice ? (confirmLabel === 'Ja, fortsæt' ? 'OK' : confirmLabel) : confirmLabel}
          </button>
          {!notice && (
            <button type="button" className="pm-knap pm-knap--kant" onClick={onCancel}>{cancelLabel}</button>
          )}
        </div>
      </div>
    </div>
  );
}
