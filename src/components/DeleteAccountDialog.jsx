import { useId, useState } from 'react';
import { AppModal } from './AppModal';
import { LEGAL_INFO } from '../lib/legalInfo';
import { DELETE_CONFIRM_WORD, isDeleteConfirmed } from '../lib/deleteAccountConfirm';
import { DELETED_PLAYER_NAME } from '../lib/deletedPlayer';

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
      title="Slet din konto?"
      maxWidthPreset="sm"
      closeOnBackdrop={!busy}
      closeOnEscape={!busy}
    >
      <form onSubmit={submit} className="pm-vindue">
        <ul className="pm-vindue-list" style={{ marginBottom: 0 }}>
          <li>Din profil, ELO og statistik forsvinder.</li>
          <li>Spillede kampe bliver stående hos dine medspillere, men der står {`"${DELETED_PLAYER_NAME}"`} i stedet for dit navn.</li>
          <li>Kommende kampe, du selv har oprettet, bliver aflyst. I andres kampe bliver din plads ledig.</li>
          <li>Beskeder, notifikationer og dine billeder slettes.</li>
          <li><strong>Det kan ikke fortrydes.</strong></li>
        </ul>
        <label htmlFor={inputId} className="pm-vindue-label">
          Skriv {DELETE_CONFIRM_WORD} for at bekræfte
        </label>
        <input
          id={inputId}
          className="pm-vindue-field"
          value={text}
          onChange={(e) => setText(e.target.value)}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          disabled={busy}
          placeholder={DELETE_CONFIRM_WORD}
        />
        {error ? <p className="pm-vindue-error" role="alert">{error}</p> : null}
        <div className="pm-vindue-actions pm-vindue-actions--row">
          <button type="button" className="pm-knap pm-knap--kant" onClick={close} disabled={busy}>Fortryd</button>
          <button type="submit" className="pm-knap pm-knap--roed" disabled={!confirmed || busy}>
            {busy ? 'Sletter…' : 'Slet konto'}
          </button>
        </div>
      </form>
    </AppModal>
  );
}
