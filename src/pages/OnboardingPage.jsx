import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/AuthContext';
import { supabase } from '../lib/supabase';
import { splitDisplayName, oauthAvatarUrl } from '../lib/authOAuth';
import { OAuthButtons, AuthDivider } from '../components/OAuthButtons';
import { useConfirm } from '../lib/ConfirmDialogProvider';
import { font, theme } from '../lib/platformTheme';
import {
  obInput,
  obLabel,
  btnNavy,
  chipStyle,
  insetCard,
  whiteCard,
  circleBtn,
  topbarTitle,
  stepDot,
  screenHeading,
  screenSub,
  fieldHint,
} from '../lib/onboardingStyles';
import { PublicLegalFooter } from '../components/PublicLegalFooter';
import { REGIONS, AVAILABILITY, DAYS_OF_WEEK, PLAY_STYLES, COURT_SIDES, availabilityLabel } from '../lib/platformConstants';
import { SIGNUP_INTENTS } from '../lib/signupIntents.js';
import { LevelQuiz } from '../components/LevelQuiz';
import { formatPlaytomicLevel } from '../lib/padelLevelUtils';
import { PlaytomicLevelPicker } from '../components/PlaytomicLevelPicker';
import { sanitizeText } from '../lib/platformUtils';
import { validateFirstLastName, canAccessDashboard, isValidProfileRegion, toPersonNameCase } from '../lib/profileUtils';
import { isPhoneVerificationExempt, fetchPhoneVerificationExemptFromServer } from '../lib/phoneVerification';
import { isValidSignupEmail, isValidSignupPhone, normalizePhoneToE164 } from '../lib/validationHelpers';
import { checkPasswordBreached, BREACHED_PASSWORD_MESSAGE } from '../lib/passwordBreachCheck';
import { mapAuthErrorMessage, authErrorSuggestsLogin } from '../lib/authErrorMessages';
import { mapUserFacingError } from '../lib/userFacingErrors';
import {
  scrollFormFieldIntoView,
  scrollOnboardingValidationError,
  resolveOnboardingFieldIdFromMissing,
} from '../lib/formValidationScroll';

import { savePendingAvatar, tagPendingAvatarEmail, clearPendingAvatar } from '../lib/avatarUpload';
import { birthDateProblem } from '../lib/birthDate';

import { AvatarCircle } from '../components/AvatarCircle';
import { AvatarPicker } from '../components/AvatarPicker';
import { TurnstileWidget } from '../components/TurnstileWidget';
import { CityPlaceSearchField } from '../components/CityPlaceSearchField';
import { isValidCityPlace } from '../lib/dawaPlaceSearch';
import { getTurnstileSiteKey, isTurnstileEnabled } from '../lib/turnstileConfig';
import { LEGAL_INFO } from '../lib/legalInfo';
import { leaveForm, useStepsOnBack } from '../lib/useCloseOnBack';
import { ArrowRight, ChevronLeft, Check, ShieldCheck, Eye, EyeOff } from 'lucide-react';

/**
 * Niveau-kort — klik sætter levelNumeric. Følger Dansk Padel Forbunds skala
 * ("Find/kend dit padelniveau"), som ejeren sendte 24. sep. 2026: 3,0 er
 * 3. division/DPF50, og 4,0 er allerede 1. division/DPF200. Teksten beskriver
 * først, hvad man kan på banen: de fleste har aldrig spillet turnering.
 */
const LEVEL_CARDS = [
  { num: '1,0', value: 1, title: 'Begynder', desc: 'Ny til padel. Du øver dig i at ramme bolden og kende reglerne.' },
  { num: '2,0', value: 2, title: 'Let øvet', desc: 'Du får dueller i gang og kan sende bolden tilbage. Glasset driller stadig.' },
  { num: '3,0', value: 3, title: 'Øvet', desc: 'Du bruger glasset, lobber og går til nettet. I turnering: 3. division eller DPF50.' },
  { num: '4,0', value: 4, title: 'Meget øvet', desc: 'Du styrer tempo og retning og afgør pointene ved nettet. I turnering: 1. division eller DPF200.' },
  { num: '5,0+', value: 5, title: 'Elite', desc: 'Du spiller med de bedste i landet: elitedivision, DPF1000 eller landshold.' },
];

export function OnboardingPage() {
  const { signUpWithPhone, signOut, user, profile, profileLoading, updateProfile, refreshProfileQuiet } = useAuth();
  const oauthSession = Boolean(user);
  const [serverPhoneExempt, setServerPhoneExempt] = useState(null);
  const phoneExempt = isPhoneVerificationExempt(user, profile, serverPhoneExempt === true);
  const phoneExemptResolved =
    !oauthSession || serverPhoneExempt !== null || (!profileLoading && profile != null);
  const navigate = useNavigate();
  const ask = useConfirm();
  const onboardingTopRef = useRef(null);
  const turnstileSiteKey = getTurnstileSiteKey();
  const turnstileEnabled = isTurnstileEnabled();
  const [step, setStep]           = useState(0);
  // Telefonens tilbage går ét trin tilbage. Før forlod den oprettelsen, og alt var væk.
  useStepsOnBack(step, (n) => { setErr(''); setStep(n); }, 0);
  const [submitting, setSubmitting] = useState(false);
  const [captchaToken, setCaptchaToken] = useState("");
  const [captchaResetNonce, setCaptchaResetNonce] = useState(0);
  const [err, setErr]             = useState("");
  const [errSuggestsLogin, setErrSuggestsLogin] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [showFineTune, setShowFineTune] = useState(false);
  const [showLevelQuiz, setShowLevelQuiz] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  /** Fejl om e-mail, telefon og adgangskode vises først, når man har forladt feltet — ikke mens man skriver. */
  const [touched, setTouched] = useState({ email: false, phone: false, password: false });
  const touch = (k) => setTouched((t) => (t[k] ? t : { ...t, [k]: true }));
  const [checkingPassword, setCheckingPassword] = useState(false);
  /** "Mangler før du kan fortsætte" vises først, når man har prøvet at gå videre fra trinnet. */
  const [triedContinueStep, setTriedContinueStep] = useState(-1);
  /** Adgangskoden er allerede tjekket mod kendte læk ved "Fortsæt" — så spørger vi ikke igen ved oprettelsen. */
  const breachCheckedPasswordRef = useRef(null);
  const [form, setForm]           = useState({ first_name: "", last_name: "", email: "", phone: "", password: "", levelNumeric: null, style: "", court_side: "", intent_now: "", area: "", city: "", latitude: null, longitude: null, cityLabel: "", availability: [], available_days: [], bio: "", avatar: "🎾", birth_year: "", birth_month: "", birth_day: "" });
  const [avatarFile, setAvatarFile]         = useState(null);
  const [avatarPreviewUrl, setAvatarPreviewUrl] = useState(null);
  /** Har brugeren selv valgt billede eller ikon? Så må Google-billedet ikke komme igen. */
  const avatarChosenRef = useRef(false);
  /** Undgå gentaget auto-spring fra trin 1 → 0 → 1 når brugeren går tilbage. */
  const didAutoSkipAccountStepRef = useRef(false);

  useEffect(() => {
    onboardingTopRef.current?.scrollIntoView({ block: "start", behavior: "auto" });
  }, [step]);

  useEffect(() => {
    if (user?.id) refreshProfileQuiet();
  }, [user?.id, refreshProfileQuiet]);

  useEffect(() => {
    didAutoSkipAccountStepRef.current = false;
  }, [user?.id]);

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
    if (!user) return;
    const { first, last } = splitDisplayName(user.user_metadata?.full_name || user.user_metadata?.name);
    const email = user.email || '';
    setForm((f) => ({
      ...f,
      first_name: f.first_name || first,
      last_name: f.last_name || last,
      email: f.email || email,
    }));
    const pic = oauthAvatarUrl(user);
    if (pic && !avatarChosenRef.current && !avatarPreviewUrl && !avatarFile) {
      setAvatarPreviewUrl(pic);
    }
  }, [user]); // eslint-disable-line react-hooks/exhaustive-deps -- prefill once per OAuth session

  const set        = (k, v) => setForm(f => ({ ...f, [k]: v }));
  const toggleAvail = (a) => setForm(f => ({ ...f, availability: f.availability.includes(a) ? f.availability.filter(x => x !== a) : [...f.availability, a] }));
  const toggleDay   = (d) => setForm(f => ({ ...f, available_days: f.available_days.includes(d) ? f.available_days.filter(x => x !== d) : [...f.available_days, d] }));
  const passwordTooShort =
    touched.password && form.password.length > 0 && form.password.length < 8;

  const emailTouchedInvalid =
    touched.email && form.email.trim().length > 0 && !isValidSignupEmail(form.email);
  const phoneTouchedInvalid =
    touched.phone && form.phone.trim().length > 0 && !isValidSignupPhone(form.phone);

  const birthDateFilled = form.birth_year.length === 4 && form.birth_month !== "" && form.birth_day !== "";
  const birthDateError = birthDateFilled
    ? birthDateProblem({ year: form.birth_year, month: form.birth_month, day: form.birth_day })
    : "";

  const missingStepRequirements = (targetStep = step) => {
    const missing = [];

    if (targetStep === 0) {
      if (!validateFirstLastName(form.first_name, form.last_name).valid) missing.push("fornavn og efternavn");
      if (!oauthSession) {
        if (!isValidSignupEmail(form.email)) missing.push("gyldig email");
        if (form.password.length < 8) missing.push("adgangskode på mindst 8 tegn");
      }
      if (
        phoneExemptResolved &&
        !phoneExempt &&
        (!isValidSignupPhone(form.phone) || !normalizePhoneToE164(form.phone))
      ) {
        missing.push("gyldigt telefonnummer");
      }
      if (!birthDateFilled || birthDateError) missing.push("fødselsdato");
    }

    if (targetStep === 1) {
      if (form.levelNumeric == null || !Number.isFinite(Number(form.levelNumeric))) missing.push("niveau");
      if (!form.style) missing.push("spillestil");
      if (!form.court_side) missing.push("side på banen");
    }

    if (targetStep === 2) {
      if (!isValidProfileRegion(form.area)) missing.push("region");
      if (!isValidCityPlace(form)) missing.push("by");
      // Tilgængelighed er valgfri ved onboarding — kan altid sættes/ændres på profilen
    }

    if (targetStep === 3 && !acceptedTerms) {
      missing.push("accept af vilkår og privatlivspolitik");
    }

    return missing;
  };

  const canNext = () => {
    if (step < 3) return missingStepRequirements(step).length === 0;
    return true;
  };
  const missingRequirements = missingStepRequirements();
  const missingRequirementsRef = useRef(null);

  const scrollToMissingOnStep = () => {
    const fieldId = resolveOnboardingFieldIdFromMissing(missingStepRequirements(step));
    if (fieldId) {
      scrollOnboardingValidationError(null, missingStepRequirements(step));
      return;
    }
    scrollFormFieldIntoView(missingRequirementsRef.current, { block: 'center' });
  };

  const handleContinue = async () => {
    if (!canNext()) {
      setTouched({ email: true, phone: true, password: true });
      setTriedContinueStep(step);
      scrollToMissingOnStep();
      return;
    }
    setErr('');
    // Tjek adgangskoden mod kendte læk allerede her, så fejlen står ved feltet — ikke først på sidste trin.
    if (step === 0 && !oauthSession && breachCheckedPasswordRef.current !== form.password) {
      setCheckingPassword(true);
      try {
        const breach = await checkPasswordBreached(form.password);
        if (breach.breached) {
          setErr(BREACHED_PASSWORD_MESSAGE);
          scrollOnboardingValidationError(BREACHED_PASSWORD_MESSAGE);
          return;
        }
        breachCheckedPasswordRef.current = form.password;
      } finally {
        setCheckingPassword(false);
      }
    }
    setStep((s) => s + 1);
  };

  const handleFinishClick = () => {
    if (!acceptedTerms) {
      setErr("Du skal acceptere handelsbetingelser og privatlivspolitik for at oprette profil.");
      scrollOnboardingValidationError("Du skal acceptere handelsbetingelser og privatlivspolitik for at oprette profil.");
      return;
    }
    if (!oauthSession && turnstileEnabled && !captchaToken) {
      setErr("Bekræft venligst, at du ikke er en robot.");
      scrollOnboardingValidationError("Bekræft venligst, at du ikke er en robot.");
      return;
    }
    void finish();
  };

  const missingStepRequirementsRef = useRef(missingStepRequirements);
  missingStepRequirementsRef.current = missingStepRequirements;

  useEffect(() => {
    if (!phoneExemptResolved || !phoneExempt || step !== 0) return;
    if (didAutoSkipAccountStepRef.current) return;
    if (missingStepRequirementsRef.current(0).length > 0) return;
    didAutoSkipAccountStepRef.current = true;
    setStep(1);
  }, [
    phoneExemptResolved,
    phoneExempt,
    step,
    oauthSession,
    form.first_name,
    form.last_name,
    form.birth_year,
    form.birth_month,
    form.birth_day,
    form.email,
    form.password,
    form.phone,
  ]);

  const stepTitles = ["Opret profil", "Dit niveau", "Dit område", "Din profil"];
  const totalSteps = stepTitles.length;
  const numericLevel = Number(form.levelNumeric);
  const selectedLevelCard = form.levelNumeric == null || !Number.isFinite(numericLevel)
    ? null
    : numericLevel < 2 ? 1 : numericLevel < 3 ? 2 : numericLevel < 4 ? 3 : numericLevel < 5 ? 4 : 5;

  const cancelOnboarding = async () => {
    if (submitting) return;

    const hasDraft = Boolean(
      form.first_name.trim() ||
      form.last_name.trim() ||
      form.email.trim() ||
      form.phone.trim() ||
      form.password ||
      form.levelNumeric != null ||
      form.style ||
      form.court_side ||
      form.area ||
      form.city.trim() ||
      form.availability.length > 0 ||
      form.available_days.length > 0 ||
      form.bio.trim() ||
      form.birth_year ||
      form.birth_month ||
      form.birth_day ||
      avatarFile ||
      avatarPreviewUrl
    );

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

  const finish = async () => {
    if (!acceptedTerms) {
      setErr("Du skal acceptere handelsbetingelser og privatlivspolitik for at oprette profil.");
      scrollOnboardingValidationError("Du skal acceptere handelsbetingelser og privatlivspolitik for at oprette profil.");
      return;
    }
    if (!oauthSession && turnstileEnabled && !captchaToken) {
      setErr("Bekræft venligst, at du ikke er en robot.");
      scrollOnboardingValidationError("Bekræft venligst, at du ikke er en robot.");
      return;
    }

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
      const nameCheck = validateFirstLastName(form.first_name, form.last_name);
      if (!nameCheck.valid) {
        setErr(nameCheck.message);
        scrollOnboardingValidationError(nameCheck.message);
        return;
      }
      const normalizedPhone = phoneExempt ? '' : normalizePhoneToE164(form.phone);
      if (!phoneExempt && !normalizedPhone) {
        setErr("Indtast et gyldigt telefonnummer (fx 20112233 eller +4520112233).");
        scrollOnboardingValidationError("Indtast et gyldigt telefonnummer (fx 20112233 eller +4520112233).");
        return;
      }
      const displayName = toPersonNameCase(`${form.first_name.trim()} ${form.last_name.trim()}`);
      if (!isValidProfileRegion(form.area)) {
        setErr("Vælg din region.");
        scrollOnboardingValidationError("Vælg din region.");
        return;
      }
      if (!isValidCityPlace(form)) {
        setErr("Vælg din by fra listen — det hjælper andre med at finde dig.");
        scrollOnboardingValidationError("Vælg din by fra listen — det hjælper andre med at finde dig.");
        return;
      }
      const levelNum = Number(form.levelNumeric);
      // Google-billedet bruges kun, hvis det stadig er det, der vises.
      const googlePic = oauthAvatarUrl(user);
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
        await updateProfile(profilePayload);
        if (phoneExempt) {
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
          leaveForm(() => navigate('/dashboard', { replace: true }));
          return;
        }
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
        if (avatarPreviewUrl && avatarPreviewUrl.startsWith('blob:')) URL.revokeObjectURL(avatarPreviewUrl);
        leaveForm(() => navigate('/opret/bekraeft-telefon', {
          replace: true,
          state: { phone: normalizedPhone, email: user?.email || form.email.trim() },
        }));
        return;
      }

      if (form.password.length < 8) {
        setErr("Adgangskoden skal være mindst 8 tegn.");
        scrollOnboardingValidationError("Adgangskoden skal være mindst 8 tegn.");
        return;
      }
      // Kun de første fem tegn af kodeordets tjeksum sendes; fejler åbent.
      // Normalt allerede tjekket ved "Fortsæt" på trin 1 — så springes det over her.
      if (breachCheckedPasswordRef.current !== form.password) {
        const breach = await checkPasswordBreached(form.password);
        if (breach.breached) {
          setErr(BREACHED_PASSWORD_MESSAGE);
          scrollOnboardingValidationError(BREACHED_PASSWORD_MESSAGE);
          return;
        }
        breachCheckedPasswordRef.current = form.password;
      }
      if (!isValidSignupEmail(form.email)) {
        setErr("Indtast en gyldig e-mail (fx navn@domæne.dk).");
        scrollOnboardingValidationError("Indtast en gyldig e-mail (fx navn@domæne.dk).");
        return;
      }
      if (avatarFile) {
        await savePendingAvatar(avatarFile);
      }
      tagPendingAvatarEmail(form.email.trim());
      await signUpWithPhone(
        normalizedPhone,
        form.password,
        form.email.trim(),
        {
          ...profilePayload,
          ...consentMeta,
          onboarding_completed: true,
        },
        turnstileEnabled ? captchaToken : ''
      );

      if (avatarPreviewUrl) URL.revokeObjectURL(avatarPreviewUrl);
      leaveForm(() => navigate('/opret/bekraeft-telefon', {
        replace: true,
        state: { phone: normalizedPhone, email: form.email.trim() },
      }));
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
      setSubmitting(false);
    }
  };

  const errorText = { color: theme.red, fontSize: "12px", margin: "6px 0 0", fontWeight: 600, lineHeight: 1.45 };
  const fieldWrap = { marginBottom: "14px" };
  const inputBorder = (bad) => ({ border: `1.5px solid ${bad ? theme.red : theme.border}` });

  const steps = [
    /* ============ Trin 1 · Konto (mockup: Onboarding · 1 Konto) ============ */
    <div key={0}>
      <div style={{ padding: "4px 0 18px" }}>
        <div style={screenHeading}>Lad os lære dig at kende</div>
        <div style={screenSub}>Fire korte trin og en SMS-kode. Så er du inde.</div>
      </div>
      {oauthSession ? (
        <div style={{ ...insetCard, marginBottom: "14px", fontSize: "13px", color: theme.textMid, lineHeight: 1.55 }}>
          Du er logget ind med <strong style={{ color: theme.text }}>{user?.email || "din konto"}</strong>. Udfyld resten af
          profilen herunder. Du skal stadig bekræfte telefon med SMS (og e-mail, hvis den ikke er bekræftet).
        </div>
      ) : (
        <>
          <OAuthButtons redirectPath="/opret" disabled={submitting} onError={setErr} />
          <p style={{ fontSize: "12px", color: theme.textLight, margin: "0 0 10px", lineHeight: 1.5, textAlign: "center" }}>
            Google sparer dig for adgangskode. SMS-bekræftelse kræves stadig.
          </p>
          <p style={{ fontSize: "13px", color: theme.textMid, margin: "0 0 6px", textAlign: "center" }}>
            Har du allerede en profil?{" "}
            <Link to="/login" style={{ color: theme.accent, fontWeight: 600, display: "inline-flex", alignItems: "center", minHeight: "44px", padding: "0 4px" }}>
              Log ind
            </Link>
          </p>
          <AuthDivider />
        </>
      )}
      <div style={fieldWrap}>
        <label htmlFor="onb-first-name" style={obLabel}>Navn</label>
        <div style={{ display: "flex", gap: "10px" }}>
          <input
            id="onb-first-name"
            autoComplete="given-name"
            value={form.first_name}
            onChange={e => set("first_name", e.target.value)}
            onBlur={() => set("first_name", toPersonNameCase(form.first_name))}
            placeholder="Fornavn"
            style={{ ...obInput, flex: 1, minWidth: 0 }}
          />
          <input
            id="onb-last-name"
            aria-label="Efternavn"
            autoComplete="family-name"
            value={form.last_name}
            onChange={e => set("last_name", e.target.value)}
            onBlur={() => set("last_name", toPersonNameCase(form.last_name))}
            placeholder="Efternavn"
            style={{ ...obInput, flex: 1, minWidth: 0 }}
          />
        </div>
      </div>
      {!oauthSession && (
        <>
          <div style={fieldWrap}>
            <label htmlFor="onb-email" style={obLabel}>E-mail</label>
            <input
              id="onb-email"
              value={form.email}
              onChange={e => set("email", e.target.value)}
              onBlur={() => touch("email")}
              placeholder="din@email.dk"
              type="email"
              autoComplete="email"
              aria-invalid={emailTouchedInvalid || undefined}
              aria-describedby={emailTouchedInvalid ? "onb-email-error" : "onb-email-hint"}
              style={{ ...obInput, ...inputBorder(emailTouchedInvalid) }}
            />
            {emailTouchedInvalid ? (
              <p id="onb-email-error" style={errorText}>Brug en gyldig e-mail med @ og domæne (fx navn@mail.dk).</p>
            ) : (
              <div id="onb-email-hint" style={fieldHint}>Vi sender et link hertil, som du kan bekræfte, når du er inde.</div>
            )}
          </div>
          <div style={fieldWrap}>
            <label htmlFor="onb-password" style={obLabel}>Adgangskode</label>
            <div style={{ position: "relative" }}>
              <input
                id="onb-password"
                value={form.password}
                onChange={e => set("password", e.target.value)}
                onBlur={() => touch("password")}
                placeholder="Mindst 8 tegn"
                type={showPassword ? "text" : "password"}
                autoComplete="new-password"
                aria-invalid={passwordTooShort || undefined}
                aria-describedby={passwordTooShort ? "onb-password-error" : undefined}
                style={{ ...obInput, paddingRight: "52px", ...inputBorder(passwordTooShort) }}
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? "Skjul adgangskode" : "Vis adgangskode"}
                aria-pressed={showPassword}
                style={{
                  position: "absolute",
                  top: 0,
                  right: 0,
                  height: "100%",
                  width: "48px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  border: "none",
                  background: "transparent",
                  color: theme.textMid,
                  cursor: "pointer",
                  borderRadius: "0 10px 10px 0",
                }}
              >
                {showPassword ? <EyeOff size={18} aria-hidden /> : <Eye size={18} aria-hidden />}
              </button>
            </div>
            {passwordTooShort && (
              <p id="onb-password-error" style={errorText}>Adgangskoden skal være mindst 8 tegn.</p>
            )}
          </div>
        </>
      )}
      <div style={fieldWrap}>
        <label htmlFor="onb-birth-day" style={obLabel}>Fødselsdag</label>
        <div style={{ display: "grid", gridTemplateColumns: "76px 1fr 90px", gap: "10px" }}>
          <select
            id="onb-birth-day"
            autoComplete="bday-day"
            value={form.birth_day}
            onChange={e => set("birth_day", e.target.value)}
            style={{ ...obInput, padding: "12px 8px 12px 12px", color: form.birth_day ? theme.text : theme.textLight }}
          >
            <option value="">Dag</option>
            {Array.from({ length: 31 }, (_, i) => i + 1).map(d => <option key={d} value={d}>{d}.</option>)}
          </select>
          <select
            aria-label="Måned"
            autoComplete="bday-month"
            value={form.birth_month}
            onChange={e => set("birth_month", e.target.value)}
            style={{ ...obInput, padding: "12px 8px 12px 12px", color: form.birth_month ? theme.text : theme.textLight }}
          >
            <option value="">Måned</option>
            {["Januar","Februar","Marts","April","Maj","Juni","Juli","August","September","Oktober","November","December"].map((m, i) => <option key={i + 1} value={i + 1}>{m}</option>)}
          </select>
          <input
            aria-label="År"
            autoComplete="bday-year"
            value={form.birth_year}
            onChange={e => set("birth_year", e.target.value.replace(/\D/g, "").slice(0, 4))}
            placeholder="År"
            type="text"
            inputMode="numeric"
            aria-invalid={birthDateError ? true : undefined}
            aria-describedby={birthDateError ? "onb-birth-error" : undefined}
            style={{ ...obInput, padding: "12px 10px", ...inputBorder(Boolean(birthDateError)) }}
          />
        </div>
        {birthDateError
          ? <p id="onb-birth-error" role="alert" style={errorText}>{birthDateError}</p>
          : <div style={fieldHint}>Bruges kun til aldersbekræftelse og vises ikke offentligt.</div>}
      </div>
      {phoneExemptResolved && phoneExempt ? (
        <div style={{ ...insetCard, marginBottom: "14px", fontSize: "13px", color: theme.textMid, lineHeight: 1.55 }}>
          Denne konto er undtaget fra telefon-SMS (sat af admin). Du behøver ikke tilføje telefonnummer.
        </div>
      ) : phoneExemptResolved ? (
        <div style={fieldWrap}>
          <label htmlFor="onb-phone" style={obLabel}>Telefonnummer</label>
          <input
            id="onb-phone"
            value={form.phone}
            onChange={e => set("phone", e.target.value)}
            onBlur={() => touch("phone")}
            placeholder="Fx 20112233 eller +4520112233"
            type="tel"
            autoComplete="tel"
            inputMode="tel"
            style={{ ...obInput, ...inputBorder(phoneTouchedInvalid) }}
          />
          {phoneTouchedInvalid && (
            <p style={errorText}>Indtast et gyldigt telefonnummer (fx 20112233 eller +4520112233).</p>
          )}
        </div>
      ) : (
        <p style={{ color: theme.textMid, fontSize: "13px", marginBottom: "14px", lineHeight: 1.5 }}>
          Tjekker telefon-krav…
        </p>
      )}
      {oauthSession && phoneExemptResolved && !phoneExempt && (
        <div style={{ ...insetCard, fontSize: "13px", color: theme.textMid, lineHeight: 1.55 }}>
          Dit telefonnummer bekræftes med en SMS-kode til sidst.
        </div>
      )}
    </div>,

    /* ============ Trin 2 · Niveau (mockup: Onboarding · 2 Niveau) ============ */
    <div key={1}>
      <div style={{ padding: "4px 0 16px" }}>
        <div style={screenHeading}>Hvor godt spiller du?</div>
        <div style={screenSub}>Vælg det, der ligner dig mest, så finder vi spillere på samme niveau. Er du i tvivl mellem to, så tag det laveste. Du kan altid ændre det.</div>
      </div>
      {LEVEL_CARDS.map((c) => {
        const sel = selectedLevelCard === c.value;
        return (
          <button
            key={c.value}
            id={c.value === 1 ? 'onb-level-section' : undefined}
            type="button"
            onClick={() => set("levelNumeric", c.value)}
            aria-pressed={sel}
            style={{
              width: "100%",
              textAlign: "left",
              display: "flex",
              alignItems: "center",
              gap: "13px",
              background: theme.surface,
              border: `1.5px solid ${sel ? theme.accent : theme.border}`,
              borderRadius: 'var(--pm-radius-sm)',
              padding: "14px 16px",
              marginBottom: "11px",
              cursor: "pointer",
              fontFamily: font,
              boxShadow: sel ? "0 0 0 3px rgba(22, 55, 126, 0.12)" : "none",
              transition: "border-color 0.12s, box-shadow 0.12s",
            }}
          >
            <span
              style={{
                width: "46px",
                height: "46px",
                borderRadius: 'var(--pm-radius-sm)',
                background: sel ? theme.accentSolid : theme.surfaceAlt,
                color: sel ? "var(--pm-on-accent)" : theme.accent,
                fontWeight: 700,
                fontSize: "15px",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flex: "none",
              }}
            >
              {c.num}
            </span>
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: "block", fontSize: "14px", fontWeight: 600, color: theme.text }}>{c.title}</span>
              <span style={{ display: "block", fontSize: "12px", color: theme.textLight, lineHeight: 1.45, marginTop: "2px" }}>
                {c.desc}
              </span>
            </span>
            <span
              aria-hidden
              style={{
                width: "22px",
                height: "22px",
                borderRadius: "50%",
                flex: "none",
                border: sel ? "none" : `1.5px solid ${theme.border}`,
                background: sel ? theme.accentSolid : "transparent",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "var(--pm-on-accent)",
              }}
            >
              {sel && <Check size={12} strokeWidth={3} />}
            </span>
          </button>
        );
      })}
      {showLevelQuiz ? (
        <LevelQuiz
          onUse={(lvl) => { set("levelNumeric", lvl); setShowLevelQuiz(false); }}
          onManual={() => { setShowLevelQuiz(false); setShowFineTune(true); }}
          onClose={() => setShowLevelQuiz(false)}
        />
      ) : (
        <button
          type="button"
          onClick={() => setShowLevelQuiz(true)}
          style={{
            width: "100%",
            border: `1.5px dashed ${theme.accent}`,
            background: "transparent",
            color: theme.accent,
            fontWeight: 700,
            fontSize: "14px",
            borderRadius: 'var(--pm-radius-sm)',
            padding: "11px 14px",
            margin: "2px 0 10px",
            cursor: "pointer",
            fontFamily: font,
          }}
        >
          Ikke sikker? Svar på 5 hurtige spørgsmål →
        </button>
      )}
      <button
        type="button"
        onClick={() => setShowFineTune(v => !v)}
        style={{
          border: "none",
          background: "transparent",
          color: theme.accent,
          fontWeight: 600,
          fontSize: "13px",
          cursor: "pointer",
          padding: "4px 0",
          fontFamily: font,
        }}
      >
        {showFineTune
          ? "Skjul"
          : form.levelNumeric != null
            ? `Kender du dit niveau? Skriv det selv (valgt: ${formatPlaytomicLevel(form.levelNumeric)})`
            : 'Kender du dit niveau? Skriv det selv'}
      </button>
      {showFineTune && (
        <div style={{ marginTop: "10px" }}>
          <PlaytomicLevelPicker
            value={form.levelNumeric}
            onChange={(n) => set('levelNumeric', n)}
          />
        </div>
      )}
      <div style={{ marginTop: "14px" }}>
        <label htmlFor="onb-style" style={obLabel}>Spillestil</label>
        <div style={{ display: "flex", gap: "10px" }}>
          <select
            id="onb-style"
            value={form.style}
            onChange={e => set("style", e.target.value)}
            style={{ ...obInput, flex: 1, minWidth: 0, color: form.style ? theme.text : theme.textLight }}
          >
            <option value="">Spillestil…</option>
            {PLAY_STYLES.map(s => <option key={s} value={s}>{s}</option>)}
          </select>
          <select
            id="onb-court-side"
            aria-label="Side på banen"
            value={form.court_side}
            onChange={e => set("court_side", e.target.value)}
            style={{ ...obInput, flex: 1, minWidth: 0, color: form.court_side ? theme.text : theme.textLight }}
          >
            <option value="">Side på banen…</option>
            {COURT_SIDES.map(s => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
        <div style={fieldHint}>Spillestil og din foretrukne side på banen.</div>
      </div>
      <div style={{ marginTop: "14px" }}>
        <label style={obLabel}>Hvad søger du mest? <span style={{ fontWeight: 400, opacity: 0.7 }}>(valgfri)</span></label>
        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
          {SIGNUP_INTENTS.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              aria-pressed={form.intent_now === value}
              onClick={() => set("intent_now", form.intent_now === value ? "" : value)}
              style={chipStyle(form.intent_now === value)}
            >
              {label}
            </button>
          ))}
        </div>
        <div style={fieldHint}>Så matcher vi dig med spillere, der vil det samme.</div>
      </div>
    </div>,

    /* ============ Trin 3 · Område (mockup: Onboarding · 3 Område) ============ */
    <div key={2}>
      <div id="onb-region" style={fieldWrap}>
        <label style={obLabel}>Region</label>
        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
          {REGIONS.map((r) => (
            <button key={r} type="button" onClick={() => set("area", r)} style={chipStyle(form.area === r)}>{r}</button>
          ))}
        </div>
      </div>
      <div id="onb-city" style={fieldWrap}>
        <label htmlFor="onb-city-input" style={obLabel}>
          By <span style={{ color: theme.red }}>*</span>
        </label>
        <CityPlaceSearchField
          id="onb-city-input"
          required
          value={isValidCityPlace(form) ? {
            city: form.city,
            latitude: form.latitude,
            longitude: form.longitude,
            label: form.cityLabel || form.city,
          } : null}
          onChange={(place) => {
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
          }}
          inputStyle={obInput}
          hint="Så finder vi spillere, kampe og baner i nærheden. Vi bruger ikke GPS."
        />
      </div>
      <div style={fieldWrap}>
        <label style={obLabel}>Hvornår kan du spille? <span style={{ fontWeight: 400, opacity: 0.7 }}>(valgfri)</span></label>
        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
          {AVAILABILITY.map(a => (
            <button key={a} type="button" onClick={() => toggleAvail(a)} style={chipStyle(form.availability.includes(a))}>{availabilityLabel(a)}</button>
          ))}
        </div>
      </div>
      <div style={fieldWrap}>
        <label style={obLabel}>Hvilke dage kan du typisk spille?</label>
        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
          {DAYS_OF_WEEK.map(({ key, label }) => (
            <button
              key={key}
              type="button"
              onClick={() => toggleDay(key)}
              style={chipStyle(form.available_days.includes(key), { padding: "8px 11px" })}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
    </div>,

    /* ============ Trin 4 · Profil (mockup: Onboarding · 4 Profil) ============ */
    <div key={3}>
      <div style={{ textAlign: "center", padding: "4px 0 16px" }}>
        <div
          style={{
            width: "78px",
            height: "78px",
            borderRadius: "50%",
            margin: "0 auto",
            background: theme.surfaceAlt,
            border: `3px solid ${theme.surface}`,
            boxShadow: "0 2px 8px rgba(13,39,82,0.18)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            overflow: "hidden",
          }}
        >
          {avatarPreviewUrl
            ? <img src={avatarPreviewUrl} alt="Valgt profilbillede" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
            : <AvatarCircle avatar={form.avatar} name={`${form.first_name} ${form.last_name}`} size={72} emojiSize="30px" />}
        </div>
        <div style={{ fontSize: "14px", fontWeight: 600, color: theme.text, marginTop: "10px" }}>Vælg et profilbillede</div>
        <div style={{ fontSize: "13px", color: theme.textMid, marginTop: "2px" }}>Et billede eller et ikon. Du kan altid skifte det.</div>
      </div>
      <div style={{ marginBottom: "10px" }}>
        <AvatarPicker
          value={form.avatar}
          name={`${form.first_name} ${form.last_name}`}
          previewUrl={avatarPreviewUrl}
          onFileSelect={async (file) => {
            avatarChosenRef.current = true;
            if (avatarPreviewUrl) URL.revokeObjectURL(avatarPreviewUrl);
            setAvatarPreviewUrl(URL.createObjectURL(file));
            setAvatarFile(file);
            await savePendingAvatar(file);
          }}
          onEmojiSelect={(emoji) => {
            avatarChosenRef.current = true;
            set("avatar", emoji);
            setAvatarFile(null);
            clearPendingAvatar();
            if (avatarPreviewUrl) URL.revokeObjectURL(avatarPreviewUrl);
            setAvatarPreviewUrl(null);
          }}
        />
      </div>
      <div style={fieldWrap}>
        <label htmlFor="onb-bio" style={obLabel}>
          Lidt om dig <span style={{ color: theme.textLight, fontWeight: 400 }}>(valgfri)</span>
        </label>
        <textarea
          id="onb-bio"
          value={form.bio}
          onChange={e => set("bio", e.target.value)}
          placeholder="Fx: Spiller mest om aftenen og er med på det hele"
          style={{ ...obInput, height: "74px", resize: "vertical" }}
        />
      </div>
      <label
        id="onb-terms"
        style={{
          ...whiteCard,
          display: "flex",
          alignItems: "flex-start",
          gap: "11px",
          padding: "13px 15px",
          marginBottom: "12px",
          cursor: "pointer",
          position: "relative",
        }}
      >
        <input
          type="checkbox"
          checked={acceptedTerms}
          onChange={(e) => setAcceptedTerms(e.target.checked)}
          style={{ position: "absolute", opacity: 0, width: "1px", height: "1px" }}
        />
        <span
          aria-hidden
          style={{
            width: "21px",
            height: "21px",
            borderRadius: "6px",
            flex: "none",
            marginTop: "1px",
            border: acceptedTerms ? "none" : `1.5px solid ${theme.border}`,
            background: acceptedTerms ? theme.accentSolid : theme.surface,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            color: "var(--pm-on-accent)",
          }}
        >
          {acceptedTerms && <Check size={13} strokeWidth={3} />}
        </span>
        <span style={{ fontSize: "12px", color: theme.textMid, lineHeight: 1.5 }}>
          Jeg accepterer {LEGAL_INFO.brand}s{" "}
          <Link to="/handelsbetingelser" target="_blank" rel="noopener noreferrer" style={{ color: theme.accent, fontWeight: 600 }}>
            handelsbetingelser
          </Link>{" "}
          og{" "}
          <Link to="/privatlivspolitik" target="_blank" rel="noopener noreferrer" style={{ color: theme.accent, fontWeight: 600 }}>
            privatlivspolitik
          </Link>
          , og bekræfter at jeg er mindst {LEGAL_INFO.minAgeYears} år.
        </span>
      </label>
      {/*
        Mail er slaaet til som standard, og saa skal det staa her - ikke gemt i
        en indstilling, brugeren skal lede efter. Tallet skal passe: loftet blev
        aendret fra én om ugen til én om dagen, og saa staar der én om dagen.
        At love mindre end man sender er ikke beskedenhed, det er en urigtig
        oplysning. Sidste linje er ikke pynt:
        naar folk kan slippe af med en mail med ét klik, trykker de ikke spam,
        og saa bliver domaenets oevrige mails (kodeord, bekraeftelse) ved med
        at naa frem.
      */}
      <p
        style={{
          margin: "-6px 0 14px 31px",
          fontSize: "12px",
          color: theme.textLight,
          lineHeight: 1.5,
        }}
      >
        Vi sender dig en mail, når en spiller i dit område søger makker eller opretter
        en kamp, der passer til dig. Nyhederne samles i én mail kl. 17 —
        højst én om dagen. Vi skriver også, hvis en af dine kampe bliver aflyst eller ændret, dagen før du skal spille,
        når en spiller inviterer dig til en kamp, og første gang en spiller skriver til dig.
        Du kan afmelde med ét klik direkte i mailen.
      </p>
      {turnstileEnabled && (
        <div id="onb-captcha" style={{ ...insetCard, marginBottom: "14px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "10px" }}>
            <ShieldCheck size={16} style={{ color: captchaToken ? theme.green : theme.accent, flexShrink: 0 }} />
            <span style={{ fontSize: "12px", color: theme.textMid, flex: 1 }}>
              {captchaToken ? "Sikkerhedscheck gennemført" : "Sikkerhedscheck — bekræft at du ikke er en robot"}
            </span>
            {captchaToken && (
              <span
                style={{
                  fontSize: "12px",
                  fontWeight: 600,
                  padding: "3px 10px",
                  borderRadius: "999px",
                  background: theme.greenBg,
                  color: theme.green,
                  flex: "none",
                }}
              >
                <Check size={14} strokeWidth={3} aria-label="Bekræftet" />
              </span>
            )}
          </div>
          <TurnstileWidget
            siteKey={turnstileSiteKey}
            onTokenChange={setCaptchaToken}
            resetNonce={captchaResetNonce}
          />
        </div>
      )}
    </div>,
  ];

  return (
    <main
      ref={onboardingTopRef}
      className="pm-root pm-brand"
      style={{
        fontFamily: font,
        background: theme.bg,
        minHeight: "100dvh",
        color: theme.text,
        paddingTop: "calc(env(safe-area-inset-top, 0px) + 10px)",
        paddingBottom: "max(96px, env(safe-area-inset-bottom))",
      }}
    >
      <div className="pm-auth-wide" style={{ paddingTop: "10px" }}>
        {/* Topbar (mockup .topbar) */}
        <div style={{ display: "flex", alignItems: "center", gap: "12px", padding: "6px 0 12px" }}>
          <button
            type="button"
            onClick={step > 0 ? () => { setErr(''); setStep(s => s - 1); } : cancelOnboarding}
            aria-label={step > 0 ? "Tilbage" : "Annuller oprettelse"}
            style={circleBtn}
          >
            <ChevronLeft size={22} aria-hidden />
          </button>
          <h1 style={topbarTitle}>{stepTitles[step]}</h1>
          <button
            type="button"
            onClick={cancelOnboarding}
            style={{
              border: "none",
              background: "transparent",
              color: theme.textMid,
              fontSize: "14px",
              fontWeight: 600,
              cursor: "pointer",
              // Trykflade: padding vokser feltet, negativ margin holder
              // teksten praecis hvor den stod. Var 18px hoej.
              padding: "12px 8px",
              margin: "-12px -8px",
              minHeight: "44px",
              fontFamily: font,
            }}
          >
            Annuller
          </button>
        </div>
        {/* Trin-indikator (mockup .steps / .step-dot) */}
        <div
          role="progressbar"
          aria-valuemin={1}
          aria-valuemax={totalSteps}
          aria-valuenow={step + 1}
          aria-label={`Trin ${step + 1} af ${totalSteps}`}
          style={{ display: "flex", gap: "6px", padding: "4px 0 18px" }}
        >
          {stepTitles.map((t, i) => (
            <div key={t} style={stepDot(i <= step)} />
          ))}
        </div>

        {steps[step]}

        <div role="alert">
          {err && (
            <p style={{ color: theme.red, fontSize: "14px", fontWeight: 600, lineHeight: 1.5, marginTop: "14px" }}>
              {err}
              {errSuggestsLogin && (
                <>
                  {" "}
                  <Link to="/login" style={{ color: theme.accent, fontWeight: 700 }}>Log ind i stedet</Link>
                </>
              )}
            </p>
          )}
        </div>
        {step < 3 && triedContinueStep === step && missingRequirements.length > 0 && (
          <div
            ref={missingRequirementsRef}
            aria-live="polite"
            style={{
              ...insetCard,
              marginTop: "14px",
              color: theme.textMid,
              fontSize: "12px",
              fontWeight: 600,
              lineHeight: 1.45,
            }}
          >
            Mangler før du kan fortsætte: {missingRequirements.join(", ")}.
          </div>
        )}

        <div style={{ padding: "18px 0 0" }}>
          {step < 3 ? (
            <button
              type="button"
              onClick={() => { void handleContinue(); }}
              disabled={checkingPassword}
              aria-busy={checkingPassword || undefined}
              style={{ ...btnNavy, opacity: canNext() && !checkingPassword ? 1 : 0.75, cursor: checkingPassword ? "wait" : "pointer" }}
            >
              {checkingPassword ? "Tjekker…" : <>Fortsæt <ArrowRight size={18} strokeWidth={2.6} aria-hidden /></>}
            </button>
          ) : (
            <button
              type="button"
              onClick={handleFinishClick}
              disabled={submitting}
              style={{ ...btnNavy, opacity: submitting ? 0.45 : 1, cursor: submitting ? "not-allowed" : "pointer" }}
            >
              {submitting ? "Opretter..." : "Opret profil"} <ArrowRight size={16} strokeWidth={2.4} />
            </button>
          )}
        </div>
        <PublicLegalFooter />
      </div>
    </main>
  );
}
