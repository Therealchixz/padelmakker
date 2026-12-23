import { AppModal } from './AppModal';

/**
 * Notice-modal vist når brugerens konto er banned.
 * Erstatter window.alert() — blokerer ikke event-loop og fungerer korrekt i PWA/iOS.
 */
export function BanNoticeModal({ reason, onAcknowledge }) {
  return (
    <AppModal
      open
      onClose={onAcknowledge}
      title="Din konto er udelukket"
      maxWidthPreset="sm"
      zIndex={3000}
      closeOnBackdrop={false}
      closeOnEscape={false}
      closeOnBack={false}
    >
      <div className="pm-vindue">
        <p className="pm-vindue-lead">En administrator har udelukket din konto. Du bliver nu logget ud.</p>
        {reason ? <div className="pm-vindue-box"><strong>Begrundelse:</strong> {reason}</div> : null}
        <div className="pm-vindue-actions">
          <button type="button" className="pm-knap" autoFocus onClick={onAcknowledge}>OK, log ud</button>
        </div>
      </div>
    </AppModal>
  );
}
