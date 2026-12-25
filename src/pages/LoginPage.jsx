import { useState, useEffect } from 'react';
import { ChevronLeft, Eye, EyeOff } from 'lucide-react';
import { useDarkMode } from '../lib/useDarkMode';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../lib/AuthContext';
import { supabase } from '../lib/supabase';
import { font, theme } from '../lib/platformTheme';
import { obInput, obLabel, btnNavy, circleBtn, screenHeading, screenSub } from '../lib/onboardingStyles';
import { isPhoneNotConfirmed, mapAuthErrorMessage } from '../lib/authErrorMessages';
import { loginCredentialsFromIdentifier } from '../lib/loginIdentifier';
import { PublicLegalFooter } from '../components/PublicLegalFooter';
import { TurnstileWidget } from '../components/TurnstileWidget';
import { OAuthButtons, AuthDivider } from '../components/OAuthButtons';
import { getTurnstileSiteKey, isTurnstileEnabled } from '../lib/turnstileConfig';
import { readAuthReturnFromSearch, authReturnSignupUrl, sanitizeAuthReturnPath } from '../lib/authReturnPath';
import { scrollToFieldById } from '../lib/formValidationScroll';
import { useCloseOnBack } from '../lib/useCloseOnBack';

export function LoginPage() {
  const { signIn } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const next = new URLSearchParams(location.search).get('next');
  const signupUrl = authReturnSignupUrl(next);
  const returnsToPage = Boolean(sanitizeAuthReturnPath(next));
  useEffect(() => {
    readAuthReturnFromSearch(location.search);
  }, [location.search]);
  const turnstileSiteKey = getTurnstileSiteKey();
  const turnstileEnabled = isTurnstileEnabled();
  const [email, setEmail]         = useState("");
  const [password, setPassword]   = useState("");
  // Samme moerke logo som forsiden og dashboardet bruger. Uden dette staar
  // det moerkeblaa logo paa moerkeblaa baggrund og forsvinder naesten.
  const [dark] = useDarkMode();
  const [captchaToken, setCaptchaToken] = useState("");
  const [captchaResetNonce, setCaptchaResetNonce] = useState(0);
  const [err, setErr]             = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [forgotMode, setForgotMode] = useState(false);
  const [forgotSent, setForgotSent] = useState(false);
  const closeForgot = () => { setForgotMode(false); setForgotSent(false); setErr(""); };
  useCloseOnBack(forgotMode, closeForgot, 'page');

  const handleLogin = async () => {
    if (!email.trim() || !password.trim()) {
      setErr("Indtast e-mail eller telefonnummer og adgangskode");
      scrollToFieldById(!email.trim() ? 'login-email' : 'login-password');
      return;
    }
    if (turnstileEnabled && !captchaToken) {
      setErr("Bekræft venligst, at du ikke er en robot.");
      scrollToFieldById('login-captcha');
      return;
    }
    setSubmitting(true); setErr("");
    try {
      await signIn(email.trim(), password, turnstileEnabled ? captchaToken : "");
    } catch (e) {
      // Oprettelsen blev afbrudt før SMS-koden: send dem videre til at få en ny. Før stod der
      // "Phone not confirmed", og så kunne man ikke komme ind.
      if (isPhoneNotConfirmed(e)) {
        const phone = loginCredentialsFromIdentifier(email, password)?.phone;
        if (phone) {
          navigate('/opret/bekraeft-telefon', { state: { prefillPhone: phone } });
          return;
        }
      }
      setErr(mapAuthErrorMessage(e?.message, 'login'));
      if (turnstileEnabled) setCaptchaResetNonce((n) => n + 1);
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotPassword = async () => {
    if (!email.trim() || !email.includes("@")) {
      // Telefonnummer i feltet: nulstilling sker via e-mail, så sig det tydeligt.
      setErr(/\d{8}/.test(email.replace(/\s/g, ""))
        ? "Nulstilling sker via e-mail. Har du kun oprettet dig med telefonnummer, så skriv til kontakt@padelmakker.dk, så hjælper vi."
        : "Indtast din e-mail først.");
      scrollToFieldById('forgot-email');
      return;
    }
    if (turnstileEnabled && !captchaToken) {
      setErr("Bekræft venligst, at du ikke er en robot.");
      scrollToFieldById('forgot-captcha');
      return;
    }
    setSubmitting(true); setErr("");
    try {
      const payload = {
        redirectTo: window.location.origin,
      };
      if (turnstileEnabled && captchaToken) payload.captchaToken = captchaToken;
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), payload);
      if (error) throw error;
      setForgotSent(true);
      if (turnstileEnabled) setCaptchaResetNonce((n) => n + 1);
    } catch (e) {
      setErr(mapAuthErrorMessage(e?.message, 'forgot'));
      if (turnstileEnabled) setCaptchaResetNonce((n) => n + 1);
    } finally { setSubmitting(false); }
  };

  if (forgotMode) {
    return (
      <main className="pm-root pm-brand" style={{ fontFamily: font, background: theme.bg, minHeight: "100dvh", color: theme.text, paddingBottom: "max(96px, env(safe-area-inset-bottom))" }}>
        <div className="pm-auth-narrow">
          <button type="button" onClick={closeForgot} aria-label="Tilbage til log ind" style={{ ...circleBtn, marginBottom: "28px" }}><ChevronLeft size={22} aria-hidden="true" /></button>
          <h1 style={{ ...screenHeading, margin: "0 0 8px" }}>Glemt adgangskode</h1>
          {forgotSent ? (
            <>
              {/* Neutral ordlyd: resetPasswordForEmail fejler ikke for ukendte adresser, sa
                  "Mail sendt!" pastod noget der ikke altid var sandt. */}
              <p role="status" className="pm-auth-ok">Tjek din mail</p>
              <p className="pm-auth-note" style={{ marginTop: 0 }}>Hvis der findes en konto med <strong>{email}</strong>, har vi sendt et link til at vælge en ny adgangskode. Husk at kigge i spam.</p>
            </>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleForgotPassword();
              }}
            >
              <p style={{ ...screenSub, marginTop: 0, marginBottom: "24px" }}>Skriv din e-mail, så sender vi et link, hvor du kan vælge en ny adgangskode.</p>
              <label htmlFor="forgot-email" style={obLabel}>E-mail</label>
              <input id="forgot-email" type="email" inputMode="email" autoComplete="email" value={email} onChange={e => { setEmail(e.target.value); setErr(""); }} placeholder="navn@mail.dk" style={{ ...obInput, marginBottom: "16px" }} />
              {turnstileEnabled && (
                <div id="forgot-captcha" style={{ marginBottom: "14px" }}>
                  <TurnstileWidget
                    siteKey={turnstileSiteKey}
                    onTokenChange={setCaptchaToken}
                    resetNonce={captchaResetNonce}
                  />
                </div>
              )}
              <div role="alert">{err && <p style={{ color: theme.red, fontSize: "14px", fontWeight: 600, marginBottom: "14px", lineHeight: 1.45 }}>{err}</p>}</div>
              <button type="submit" disabled={submitting} style={{ ...btnNavy, opacity: submitting ? 0.55 : 1 }}>
                {submitting ? "Sender…" : "Send nulstillingslink"}
              </button>
            </form>
          )}
          <PublicLegalFooter />
        </div>
      </main>
    );
  }

  return (
    <main className="pm-root pm-brand" style={{ fontFamily: font, background: theme.bg, minHeight: "100dvh", color: theme.text, paddingBottom: "max(96px, env(safe-area-inset-bottom))" }}>
      <div className="pm-auth-narrow">
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "28px" }}>
          <button type="button" onClick={() => navigate("/")} aria-label="Tilbage til forsiden" style={circleBtn}><ChevronLeft size={22} aria-hidden="true" /></button>
          <picture>
            <source srcSet={dark ? "/logo-brand-dark-nav.webp" : "/logo-brand-nav.webp"} type="image/webp" />
            <img src={dark ? "/logo-brand-dark.png" : "/logo-brand.png"} alt="PadelMakker" style={{ height: "32px", display: "block" }} />
          </picture>
        </div>
        <div style={{ marginBottom: "24px" }}>
          <h1 style={{ ...screenHeading, margin: 0 }}>Velkommen tilbage</h1>
          <p style={{ ...screenSub, marginBottom: 0 }}>{returnsToPage ? 'Log ind, så åbner vi siden for dig.' : 'Log ind for at finde din næste kamp.'}</p>
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleLogin();
          }}
        >
          <label htmlFor="login-email" style={obLabel}>E-mail eller telefonnummer</label>
          <input id="login-email" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={email} onChange={e => { setEmail(e.target.value); setErr(""); }} placeholder="navn@mail.dk eller 20112233" style={{ ...obInput, marginBottom: "16px" }} />
          <label htmlFor="login-password" style={obLabel}>Adgangskode</label>
          <div style={{ position: "relative", marginBottom: "6px" }}>
            <input id="login-password" autoComplete="current-password" autoCapitalize="none" value={password} onChange={e => { setPassword(e.target.value); setErr(""); }} placeholder="Din adgangskode" type={showPassword ? "text" : "password"} style={{ ...obInput, paddingRight: "52px" }} />
            <button type="button" className="pm-auth-vis" onClick={() => setShowPassword((v) => !v)} aria-label={showPassword ? "Skjul adgangskode" : "Vis adgangskode"} aria-pressed={showPassword}>
              {showPassword ? <EyeOff size={18} aria-hidden /> : <Eye size={18} aria-hidden />}
            </button>
          </div>
          <div style={{ textAlign: "right", marginBottom: "16px" }}>
            <button type="button" onClick={() => setForgotMode(true)} style={{ background: "none", border: "none", padding: "11px 6px", margin: "-11px -6px", color: theme.accent, fontSize: "14px", fontWeight: 600, cursor: "pointer", fontFamily: font, minHeight: "44px" }}>
              Glemt adgangskode?
            </button>
          </div>
          {turnstileEnabled && (
            <div id="login-captcha" style={{ marginBottom: "14px" }}>
              <TurnstileWidget
                siteKey={turnstileSiteKey}
                onTokenChange={setCaptchaToken}
                resetNonce={captchaResetNonce}
              />
            </div>
          )}
          <div role="alert">{err && <p style={{ color: theme.red, fontSize: "14px", fontWeight: 600, marginBottom: "14px", lineHeight: 1.45 }}>{err}</p>}</div>
          <button type="submit" disabled={submitting} style={{ ...btnNavy, opacity: submitting ? 0.55 : 1 }}>
            {submitting ? "Logger ind…" : "Log ind"}
          </button>
        </form>
        <AuthDivider />
        <OAuthButtons redirectPath="/login" disabled={submitting} onError={setErr} />
        <p style={{ textAlign: "center", marginTop: "20px", fontSize: "15px", color: theme.textMid }}>
          Ny her?{" "}
          <Link to={signupUrl} style={{ color: theme.accent, fontWeight: 600, textDecoration: "none", display: "inline-flex", alignItems: "center", minHeight: "44px", padding: "0 4px" }}>
            Opret en profil
          </Link>
        </p>
        <PublicLegalFooter />
      </div>
    </main>
  );
}
