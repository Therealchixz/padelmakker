import { useId, useState } from 'react';
import { AppModal } from './AppModal';
import { font } from '../lib/platformTheme';
import { LEGAL_INFO } from '../lib/legalInfo';
import { DELETE_CONFIRM_WORD, isDeleteConfirmed } from '../lib/deleteAccountConfirm';

/**
 * Bekræft "Slet konto" (ejeren 16. dec. 2026). Man skal skrive SLET, før den røde
 * knap virker, så kontoen ikke slettes ved et uheld.
 */
export function DeleteAccountDialog({ open, onClose, onConfirm }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const inputId = useId();
  const confirmed = isDeleteConfirmed(text);

  const close = () => {
    if (busy) return;
    setText('');
    setError('');
    onClose?.();
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!confirmed || busy) return;
    setBusy(true);
    setError('');
    try {
      await onConfirm?.();
    } catch (err) {
      console.warn('delete account:', err?.message || err);
      setError(`Kontoen kunne ikke slettes. Prøv igen, eller skriv til os på ${LEGAL_INFO.email}.`);
      setBusy(false);
    }
  };

  return (
    <AppModal
      open={open}
      onClose={close}
      ariaLabel="Slet din konto?"
      maxWidthPreset="sm"
      closeOnBackdrop={!busy}
      closeOnEscape={!busy}
      contentStyle={{ borderRadius: 'var(--pm-radius-lg)', padding: '22px 20px 20px', fontFamily: font }}
    >
      <form onSubmit={submit}>
        <h2 className="pm-delete-title">Slet din konto?</h2>
        <ul className="pm-delete-list">
          <li>Din profil, ELO og statistik forsvinder.</li>
          <li>Kampe, du har oprettet eller spillet i, slettes, også for dine medspillere.</li>
          <li>Beskeder, notifikationer og dine billeder slettes.</li>
          <li><strong>Det kan ikke fortrydes.</strong></li>
        </ul>
        <label htmlFor={inputId} className="pm-delete-label">
          Skriv {DELETE_CONFIRM_WORD} for at bekræfte
        </label>
        <input
          id={inputId}
          className="pm-delete-input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          disabled={busy}
          placeholder={DELETE_CONFIRM_WORD}
        />
        {error ? <p className="pm-delete-error" role="alert">{error}</p> : null}
        <div className="pm-delete-actions">
          <button type="button" className="pm-delete-cancel" onClick={close} disabled={busy}>Fortryd</button>
          <button type="submit" className="pm-delete-confirm" disabled={!confirmed || busy}>
            {busy ? 'Sletter…' : 'Slet konto'}
          </button>
        </div>
      </form>
    </AppModal>
  );
}
