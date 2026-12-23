import { useEffect, useState } from 'react';
import { pendingAccountEmail } from '../lib/loginIdentifier.js';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { theme } from '../lib/platformTheme';
import { btnGhost, btnNavy } from '../lib/onboardingStyles';
import { AuthShell } from '../components/AuthShell';
import { useAuth } from '../lib/AuthContext';
import { shouldRequireEmailVerification } from '../lib/phoneVerification';
import { supabase } from '../lib/supabase';
import {
  clearPendingSignupEmail,
  readPendingSignupEmail,
  writePendingSignupEmail,
} from '../lib/signupEmailPending';
import { mapAuthErrorMessage } from '../lib/authErrorMessages';
import { mapUserFacingError } from '../lib/userFacingErrors';

const RESEND_COOLDOWN_MS = 60_000;

export function SignupEmailSentPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const pending = readPendingSignupEmail();
  const stateEmail = typeof location.state?.email === 'string' ? location.state.email.trim() : '';
  const statePhone = typeof location.state?.phone === 'string' ? location.state.phone.trim() : '';
  const authEmail = pendingAccountEmail(user);
  const email = (
    stateEmail
    || pending?.email
    || (user && shouldRequireEmailVerification(user) ? authEmail : '')
  ).trim();
  const phone = statePhone || pending?.phone || '';

  const [resendAtMs, setResendAtMs] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [resendBusy, setResendBusy] = useState(false);
  const [resendInfo, setResendInfo] = useState('');
  const [resendErr, setResendErr] = useState('');

  useEffect(() => {
    if (!email) {
      navigate(user ? '/profil/fuldfoer' : '/opret', { replace: true });
      return;
    }
    writePendingSignupEmail({ email, phone: phone || undefined });
  }, [email, phone, navigate, user]);

  useEffect(() => {
    if (user?.email_confirmed_at) {
      clearPendingSignupEmail();
    }
  }, [user?.email_confirmed_at]);

  useEffect(() => {
    if (resendAtMs <= Date.now()) return undefined;
    const id = window.setInterval(() => setNowMs(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [resendAtMs]);

  if (!email) {
    return null;
  }

  const resendSeconds = Math.max(0, Math.ceil((resendAtMs - nowMs) / 1000));
  const canResend = resendSeconds <= 0 && !resendBusy;

  const handleResend = async () => {
    if (!canResend) return;
    setResendBusy(true);
    setResendErr('');
    setResendInfo('');
    try {
      if (user?.id) {
        const { error } = await supabase.auth.updateUser({ email });
        if (error) {
          const retry = await supabase.auth.resend({ type: 'email_change', email });
          if (retry.error) throw error;
        }
      } else {
        const { error } = await supabase.auth.resend({
          type: 'signup',
          email,
        });
        if (error) throw error;
      }
      setResendAtMs(Date.now() + RESEND_COOLDOWN_MS);
      setNowMs(Date.now());
      setResendInfo('Ny bekræftelsesmail er sendt. Tjek indbakke og spam.');
    } catch (e) {
      const raw = String(e?.message || '');
      const authMapped = mapAuthErrorMessage(raw, 'forgot');
      setResendErr(
        authMapped !== raw
          ? authMapped
          : mapUserFacingError(e, 'Kunne ikke sende e-mail igen. Prøv igen om lidt.'),
      );
    } finally {
      setResendBusy(false);
    }
  };

  return (
    <AuthShell
      title="Tjek din e-mail"
      text={<>Vi har sendt et link til <strong style={{ color: theme.text, overflowWrap: 'anywhere' }}>{email}</strong>. Klik på det for at bekræfte din e-mail.</>}
    >
      <ul className="pm-auth-list">
        <li>Åbn helst linket i samme browser, som du oprettede profilen i.</li>
        <li>Når e-mailen er bekræftet, kan du logge ind.</li>
        <li>Linket virker i 24 timer. Kan du ikke finde mailen, så kig i spam.</li>
      </ul>

      {resendInfo ? <p role="status" className="pm-auth-ok">{resendInfo}</p> : null}
      {resendErr ? <p role="alert" className="pm-auth-fejl">{resendErr}</p> : null}

      <Link to="/login" replace style={{ ...btnNavy, textDecoration: 'none', boxSizing: 'border-box' }}>Gå til log ind</Link>
      <button type="button" onClick={() => void handleResend()} disabled={!canResend} style={{ ...btnGhost, marginTop: 10 }}>
        {resendBusy ? 'Sender…' : canResend ? 'Send mailen igen' : `Send igen om ${resendSeconds} s`}
      </button>
    </AuthShell>
  );
}
