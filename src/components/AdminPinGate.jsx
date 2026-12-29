import { useEffect, useMemo, useState, useRef } from 'react';
import { DateTime } from 'luxon';
import { supabase } from '../lib/supabase';
import { ADMIN_PIN_SESSION_MINUTES, digitsOnly } from '../lib/adminPinConfig';
import { AppModal } from './AppModal';
import { AdminPinField } from './AdminPinField';
import { scrollFormFieldIntoView } from '../lib/formValidationScroll';
import { mapUserFacingError } from '../lib/userFacingErrors';

function pinIsValid(pin) {
  return /^\d{6}$/.test(String(pin || ''));
}

/** "14:05". Låsen varer kun kort, så dagen er altid den samme. */
function clockOf(value) {
  const time = DateTime.fromISO(String(value || ''));
  return time.isValid ? time.toFormat('HH:mm') : '';
}

export function AdminPinGate({ userId, showToast, onUnlocked, onCancel }) {
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [hasPin, setHasPin] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pin, setPin] = useState('');
  const [pinConfirm, setPinConfirm] = useState('');
  const [errorText, setErrorText] = useState('');
  const [lockUntil, setLockUntil] = useState(null);
  const pinFieldRef = useRef(null);
  const pinConfirmFieldRef = useRef(null);

  const mode = useMemo(() => (hasPin ? 'verify' : 'setup'), [hasPin]);

  const toFriendlyError = (err, fallbackText) => {
    const msg = String(err?.message || '');
    const code = String(err?.code || '');
    const missingRpc = code === 'PGRST202'
      || msg.includes('schema cache')
      || msg.includes('Could not find the function public.admin_pin_status');
    if (missingRpc) {
      console.warn('AdminPinGate: funktionerne fra supabase/sql/admin_pin_guard.sql mangler i databasen.');
      return 'Admin-koden kan ikke tjekkes lige nu. Prøv igen om lidt.';
    }
    return mapUserFacingError(err, fallbackText);
  };

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;

    const loadStatus = async () => {
      setLoading(true);
      setFailed(false);
      setErrorText('');
      setLockUntil(null);
      try {
        const { data, error } = await supabase.rpc('admin_pin_status');
        if (error) throw error;

        const status = data || {};
        if (cancelled) return;
        // Sikkerhedskrav: Der skal altid tastes kode ved adgang til admin-fanen.
        setHasPin(status.has_pin === true);
      } catch (err) {
        if (cancelled) return;
        const message = toFriendlyError(err, 'Kunne ikke tjekke admin-kode.');
        setErrorText(message);
        // Vi ved ikke, om der er en kode i forvejen, så der må ikke stå "Vælg din admin-kode".
        setFailed(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void loadStatus();
    return () => { cancelled = true; };
  }, [userId, attempt]);

  const handleSetup = async () => {
    setErrorText('');
    setLockUntil(null);

    const setupPin = digitsOnly(pin);
    const confirmPin = digitsOnly(pinConfirm);
    if (!pinIsValid(setupPin)) {
      setErrorText('Koden skal være præcis 6 tal.');
      scrollFormFieldIntoView(pinFieldRef.current);
      return;
    }
    if (setupPin !== confirmPin) {
      setErrorText('Koderne matcher ikke.');
      scrollFormFieldIntoView(pinConfirmFieldRef.current);
      return;
    }

    setBusy(true);
    try {
      const { data, error } = await supabase.rpc('admin_setup_pin', {
        p_pin: setupPin,
        p_remember_minutes: ADMIN_PIN_SESSION_MINUTES,
      });
      if (error) throw error;
      onUnlocked?.(data?.verified_until || null);
      showToast?.(`Admin-kode oprettet (gyldig i ${ADMIN_PIN_SESSION_MINUTES} min).`);
    } catch (err) {
      const message = toFriendlyError(err, 'Kunne ikke oprette admin-kode.');
      setErrorText(message);
    } finally {
      setBusy(false);
    }
  };

  const handleVerify = async () => {
    setErrorText('');

    const verifyPin = digitsOnly(pin);
    if (!pinIsValid(verifyPin)) {
      setErrorText('Koden skal være på 6 tal.');
      scrollFormFieldIntoView(pinFieldRef.current);
      return;
    }

    setBusy(true);
    try {
      const { data, error } = await supabase.rpc('admin_verify_pin', {
        p_pin: verifyPin,
        p_remember_minutes: ADMIN_PIN_SESSION_MINUTES,
      });
      if (error) throw error;

      if (!data?.ok) {
        if (data?.reason === 'locked') {
          setLockUntil(data?.locked_until || null);
          setErrorText('For mange forkerte forsøg.');
          return;
        }
        setErrorText('Forkert kode. Prøv igen.');
        return;
      }

      onUnlocked?.(data?.verified_until || null);
      showToast?.(`Admin-adgang godkendt (${ADMIN_PIN_SESSION_MINUTES} min).`);
    } catch (err) {
      const message = toFriendlyError(err, 'Kunne ikke verificere admin-kode.');
      setErrorText(message);
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    if (loading || busy) return;
    if (failed) {
      setAttempt((n) => n + 1);
      return;
    }
    if (mode === 'setup') {
      void handleSetup();
      return;
    }
    void handleVerify();
  };

  return (
    <AppModal
      open
      onClose={busy ? undefined : onCancel}
      title={loading || failed ? 'Admin-kode' : mode === 'setup' ? 'Vælg din admin-kode' : 'Skriv din admin-kode'}
      showClose={!busy}
      maxWidth="420px"
      zIndex={10030}
      closeOnEscape={!busy}
      closeOnBackdrop={!busy}
    >
      <form onSubmit={handleSubmit} className="pm-vindue">
        {!loading && !failed && mode === 'setup' ? (
          <p className="pm-vindue-lead">Vælg 6 tal. Du skal skrive dem, hver gang du åbner admin.</p>
        ) : null}

        {loading ? (
          <div className="pm-vindue-ghost" role="status" aria-label="Henter" />
        ) : (
          <>
            {failed ? null : <AdminPinField ref={pinFieldRef} label={mode === 'setup' ? 'Ny kode' : '6 tal'} value={pin} onChange={setPin} disabled={busy} autoFocus />}
            {!failed && mode === 'setup' ? (
              <AdminPinField ref={pinConfirmFieldRef} label="Skriv den igen" value={pinConfirm} onChange={setPinConfirm} disabled={busy} autoComplete="off" />
            ) : null}
            {errorText ? (
              <p className="pm-vindue-error" role="alert">
                {errorText}
                {lockUntil ? ` Prøv igen kl. ${clockOf(lockUntil)}.` : ''}
              </p>
            ) : null}
          </>
        )}

        <div className="pm-vindue-actions pm-vindue-actions--row">
          <button type="button" className="pm-knap pm-knap--kant" onClick={() => onCancel?.()} disabled={busy}>
            Annuller
          </button>
          <button type="submit" className="pm-knap" disabled={loading || busy}>
            {failed ? 'Prøv igen' : busy ? 'Tjekker…' : mode === 'setup' ? 'Gem koden' : 'Fortsæt'}
          </button>
        </div>
      </form>
    </AppModal>
  );
}
