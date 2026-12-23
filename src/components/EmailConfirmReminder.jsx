import { useState } from 'react';
import { supabase } from '../lib/supabase';
import { mapAuthErrorMessage } from '../lib/authErrorMessages';
import { emailAwaitingConfirmation } from '../lib/phoneVerification';
import { isValidSignupEmail } from '../lib/validationHelpers';
import '../styles/vindue.css';

const DISMISS_KEY = 'pm_email_confirm_reminder_dismissed_v1';

/**
 * Nye brugere kommer ind i appen lige efter SMS-koden. E-mailen bekræftes senere;
 * denne lille påmindelse står på Hjem og Profil, indtil linket er klikket.
 * Man skriver kun sin e-mail én gang ved oprettelsen, så en tastefejl skal kunne rettes her.
 */
export function EmailConfirmReminder({ user }) {
  const pending = emailAwaitingConfirmation(user);
  const [dismissed, setDismissed] = useState(() => {
    try { return sessionStorage.getItem(DISMISS_KEY) === '1'; } catch { return false; }
  });
  const [status, setStatus] = useState('');
  const [sending, setSending] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [draftError, setDraftError] = useState('');

  // Oprettet kun med telefon: uden en e-mail kan vi ikke sige til, når nogen vil spille.
  const missing = Boolean(user?.id) && !pending && !user.email;

  if ((!pending && !missing) || dismissed) return null;

  const resend = async () => {
    setSending(true);
    setStatus('');
    try {
      const { error } = await supabase.auth.resend({ type: 'email_change', email: pending });
      if (error) throw error;
      setStatus(`Nyt link sendt til ${pending}. Husk at kigge i spam.`);
    } catch (e) {
      setStatus(mapAuthErrorMessage(e?.message, 'forgot'));
    } finally {
      setSending(false);
    }
  };

  const startEdit = () => {
    setDraft(pending);
    setDraftError('');
    setStatus('');
    setEditing(true);
  };

  const saveEmail = async (e) => {
    e.preventDefault();
    const next = draft.trim();
    if (!isValidSignupEmail(next)) {
      setDraftError('Brug en gyldig e-mail med @ og domæne (fx navn@mail.dk).');
      return;
    }
    if (pending && next.toLowerCase() === pending.toLowerCase()) {
      setEditing(false);
      return;
    }
    setSending(true);
    setDraftError('');
    try {
      const { error } = await supabase.auth.updateUser({ email: next });
      if (error) throw error;
      setEditing(false);
      setStatus(missing
        ? `Tak. Vi har sendt et link til ${next}. Klik på det, så er du klar.`
        : `E-mail rettet. Nyt link sendt til ${next}. Husk at kigge i spam.`);
    } catch (err) {
      const raw = String(err?.message || '').toLowerCase();
      setDraftError(
        raw.includes('already') || raw.includes('email_exists')
          ? 'Den e-mail er allerede i brug på en anden konto.'
          : 'Kunne ikke gemme den nye e-mail. Prøv igen om lidt.',
      );
    } finally {
      setSending(false);
    }
  };

  const dismiss = () => {
    setDismissed(true);
    try { sessionStorage.setItem(DISMISS_KEY, '1'); } catch { /* ignore */ }
  };

  return (
    <section className="pm-spoerg" aria-labelledby="pm-email-reminder-title" style={{ margin: '0 0 16px' }}>
      <h2 id="pm-email-reminder-title">{missing ? 'Tilføj din e-mail' : 'Bekræft din e-mail'}</h2>
      <p>
        {missing ? (
          'Så siger vi til, når nogen på dit niveau vil spille, når en spiller inviterer dig, og hvis din kamp bliver aflyst eller ændret. Ellers ser du det først, når du åbner appen.'
        ) : (
          <>
            Vi har sendt et link til <strong>{pending}</strong>. Klik på det, så siger vi
            til, når nogen på dit niveau vil spille, når en spiller inviterer dig, og hvis din kamp bliver aflyst eller ændret.
          </>
        )}
      </p>
      {status ? <p role="status" className="pm-spoerg-status">{status}</p> : null}

      {editing ? (
        <form onSubmit={(e) => { void saveEmail(e); }}>
          <label className="pm-vindue-label" htmlFor="pm-email-reminder-input">{missing ? 'Din e-mail' : 'Din rigtige e-mail'}</label>
          <input
            id="pm-email-reminder-input"
            className="pm-vindue-field"
            type="email"
            autoComplete="email"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            aria-invalid={draftError ? true : undefined}
            aria-describedby={draftError ? 'pm-email-reminder-error' : undefined}
          />
          {draftError ? <p id="pm-email-reminder-error" role="alert" className="pm-vindue-error">{draftError}</p> : null}
          <div className="pm-spoerg-actions">
            <button type="submit" className="pm-knap pm-knap--lille" disabled={sending}>{sending ? 'Gemmer…' : 'Gem og send link'}</button>
            <button type="button" className="pm-knap pm-knap--tekst pm-knap--lille" onClick={() => setEditing(false)}>Fortryd</button>
          </div>
        </form>
      ) : (
        <div className="pm-spoerg-actions">
          {missing ? (
            status ? null : <button type="button" className="pm-knap pm-knap--lille" onClick={startEdit}>Tilføj e-mail</button>
          ) : (
            <>
              <button type="button" className="pm-knap pm-knap--lille" onClick={() => { void resend(); }} disabled={sending}>
                {sending ? 'Sender…' : 'Send linket igen'}
              </button>
              <button type="button" className="pm-knap pm-knap--kant pm-knap--lille" onClick={startEdit}>Forkert e-mail? Ret den</button>
            </>
          )}
          <button type="button" className="pm-knap pm-knap--tekst pm-knap--lille" onClick={dismiss}>{missing && status ? 'Luk' : 'Senere'}</button>
        </div>
      )}
    </section>
  );
}
