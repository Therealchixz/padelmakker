import { useId, useState } from 'react';
import { AppModal } from './AppModal';

/**
 * "Vælg en årsag, og skriv evt. lidt til": når man anmelder en spiller eller indberetter en fejl
 * i et resultat. Ingen årsag er valgt på forhånd; før stod en anmeldelse til "Chikane eller trusler",
 * hvis man bare trykkede "Send".
 *
 * @param {{
 *   title: string,
 *   lead: import('react').ReactNode,
 *   reasons: { id: string, label: string }[],
 *   reasonLabel: string,
 *   placeholder: string,
 *   submitLabel: string,
 *   busy?: boolean,
 *   zIndex?: number,
 *   onSubmit: (value: { reason: string, details: string }) => void,
 *   onClose: () => void,
 * }} props
 */
export function ReasonDialog({ title, lead, reasons, reasonLabel, placeholder, submitLabel, busy = false, zIndex = 1100, onSubmit, onClose }) {
  const [reason, setReason] = useState('');
  const [details, setDetails] = useState('');
  const detailsId = useId();

  return (
    <AppModal open onClose={busy ? undefined : onClose} title={title} maxWidthPreset="sm" zIndex={zIndex}>
      <form
        className="pm-vindue"
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy && reason) onSubmit({ reason, details });
        }}
      >
        <p className="pm-vindue-lead">{lead}</p>
        <fieldset className="pm-vindue-choices">
          <legend className="pm-vindue-label">{reasonLabel}</legend>
          <div className="pm-vindue-pills">
            {reasons.map((r) => (
              <button key={r.id} type="button" aria-pressed={reason === r.id} onClick={() => setReason(r.id)}>{r.label}</button>
            ))}
          </div>
        </fieldset>
        <label className="pm-vindue-label" htmlFor={detailsId}>Fortæl kort (valgfrit)</label>
        <textarea
          id={detailsId}
          className="pm-vindue-field"
          value={details}
          onChange={(e) => setDetails(e.target.value)}
          rows={3}
          maxLength={2000}
          placeholder={placeholder}
        />
        <div className="pm-vindue-actions">
          <button type="submit" className="pm-knap" disabled={busy || !reason}>{busy ? 'Sender…' : submitLabel}</button>
          <button type="button" className="pm-knap pm-knap--kant" onClick={onClose} disabled={busy}>Fortryd</button>
        </div>
      </form>
    </AppModal>
  );
}
