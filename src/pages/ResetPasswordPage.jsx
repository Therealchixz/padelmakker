import { useState } from 'react';
import { supabase } from '../lib/supabase';
import { mapAuthErrorMessage } from '../lib/authErrorMessages';
import { theme } from '../lib/platformTheme';
import { btnNavy, obInput, obLabel } from '../lib/onboardingStyles';
import { scrollToFieldById } from '../lib/formValidationScroll';
import { checkPasswordBreached, BREACHED_PASSWORD_MESSAGE } from '../lib/passwordBreachCheck';
import { AuthShell } from '../components/AuthShell';

export function ResetPasswordPage({ onDone }) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [err, setErr] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleReset = async () => {
    if (!password || password.length < 8) {
      setErr("Adgangskode skal være mindst 8 tegn");
      scrollToFieldById('reset-password');
      return;
    }
    if (password !== confirm) {
      setErr("Adgangskoderne matcher ikke");
      scrollToFieldById('reset-confirm');
      return;
    }
    setSubmitting(true); setErr("");
    try {
      // Kun de første fem tegn af kodeordets tjeksum sendes; fejler åbent.
      const breach = await checkPasswordBreached(password);
      if (breach.breached) {
        setErr(BREACHED_PASSWORD_MESSAGE);
        scrollToFieldById('reset-password');
        return;
      }
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
      onDone();
    } catch (e) {
      setErr(mapAuthErrorMessage(e?.message, 'reset'));
    } finally { setSubmitting(false); }
  };

  return (
    <AuthShell title="Ny adgangskode" text="Vælg din nye adgangskode.">
      <form onSubmit={(e) => { e.preventDefault(); void handleReset(); }}>
        <label htmlFor="reset-password" style={obLabel}>Ny adgangskode</label>
        <input id="reset-password" autoComplete="new-password" value={password} onChange={e => { setPassword(e.target.value); setErr(""); }} placeholder="Mindst 8 tegn" type="password" style={{ ...obInput, marginBottom: "16px" }} />
        <label htmlFor="reset-confirm" style={obLabel}>Gentag adgangskode</label>
        <input id="reset-confirm" autoComplete="new-password" value={confirm} onChange={e => { setConfirm(e.target.value); setErr(""); }} type="password" style={{ ...obInput, marginBottom: "20px" }} />
        <div role="alert">{err && <p style={{ color: theme.red, fontSize: "14px", fontWeight: 600, margin: "0 0 14px", lineHeight: 1.45 }}>{err}</p>}</div>
        <button type="submit" disabled={submitting} style={{ ...btnNavy, opacity: submitting ? 0.55 : 1 }}>
          {submitting ? "Gemmer…" : "Gem ny adgangskode"}
        </button>
      </form>
    </AuthShell>
  );
}
