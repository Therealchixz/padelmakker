import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/AuthContext';
import { supabase } from '../lib/supabase';
import { splitDisplayName, oauthAvatarUrl } from '../lib/authOAuth';
import { googlePhotoOrNull } from '../lib/googleLetterPicture';
import { useConfirm } from '../lib/ConfirmDialogProvider';
import { sanitizeText } from '../lib/platformUtils';
import { canAccessDashboard, toPersonNameCase } from '../lib/profileUtils';
import { isPhoneVerificationExempt, fetchPhoneVerificationExemptFromServer } from '../lib/phoneVerification';
import { isValidSignupEmail, isValidSignupPhone, normalizeSignupPhone, PHONE_HELP } from '../lib/validationHelpers';
import { clearPendingPhoneSignup, clearSignupDraft, readPendingPhoneSignup, readSignupDraft, saveSignupDraft, writePendingPhoneSignup } from '../lib/signupDraft';
import { birthDateErrorIn, missingInStep, missingText, nameErrorsIn, signupSteps } from '../lib/signupSteps';
import { checkPasswordBreached, BREACHED_PASSWORD_MESSAGE } from '../lib/passwordBreachCheck';
import { mapAuthErrorMessage, authErrorSuggestsLogin } from '../lib/authErrorMessages';
import { clearSignupEmailTaken, signupEmailTaken } from '../lib/signupEmailPending';
import { mapUserFacingError } from '../lib/userFacingErrors';
import { scrollToFieldById, resolveOnboardingFieldIdFromMissing } from '../lib/formValidationScroll';
import { savePendingAvatar, tagPendingAvatarEmail, clearPendingAvatar, pendingAvatarPreview } from '../lib/avatarUpload';
import { regionForPlace } from '../lib/dawaPlaceSearch';
import { getTurnstileSiteKey, isTurnstileEnabled } from '../lib/turnstileConfig';
import { LEGAL_INFO } from '../lib/legalInfo';
import { leaveForm } from '../lib/useCloseOnBack';
import { OAuthButtons } from '../components/OAuthButtons';
import { PublicLegalFooter } from '../components/PublicLegalFooter';
import { TurnstileWidget } from '../components/TurnstileWidget';
import { OpretTrin, useOpretTrin } from '../components/opret/OpretTrin';
import { LoginTrin, NavnTrin, NiveauTrin, OverblikTrin, StedTrin } from '../components/opret/ProfilTrin';

const EMPTY_FORM = { first_name: "", last_name: "", email: "", phone: "", password: "", levelNumeric: null, style: "", court_side: "", intent_now: "", area: "", city: "", latitude: null, longitude: null, cityLabel: "", availability: [], available_days: [], bio: "", avatar: "🎾", avatarChosen: false, birth_year: "", birth_month: "", birth_day: "" };

/**
 * Opret profil: ét spørgsmål ad gangen i samme ramme som "Opret kamp" (ejeren 25. dec. 2026).
 * Spørgsmålene ligger i ProfilTrin.jsx, og hvad der skal være udfyldt, i signupSteps.js.
 */
export function OnboardingPage() {
  const { signUpWithPhone, signOut, user, profile, profileLoading, updateProfile, refreshProfileQuiet } = useAuth();
  const oauthSession = Boolean(user);
  const [serverPhoneExempt, setServerPhoneExempt] = useState(null);
  const phoneExempt = isPhoneVerificationExempt(user, profile, serverPhoneExempt === true);
  const phoneExemptResolved =
    !oauthSession || serverPhoneExempt !== null || (!profileLoading && profile != null);
  const navigate = useNavigate();
  const location = useLocation();
  const ask = useConfirm();
  const turnstileSiteKey = getTurnstileSiteKey();
  const turnstileEnabled = isTurnstileEnabled();
  /** Var man i gang (siden er hentet forfra, eller nummeret var forkert), begynder man, hvor man slap. */
  const [draft] = useState(() => readSignupDraft(user?.id));
  const [form, setForm] = useState(() => ({ ...EMPTY_FORM, ...draft?.form }));
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const steps = signupSteps({ phoneExempt });
  const missingOn = (name) => missingInStep(name, form, { oauthSession, phoneExempt, acceptedTerms });
  /** Et trin, der mangler noget, vises først. Derfra går man videre til det trin, man var nået til. */
  const reachedRef = useRef(draft?.step || 0);
  const skipDone = (from) => {
    let at = from;
    while (at < reachedRef.current && at < steps.length && missingOn(steps[at - 1]).length === 0) at += 1;
    return at;
  };
  const [begin] = useState(() => {
    // Nummeret var forkert: ret det, og så er man tilbage ved overblikket.
    const onlyLogin = steps.slice(0, -1).every((name) => name === 'login' || missingOn(name).length === 0);
    if (location.state?.wrongPhone && onlyLogin) return { start: steps.indexOf('login') + 1, editing: true };
    return { start: skipDone(1) };
  });
  const trin = useOpretTrin(steps.length, begin);
  const step = steps[Math.min(trin.step, steps.length) - 1];
  /** Ret et tidligere trin, og kom tilbage til overblikket bagefter. */
  const edit = (name) => trin.edit(steps.indexOf(name) + 1);
  /** Siden er hentet forfra: alt er husket undtagen adgangskoden. */
  const [passwordForgotten, setPasswordForgotten] = useState(() => Boolean(draft) && !draft.form.password && draft.step > 2);
  const [submitting, setSubmitting] = useState(false);
  const finishingRef = useRef(false);
  const [captchaToken, setCaptchaToken] = useState("");
  const [captchaResetNonce, setCaptchaResetNonce] = useState(0);
  const [err, setErr]             = useState("");
  const [errSuggestsLogin, setErrSuggestsLogin] = useState(false);
  /** Fejl om e-mail, telefon og adgangskode vises først, når man har forladt feltet — ikke mens man skriver. */
  const [touched, setTouched] = useState({ email: false, phone: false, password: false });
  const touch = (k) => setTouched((t) => (t[k] ? t : { ...t, [k]: true }));
  const [checkingPassword, setCheckingPassword] = useState(false);
  /** Google: nummeret, SMS-koden er sendt til, så et nyt tryk på "Opret profil" ikke sender en til. */
  const smsSentToRef = useRef('');
  /** Det, der mangler, vises først, når man har prøvet at gå videre fra trinnet. */
  const [triedStep, setTriedStep] = useState('');
  /** Adgangskoden er allerede tjekket mod kendte læk ved "Næste" — så spørger vi ikke igen ved oprettelsen. */
  const breachCheckedPasswordRef = useRef(null);
  const [avatarFile, setAvatarFile]         = useState(null);
  const [googlePic, setGooglePic]           = useState(null);
  const [avatarPreviewUrl, setAvatarPreviewUrl] = useState(() => (draft ? pendingAvatarPreview() : null));
  /** Adgangskoden er kendt fra et læk: så står fejlen ved feltet, til den er skiftet. */
  const [breachedPassword, setBreachedPassword] = useState(null);

  // En fejl hører til det trin, den kom på.
  useEffect(() => {
    setErr('');
    setErrSuggestsLogin(false);
  }, [step]);

  // Kladden følger med, mens man udfylder. Annullerer man, er den væk.
  const cancelledRef = useRef(false);
  const reached = trin.editing ? steps.length : Math.max(trin.step, reachedRef.current);
  useEffect(() => {
    if (!cancelledRef.current) saveSignupDraft({ form, step: reached, userId: user?.id });
  }, [form, reached, user?.id]);

  // Kom man tilbage for at rette nummeret, står markøren dér.
  useEffect(() => {
    if (location.state?.wrongPhone) return scrollToFieldById('onb-phone');
    return undefined;
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- kun når siden åbnes

  useEffect(() => {
    if (user?.id) refreshProfileQuiet();
  }, [user?.id, refreshProfileQuiet]);

  useEffect(() => {
    if (!oauthSession || !user?.id) {
      setServerPhoneExempt(false);
      return;
    }
    let cancelled = false;
    void fetchPhoneVerificationExemptFromServer(supabase).then((exempt) => {
      if (!cancelled) setServerPhoneExempt(exempt);
    });
    return () => {
      cancelled = true;
    };
  }, [oauthSession, user?.id]);

  // Udfyld navn og fødselsdato fra DB-profil (fx efter tidligere forsøg eller admin-redigering)
  useEffect(() => {
    if (!profile) return;
    const full = String(profile.full_name || profile.name || '').trim();
    if (!full) return;
    const parts = full.split(/\s+/).filter(Boolean);
    const first = parts[0] || '';
    const last = parts.slice(1).join(' ') || '';
    setForm((f) => ({
      ...f,
      first_name: f.first_name.trim() ? f.first_name : first,
      last_name: f.last_name.trim() ? f.last_name : last,
      birth_year:
        f.birth_year.length === 4
          ? f.birth_year
          : profile.birth_year != null
            ? String(profile.birth_year)
            : f.birth_year,
      birth_month:
        f.birth_month !== ''
          ? f.birth_month
          : profile.birth_month != null
            ? String(profile.birth_month)
            : f.birth_month,
      birth_day:
        f.birth_day !== ''
          ? f.birth_day
          : profile.birth_day != null
            ? String(profile.birth_day)
            : f.birth_day,
    }));
  }, [profile]);

  useEffect(() => {
    if (!user || !profile || !phoneExemptResolved) return;
    if (
      canAccessDashboard(user, profile, {
        phoneExempt: phoneExempt || serverPhoneExempt === true,
      })
    ) {
      leaveForm(() => navigate('/dashboard', { replace: true }));
    }
  }, [user, profile, phoneExempt, phoneExemptResolved, serverPhoneExempt, navigate]);

  useEffect(() => {
    if (!user) { setGooglePic(null); return undefined; }
    const { first, last } = splitDisplayName(user.user_metadata?.full_name || user.user_metadata?.name);
    const email = user.email || '';
    setForm((f) => ({
      ...f,
      first_name: f.first_name || first,
      last_name: f.last_name || last,
      email: f.email || email,
    }));
    let gone = false;
    googlePhotoOrNull(oauthAvatarUrl(user)).then((pic) => { if (!gone) setGooglePic(pic); });
    return () => { gone = true; };
  }, [user]);

  // Billedet fra Google foreslås, når det er et rigtigt billede, og man ikke selv har valgt ét.
  useEffect(() => {
    if (googlePic && !form.avatarChosen && !avatarPreviewUrl && !avatarFile) setAvatarPreviewUrl(googlePic);
  }, [googlePic]); // eslint-disable-line react-hooks/exhaustive-deps -- kun når billedet er hentet

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const birthDateError = birthDateErrorIn(form);
  const loginErrors = {
    phone: touched.phone && form.phone.trim() && !isValidSignupPhone(form.phone) ? PHONE_HELP : '',
    email: touched.email && form.email.trim() && !isValidSignupEmail(form.email) ? 'Tjek din e-mail. Den skal ligne navn@mail.dk.' : '',
    password: form.password && form.password === breachedPassword
      ? BREACHED_PASSWORD_MESSAGE
      : touched.password && form.password && form.password.length < 8 ? 'Adgangskoden skal være mindst 8 tegn.' : '',
  };

  const missing = missingOn(step);
  /** Rød kant om det, der mangler, når man har prøvet at gå videre. */
  const shownMissing = triedStep === step ? missing : [];
  const showMissing = (name) => {
    // Kun på trinnet med felterne: ellers var de røde, allerede mens man skrev i dem første gang.
    if (name === 'login') setTouched({ email: true, phone: true, password: true });
    setTriedStep(name);
    if (name !== step) edit(name);
    scrollToFieldById(resolveOnboardingFieldIdFromMissing(missingOn(name)));
  };

  const next = async () => {
    if (checkingPassword || submitting) return;
    setErr('');
    setErrSuggestsLogin(false);
    if (missing.length > 0) {
      showMissing(step);
      return;
    }
    if (step === 'overblik') {
      if (!oauthSession && turnstileEnabled && !captchaToken) {
        setErr('Bekræft venligst, at du ikke er en robot.');
        scrollToFieldById('onb-captcha');
        return;
      }
      void finish();
      return;
    }
    // Tjek adgangskoden mod kendte læk allerede her, så fejlen står ved feltet — ikke først til sidst.
    if (step === 'login' && !oauthSession && breachCheckedPasswordRef.current !== form.password) {
      setCheckingPassword(true);
      try {
        const breach = await checkPasswordBreached(form.password);
        if (breach.breached) {
          setBreachedPassword(form.password);
          scrollToFieldById('onb-password');
          return;
        }
        breachCheckedPasswordRef.current = form.password;
      } finally {
        setCheckingPassword(false);
      }
    }
    if (step === 'login') setPasswordForgotten(false);
    if (trin.editing) trin.next();
    else trin.goTo(skipDone(trin.step + 1));
    reachedRef.current = 0;
  };

  /** Enter går videre, når trinnet er udfyldt. Ellers lukker den bare tastaturet. */
  const onKeyDown = (e) => {
    const field = e.target;
    // Vinduer og ark har deres egne felter. Byen vælges på listen.
    if (e.key !== 'Enter' || step === 'overblik' || !(field instanceof HTMLInputElement)) return;
    if (!e.currentTarget.contains(field) || field.getAttribute('role') === 'combobox') return;
    e.preventDefault();
    if (missing.length === 0) void next();
    else field.blur();
  };

  const pickPlace = (place) => {
    if (!place) {
      setForm((f) => ({ ...f, city: '', cityLabel: '', latitude: null, longitude: null }));
      return;
    }
    setForm((f) => ({
      ...f,
      city: place.city,
      cityLabel: place.label || place.city,
      latitude: place.latitude,
      longitude: place.longitude,
    }));
    // Byen siger selv, hvilken region det er. Før valgte hver syvende en forkert og fik kampe et andet sted i landet.
    void regionForPlace(place).then((region) => { if (region) set('area', region); }).catch(() => {});
  };

  const pickPhoto = async (file) => {
    set('avatarChosen', true);
    if (avatarPreviewUrl) URL.revokeObjectURL(avatarPreviewUrl);
    setAvatarPreviewUrl(URL.createObjectURL(file));
    setAvatarFile(file);
    await savePendingAvatar(file);
  };
  const pickEmoji = (emoji) => {
    setForm((f) => ({ ...f, avatar: emoji, avatarChosen: true }));
    setAvatarFile(null);
    clearPendingAvatar();
    if (avatarPreviewUrl) URL.revokeObjectURL(avatarPreviewUrl);
    setAvatarPreviewUrl(null);
  };

  const cancelOnboarding = async () => {
    if (submitting) return;

    const hasDraft = Boolean(avatarFile || avatarPreviewUrl) || JSON.stringify(form) !== JSON.stringify(EMPTY_FORM);

    if (hasDraft) {
      const confirmed = await ask({
        message: oauthSession
          ? "Vil du annullere oprettelsen? Dine indtastninger bliver ikke gemt, og du bliver logget ud."
          : "Vil du annullere oprettelsen? Dine indtastninger bliver ikke gemt.",
        confirmLabel: "Ja, annuller",
        cancelLabel: "Bliv her",
        danger: true,
      });
      if (!confirmed) return;
    }

    if (avatarPreviewUrl) {
      URL.revokeObjectURL(avatarPreviewUrl);
      setAvatarPreviewUrl(null);
    }

    setAvatarFile(null);
    clearPendingAvatar();
    cancelledRef.current = true;
    clearSignupDraft();
    clearPendingPhoneSignup();
    setErr("");
    if (oauthSession) {
      // Er man logget ind uden færdig profil, sender forsiden én tilbage hertil igen.
      try {
        await signOut();
      } catch (e) {
        console.warn('annuller oprettelse, log ud:', e?.message || e);
      }
    }
    leaveForm(() => navigate("/"));
  };

  /** Nummeret har en profil i forvejen. Er man inde med Google, skal man ud af den nye konto først. */
  const goToLogin = async () => {
    cancelledRef.current = true;
    clearSignupDraft();
    clearPendingPhoneSignup();
    clearSignupEmailTaken();
    clearPendingAvatar();
    if (oauthSession) {
      try { await signOut(); } catch { /* siden skifter alligevel */ }
    }
    leaveForm(() => navigate('/login'));
  };

  const finish = async () => {
    if (finishingRef.current) return; // et hurtigt dobbelttryk må ikke oprette to gange
    // Mangler der noget på et tidligere trin, så vis dét trin i stedet for en fejl, man ikke kan se årsagen til.
    const incomplete = steps.find((s) => missingOn(s).length > 0);
    if (incomplete) {
      showMissing(incomplete);
      return;
    }

    finishingRef.current = true;
    setSubmitting(true); setErr(""); setErrSuggestsLogin(false);
    /*
      GDPR art. 7 stk. 1: vi skal kunne PAAVISE accepten, ikke bare kraeve
      den. Feltet er sendt med i user_metadata, hvor en database-trigger
      skriver det til consent_log. Browseren skriver ikke selv til loggen -
      saa kunne kontoen aendre sin egen historik.
    */
    const consentMeta = {
      terms_accepted_at: new Date().toISOString(),
      terms_version: LEGAL_INFO.lastUpdated,
      terms_source: oauthSession ? 'opret-google' : 'opret',
    };
    try {
      const normalizedPhone = phoneExempt ? '' : normalizeSignupPhone(form.phone);
      const displayName = toPersonNameCase(`${form.first_name.trim()} ${form.last_name.trim()}`);
      const levelNum = Number(form.levelNumeric);
      // Google-billedet bruges kun, hvis det stadig er det, der vises.
      const keepsGooglePic = Boolean(googlePic) && avatarPreviewUrl === googlePic;
      const profilePayload = {
        full_name: sanitizeText(displayName),
        name: sanitizeText(displayName),
        level: levelNum,
        play_style: form.style,
        court_side: form.court_side || null,
        intent_now: form.intent_now || null,
        area: form.area,
        city: form.city.trim(),
        latitude: Number(form.latitude),
        longitude: Number(form.longitude),
        availability: form.availability,
        available_days: form.available_days,
        bio: sanitizeText(form.bio),
        avatar: avatarFile ? "🎾" : (keepsGooglePic ? googlePic : form.avatar),
        birth_year: parseInt(form.birth_year, 10) || null,
        birth_month: form.birth_month ? parseInt(form.birth_month, 10) : null,
        birth_day: form.birth_day ? parseInt(form.birth_day, 10) : null,
      };

      if (oauthSession) {
        // Accepten gemmes først. Er telefonnummeret optaget, fejler det sidste kald, og så
        // stod profilen i databasen uden bevis for, at vilkårene var accepteret.
        const { error: consentErr } = await supabase.auth.updateUser({ data: consentMeta });
        if (consentErr) throw consentErr;
        if (avatarFile) {
          await savePendingAvatar(avatarFile);
          tagPendingAvatarEmail(user?.email);
        }
        if (phoneExempt) {
          await updateProfile(profilePayload);
          const { error: metaErr } = await supabase.auth.updateUser({
            data: {
              ...profilePayload,
              ...consentMeta,
              onboarding_completed: true,
              onboarding_applied_to_profile: true,
              phone_verification_required: false,
            },
          });
          if (metaErr) throw metaErr;
          if (avatarPreviewUrl && avatarPreviewUrl.startsWith('blob:')) URL.revokeObjectURL(avatarPreviewUrl);
          cancelledRef.current = true;
          clearSignupDraft();
          leaveForm(() => navigate('/dashboard', { replace: true }));
          return;
        }
        // Nummeret først: er det optaget, skal man blive her og se hvorfor. Før var profilen allerede
        // gemt, og så landede man på "Bekræft dit telefonnummer" uden besked.
        if (smsSentToRef.current !== normalizedPhone) {
          const { error: phoneErr } = await supabase.auth.updateUser({
            phone: normalizedPhone,
            data: {
              ...profilePayload,
              ...consentMeta,
              onboarding_completed: true,
              onboarding_applied_to_profile: true,
              signup_phone: normalizedPhone,
              phone_verification_required: true,
            },
          });
          if (phoneErr) throw phoneErr;
          smsSentToRef.current = normalizedPhone;
        }
        writePendingPhoneSignup({ phone: normalizedPhone, email: user?.email || '' });
        await updateProfile(profilePayload);
        if (avatarPreviewUrl && avatarPreviewUrl.startsWith('blob:')) URL.revokeObjectURL(avatarPreviewUrl);
        leaveForm(() => navigate('/opret/bekraeft-telefon', { replace: true }));
        return;
      }

      const answers = { ...profilePayload, ...consentMeta, onboarding_completed: true };
      const email = form.email.trim();
      // Koden er allerede sendt til nummeret, og man var tilbage for at rette noget: svarene gemmes,
      // når koden er skrevet. En ny SMS inden for et minut ville blive afvist.
      const waiting = readPendingPhoneSignup();
      const alreadySent = waiting?.phone === normalizedPhone;

      // Kun de første fem tegn af kodeordets tjeksum sendes; fejler åbent.
      // Normalt allerede tjekket ved "Næste" under "Hvordan vil du logge ind?".
      if (breachCheckedPasswordRef.current !== form.password) {
        const breach = await checkPasswordBreached(form.password);
        if (breach.breached) {
          setBreachedPassword(form.password);
          edit('login');
          return;
        }
        breachCheckedPasswordRef.current = form.password;
      }
      if (avatarFile) {
        await savePendingAvatar(avatarFile);
      }
      tagPendingAvatarEmail(email);
      if (alreadySent) {
        writePendingPhoneSignup({ phone: normalizedPhone, email, answers, sentAt: waiting.sentAt });
      } else {
        const { answersToSave } = await signUpWithPhone(normalizedPhone, form.password, email, answers, turnstileEnabled ? captchaToken : '');
        writePendingPhoneSignup({ phone: normalizedPhone, email, answers: answersToSave });
      }
      if (avatarPreviewUrl) URL.revokeObjectURL(avatarPreviewUrl);
      leaveForm(() => navigate('/opret/bekraeft-telefon', { replace: true }));
    } catch (e) {
      const raw = String(e?.message || '');
      const authMapped = mapAuthErrorMessage(raw, 'signup');
      setErrSuggestsLogin(authErrorSuggestsLogin(raw));
      setErr(
        authMapped !== raw
          ? authMapped
          : mapUserFacingError(e, 'Kunne ikke oprette profil. Prøv igen.')
      );
      if (turnstileEnabled) setCaptchaResetNonce((n) => n + 1);
    } finally {
      finishingRef.current = false;
      setSubmitting(false);
    }
  };

  const sidst = missing.filter((m) => m === 'side på banen' || m === 'spillestil');
  const [title, sub] = {
    navn: ['Hvad hedder du?', phoneExempt ? 'Fire korte spørgsmål, så er du inde.' : 'Fem korte spørgsmål og en SMS-kode.'],
    login: oauthSession
      ? ['Hvad er dit telefonnummer?', 'Du får en kode på SMS til sidst.']
      : ['Hvordan vil du logge ind?', passwordForgotten
        ? 'Resten er husket. Skriv din adgangskode igen.'
        : 'Du får en kode på SMS til sidst.'],
    niveau: ['Hvor godt spiller du?', 'Er du i tvivl mellem to, så tag det laveste.'],
    sted: ['Hvor og hvornår spiller du?', 'Så finder vi kampe og makkere tæt på dig.'],
    overblik: ['Sådan ser de andre dig', sidst.length > 0 ? `Vælg ${sidst.join(' og ')}, så er du klar.` : 'Tryk på en linje for at rette den.'],
  }[step];

  /** Felter med deres egen fejl skal ikke også nævnes over knappen. */
  const nameErrors = nameErrorsIn(form);
  const ownError = {
    // Er det ene navn tomt, står det over knappen, også når det andet er forkert.
    'fornavn og efternavn': form.first_name.trim() && form.last_name.trim() ? nameErrors.first || nameErrors.last : '',
    'gyldig fødselsdato': birthDateError,
    'gyldigt telefonnummer': loginErrors.phone,
    'gyldig e-mail': loginErrors.email,
    'adgangskode på mindst 8 tegn': loginErrors.password,
  };
  const error = err ? (
    <>
      {err}
      {errSuggestsLogin ? <>{' '}<button type="button" className="pm-auth-link" onClick={() => { void goToLogin(); }}>Log ind</button></> : null}
    </>
  ) : missingText(shownMissing.filter((m) => !ownError[m])) || (shownMissing.length > 0 ? 'Ret det, der er rødt.' : '');

  return (
    <main className="pm-root pm-brand pm-opret" onKeyDown={onKeyDown}>
      <OpretTrin
        name="Opret profil"
        trin={trin}
        title={title}
        sub={sub}
        finish="Opret profil"
        busy={submitting ? 'Opretter…' : checkingPassword ? 'Tjekker…' : ''}
        error={error}
        scrollOnError={false}
        onClose={() => { void cancelOnboarding(); }}
        onNext={() => { void next(); }}
      >
        {step === 'navn' ? (
          <>
            <NavnTrin form={form} set={set} missing={shownMissing} birthDateError={birthDateError}>
              {oauthSession ? (
                <div className="pm-trin-card pm-opret-konto">
                  {signupEmailTaken() ? (
                    <>
                      <strong>{user?.email}</strong> bruges allerede på en anden profil. Har du oprettet dig med dit telefonnummer, så log ind med det i stedet.
                      <button type="button" className="pm-auth-link" onClick={() => { void goToLogin(); }}>Log ind på min profil</button>
                    </>
                  ) : <>Du er logget ind med <strong>{user?.email || 'din konto'}</strong>.</>}
                </div>
              ) : (
                <OAuthButtons redirectPath="/opret" disabled={submitting} onError={setErr} style={{ marginBottom: 0 }} />
              )}
            </NavnTrin>
            {oauthSession ? null : (
              <p className="pm-opret-links">
                Har du allerede en profil?
                <Link to="/login" className="pm-auth-link">Log ind</Link>
              </p>
            )}
            <PublicLegalFooter />
          </>
        ) : null}
        {step === 'login' ? <LoginTrin form={form} set={set} missing={shownMissing} errors={loginErrors} touch={touch} onlyPhone={oauthSession} /> : null}
        {step === 'niveau' ? <NiveauTrin level={form.levelNumeric} onPick={(level) => set('levelNumeric', level)} /> : null}
        {step === 'sted' ? <StedTrin form={form} set={set} missing={shownMissing} onPlace={pickPlace} /> : null}
        {step === 'overblik' ? (
          <OverblikTrin
            form={form}
            set={set}
            missing={shownMissing}
            edit={edit}
            previewUrl={avatarPreviewUrl}
            onFile={(file) => { void pickPhoto(file); }}
            onEmoji={pickEmoji}
            acceptedTerms={acceptedTerms}
            onTerms={setAcceptedTerms}
          >
            {turnstileEnabled && !oauthSession ? (
              <div id="onb-captcha" className="pm-trin-card pm-opret-konto">
                Bekræft, at du ikke er en robot
                <TurnstileWidget siteKey={turnstileSiteKey} onTokenChange={setCaptchaToken} resetNonce={captchaResetNonce} />
              </div>
            ) : null}
          </OverblikTrin>
        ) : null}
      </OpretTrin>
    </main>
  );
}
