import { useEffect, useMemo, useState, useRef } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/AuthContext'
import { BackButton } from '../components/BackButton'
import { PublicLegalFooter } from '../components/PublicLegalFooter'
import { Felt } from '../components/opret/ProfilTrin'
import { TrinTop } from '../components/opret/OpretTrin'
import { normalizePhoneToE164, normalizeSignupPhone, PHONE_HELP } from '../lib/validationHelpers'
import { isWrongCode, mapPhoneAuthErrorMessage } from '../lib/authErrorMessages'
import { TurnstileWidget } from '../components/TurnstileWidget'
import { getTurnstileSiteKey, isTurnstileEnabled } from '../lib/turnstileConfig'
import { clearPendingSignupEmail, clearSignupEmailTaken, markSignupEmailTaken, writePendingSignupEmail } from '../lib/signupEmailPending'
import { clearPendingPhoneSignup, clearSignupDraft, readPendingPhoneSignup, readSignupDraft, rememberedPassword, writePendingPhoneSignup } from '../lib/signupDraft'
import { readPrefillPhone, clearPrefillPhone } from '../lib/profileCompleteness'
import { tryAutoEnrollGrowthCampaign } from '../lib/growthCampaign'
import { scrollToFieldById } from '../lib/formValidationScroll'
import { shouldUseLegacyPhoneChangeFlow } from '../lib/phoneVerifyMode'
import { signupSteps } from '../lib/signupSteps'

/** Hele nummeret, så man kan se, om det er skrevet rigtigt. Før stod der +4520***33. */
function showPhone(phone) {
  const danish = /^\+45(\d\d)(\d\d)(\d\d)(\d\d)$/.exec(phone)
  return danish ? danish.slice(1).join(' ') : phone
}

function cleanOtp(raw) {
  return String(raw || '').replace(/\D/g, '').slice(0, 6)
}

/** 6-felts SMS-kode med auto-advance, backspace og indsæt (paste) af hele koden. */
function OtpBoxes({ value, onChange, onComplete, disabled, invalid, focusFirstNonce }) {
  const refs = useRef([])
  useEffect(() => {
    if (focusFirstNonce) refs.current[0]?.focus()
  }, [focusFirstNonce])
  const digits = Array.from({ length: 6 }, (_, i) => value[i] || '')

  const setAt = (i, d) => {
    const next = (value.slice(0, i) + d + value.slice(i + 1)).replace(/\D/g, '').slice(0, 6)
    onChange(next)
    return next
  }

  const handleChange = (i, raw) => {
    const d = raw.replace(/\D/g, '')
    if (d.length > 1) {
      // Indsæt/auto-fyld flere cifre fra position i
      const next = (value.slice(0, i) + d).replace(/\D/g, '').slice(0, 6)
      onChange(next)
      const focusIdx = Math.min(next.length, 5)
      refs.current[focusIdx]?.focus()
      if (next.length === 6) onComplete?.(next)
      return
    }
    const next = setAt(i, d)
    if (d && i < 5) refs.current[i + 1]?.focus()
    if (next.length === 6) onComplete?.(next)
  }

  const handleKeyDown = (i, e) => {
    if (e.key === 'Backspace') {
      if (digits[i]) {
        setAt(i, '')
      } else if (i > 0) {
        refs.current[i - 1]?.focus()
        setAt(i - 1, '')
      }
    } else if (e.key === 'ArrowLeft' && i > 0) {
      refs.current[i - 1]?.focus()
    } else if (e.key === 'ArrowRight' && i < 5) {
      refs.current[i + 1]?.focus()
    }
  }

  return (
    <div className="pm-kode" role="group" aria-label="6-cifret SMS-kode">
      {digits.map((d, i) => (
        <input
          key={i}
          ref={(el) => { refs.current[i] = el }}
          type="text"
          inputMode="numeric"
          autoComplete={i === 0 ? 'one-time-code' : 'off'}
          aria-label={`Ciffer ${i + 1}`}
          aria-invalid={invalid || undefined}
          value={d}
          disabled={disabled}
          onChange={(e) => handleChange(i, e.target.value)}
          onKeyDown={(e) => handleKeyDown(i, e)}
          onFocus={(e) => e.target.select()}
        />
      ))}
    </div>
  )
}

/** Vent et minut før "Send kode igen", så en ny kode ikke erstatter den, der er på vej. */
const nextCodeAt = (pending) => (pending ? pending.sentAt + 60_000 : 0)

/** Gemmer det sidste, når koden er rigtig. Fejler noget her, er telefonen stadig bekræftet, og man er inde. */
async function finishSignup({ user, phone, email, answers }) {
  const auth = supabase.auth
  const verified = {
    signup_phone: phone,
    phone_verification_required: false,
    phone_verified_at: new Date().toISOString(),
    phone_first_signup: true,
  }
  // Var nummeret begyndt på en oprettelse før, gælder den adgangskode og de svar, man lige har skrevet.
  if (answers) {
    const { error } = await auth.updateUser({ password: rememberedPassword(), data: answers })
    if (error?.code === 'same_password') await auth.updateUser({ data: answers })
    else if (error) console.warn('ny adgangskode efter SMS-kode:', error.message)
  }
  const { error } = await auth.updateUser({ email, data: { ...verified, pending_email: email } })
  if (!error) {
    clearSignupEmailTaken()
    await supabase.from('profiles').update({ email }).eq('id', user.id)
    return
  }
  console.warn('e-mail efter SMS-kode:', error.message)
  // Hører e-mailen til en anden profil (eller kan den ikke bruges), står det på "Færdiggør din profil".
  // Før stod der bare et tomt e-mail-felt uden forklaring.
  const taken = error.code === 'email_exists'
  const unusable = taken || error.code === 'email_address_invalid' || error.code === 'validation_failed'
  if (taken) markSignupEmailTaken(email)
  if (unusable) clearPendingSignupEmail()
  await auth.updateUser({ data: { ...verified, pending_email: unusable ? null : email } })
}

export function PhoneVerificationPage() {
  const { user, profile, profileLoading, signOut } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const turnstileSiteKey = getTurnstileSiteKey()
  const turnstileEnabled = isTurnstileEnabled()

  const [mode, setMode] = useState('signup')
  const [phoneInput, setPhoneInput] = useState('')
  const [pendingPhone, setPendingPhone] = useState('')
  const [captchaToken, setCaptchaToken] = useState('')
  const [captchaResetNonce, setCaptchaResetNonce] = useState(0)
  const [otpCode, setOtpCode] = useState('')
  const [otpSent, setOtpSent] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [err, setErr] = useState('')
  const [info, setInfo] = useState('')
  const [resendAtMs, setResendAtMs] = useState(0)
  const [nowMs, setNowMs] = useState(Date.now())
  const [codeInvalid, setCodeInvalid] = useState(false)
  // Markøren står i det første felt, når koden er på vej.
  const [focusFirstNonce, setFocusFirstNonce] = useState(1)
  /** Google-brugere (telefonskift) kan rette nummeret her. Ved almindelig oprettelse rettes det på /opret. */
  const [editPhone, setEditPhone] = useState(false)
  const leavingRef = useRef(false)

  const prefillPhone = useMemo(
    () => normalizePhoneToE164(location.state?.prefillPhone || readPrefillPhone()),
    [location.state?.prefillPhone]
  )
  useEffect(() => {
    const metaPhone = normalizePhoneToE164(user?.user_metadata?.signup_phone || user?.phone || '')
    const stored = readPendingPhoneSignup()
    // Google-brugere: onboarding har allerede sendt koden som telefonskift.
    // Skal tjekkes før en almindelig oprettelse, ellers bliver koden afvist ("User not found").
    if (shouldUseLegacyPhoneChangeFlow(user)) {
      setMode('phone_change')
      // new_phone: nummeret, der venter på koden. Så huskes det også, hvis siden hentes forfra.
      const waiting = stored?.phone || normalizePhoneToE164(user?.new_phone)
      const phone = waiting || prefillPhone || metaPhone || ''
      setPhoneInput((prev) => prev || showPhone(phone))
      setPendingPhone((prev) => prev || phone)
      if (waiting) setOtpSent(true)
      setResendAtMs(nextCodeAt(stored))
      return
    }

    setMode('signup')
    if (stored) {
      // Nummeret var begyndt på en oprettelse før, og adgangskoden er glemt, fordi siden er hentet
      // forfra: så skal den skrives igen, ellers kom den gamle til at gælde.
      if (stored.answers && !rememberedPassword() && !user) {
        navigate('/opret', { replace: true })
        return
      }
      setPendingPhone(stored.phone)
      setOtpSent(true)
      setResendAtMs(nextCodeAt(stored))
      return
    }
    // Rigtig adgangskode på log ind, men nummeret mangler sin SMS-kode.
    if (prefillPhone && !user) {
      setPendingPhone(prefillPhone)
      return
    }
    if (!user && !leavingRef.current) navigate('/opret', { replace: true })
  }, [prefillPhone, user, navigate])

  // Mens man venter på SMS'en: hent appen og Velkommen, så de står klar, når koden er skrevet.
  useEffect(() => {
    void Promise.all([import('../dashboard/DashboardPage'), import('../components/WelcomeScreen')]).catch(() => {})
  }, [])

  // Telefonen er bekræftet, men profilen mangler noget: så hører man til på /opret.
  useEffect(() => {
    if (user?.phone_confirmed_at && profile && !profileLoading) navigate('/opret', { replace: true })
  }, [user?.phone_confirmed_at, profile, profileLoading, navigate])

  useEffect(() => {
    if (resendAtMs <= Date.now()) return undefined
    const timer = setInterval(() => setNowMs(Date.now()), 500)
    return () => clearInterval(timer)
  }, [resendAtMs])

  const resendSeconds = Math.max(0, Math.ceil((resendAtMs - nowMs) / 1000))
  const canResend = resendSeconds <= 0

  const sendCode = async () => {
    // Ved en ny oprettelse kan nummeret ikke rettes her: koden hører til det nummer, man begyndte med.
    const normalizedPhone = mode === 'signup' ? pendingPhone : normalizeSignupPhone(phoneInput)
    if (!normalizedPhone) {
      setErr(PHONE_HELP)
      scrollToFieldById('verify-phone')
      return
    }
    if (mode === 'signup' && turnstileEnabled && !captchaToken) {
      setErr('Bekræft venligst, at du ikke er en robot.')
      scrollToFieldById('verify-captcha')
      return
    }

    setSubmitting(true)
    setErr('')
    setInfo('')
    try {
      if (mode === 'phone_change') {
        const { error } = await supabase.auth.updateUser({ phone: normalizedPhone })
        if (error) throw error
      } else {
        const { error } = await supabase.auth.resend({
          type: 'sms',
          phone: normalizedPhone,
          options: turnstileEnabled && captchaToken
            ? { captchaToken }
            : undefined,
        })
        if (error) throw error
      }

      writePendingPhoneSignup({ ...readPendingPhoneSignup(), phone: normalizedPhone, sentAt: Date.now() })
      setPendingPhone(normalizedPhone)
      setOtpSent(true)
      setOtpCode('')
      setResendAtMs(Date.now() + 60_000)
      setNowMs(Date.now())
      setEditPhone(false)
      setCodeInvalid(false)
      setFocusFirstNonce((n) => n + 1)
      setInfo(`Koden er sendt til ${showPhone(normalizedPhone)}.`)
      clearPrefillPhone()
      if (turnstileEnabled) {
        setCaptchaToken('')
        setCaptchaResetNonce((n) => n + 1)
      }
    } catch (e) {
      setErr(mapPhoneAuthErrorMessage(e?.message))
      if (turnstileEnabled) {
        setCaptchaToken('')
        setCaptchaResetNonce((n) => n + 1)
      }
    } finally {
      setSubmitting(false)
    }
  }

  // Ét tjek ad gangen: auto-tjek ved 6. ciffer og knappen må ikke sende koden to gange.
  const verifyingRef = useRef(false)

  /** @param {string} [codeArg] koden fra OtpBoxes; state er ikke opdateret endnu, når 6. ciffer tastes */
  const verifyCode = async (codeArg) => {
    if (verifyingRef.current) return
    const token = cleanOtp(typeof codeArg === 'string' ? codeArg : otpCode)
    if (!pendingPhone) {
      setErr('Send en SMS-kode først.')
      scrollToFieldById('verify-phone')
      return
    }
    if (token.length !== 6) {
      setErr('Koden skal være 6 cifre.')
      scrollToFieldById('verify-otp')
      return
    }

    verifyingRef.current = true
    setSubmitting(true)
    setErr('')
    setInfo('')
    const pending = readPendingPhoneSignup()
    // Husk e-mailen i fanen, før koden bekræftes: ellers blinkede "Færdiggør din profil" frem,
    // før Supabase havde opdateret brugeren.
    if (mode === 'signup' && pending?.email) writePendingSignupEmail({ email: pending.email, phone: pendingPhone })
    try {
      const { data, error } = await supabase.auth.verifyOtp({
        phone: pendingPhone,
        token,
        type: mode === 'phone_change' ? 'phone_change' : 'sms',
      })
      if (error) throw error

      // Herfra er man inde, og appen skifter selv side: til den kamp, man kom fra, eller til Hjem.
      if (mode === 'phone_change') {
        const { error: metaErr } = await supabase.auth.updateUser({
          data: {
            phone_verification_required: false,
            signup_phone: pendingPhone,
            phone_verified_at: new Date().toISOString(),
          },
        })
        if (metaErr) console.warn('telefon bekræftet, metadata:', metaErr.message)
      } else {
        const email = String(pending?.email || data?.user?.user_metadata?.pending_email || '').trim()
        if (email) await finishSignup({ user: data.user, phone: pendingPhone, email, answers: pending?.answers })
      }
      clearPendingPhoneSignup()
      clearSignupDraft()
      clearPrefillPhone()
      void tryAutoEnrollGrowthCampaign()
    } catch (e) {
      if (mode === 'signup') clearPendingSignupEmail()
      setErr(mapPhoneAuthErrorMessage(e?.message))
      if (isWrongCode(e)) {
        // Forkert kode: ryd felterne og sæt markøren i første felt, så man kan prøve igen med det samme.
        setCodeInvalid(true)
        setOtpCode('')
        setFocusFirstNonce((n) => n + 1)
      }
    } finally {
      verifyingRef.current = false
      setSubmitting(false)
    }
  }

  const codeStep = otpSent && !editPhone
  const waitForNext = otpSent && !canResend
  /** Inde med den forkerte Google-konto, eller nummeret hører til en anden profil. */
  const logOut = async () => {
    leavingRef.current = true
    clearPendingPhoneSignup()
    clearSignupDraft()
    try { await signOut() } catch { /* siden skifter alligevel */ }
    navigate('/login', { replace: true })
  }

  /** Tilbage til oprettelsen med alt, man har udfyldt. `wrongPhone`: markøren står i telefonnummeret. */
  const backToSignup = (wrongPhone) => {
    clearPrefillPhone()
    navigate('/opret', { replace: true, state: wrongPhone ? { wrongPhone } : null })
  }
  /** Kom man fra "Log ind" uden at have skrevet sin kode, fører tilbage derhen igen. */
  const goBack = mode === 'phone_change'
    ? (editPhone ? () => setEditPhone(false) : null)
    : () => (readSignupDraft() ? backToSignup(false) : navigate('/login', { replace: true }))

  const total = signupSteps().length
  const captcha = mode === 'signup' && turnstileEnabled ? (
    <div id="verify-captcha" className="pm-trin-card pm-opret-konto">
      Bekræft, at du ikke er en robot
      <TurnstileWidget siteKey={turnstileSiteKey} onTokenChange={setCaptchaToken} resetNonce={captchaResetNonce} />
    </div>
  ) : null

  return (
    <main className="pm-root pm-brand pm-opret">
      <section className="pm-trin" aria-label="Bekræft dit telefonnummer">
        <TrinTop
          back={goBack ? <BackButton onBack={goBack} className="pm-trin-back" /> : null}
          step={total}
          total={total}
          count="Sidste"
          title={codeStep ? 'Skriv koden fra SMS’en' : 'Bekræft dit telefonnummer'}
          sub={codeStep
            ? `Vi har sendt 6 tal til ${showPhone(pendingPhone)}.`
            : mode === 'phone_change' ? 'Du får en kode på 6 tal på SMS.' : `Du får en kode på 6 tal på SMS til ${showPhone(pendingPhone)}.`}
        />
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault()
            void (codeStep ? verifyCode() : sendCode())
          }}
        >
          <div className="pm-trin-body">
            {codeStep ? (
              <>
                <div id="verify-otp" className="pm-trin-card">
                  <OtpBoxes
                    value={otpCode}
                    disabled={submitting}
                    invalid={codeInvalid}
                    focusFirstNonce={focusFirstNonce}
                    onChange={(v) => { setOtpCode(v); setErr(''); setCodeInvalid(false) }}
                    onComplete={(code) => { void verifyCode(code) }}
                  />
                </div>
                {info ? <p role="status" className="pm-opret-sendt">{info}</p> : null}
                {canResend ? captcha : null}
                <div className="pm-opret-links">
                  <button type="button" className="pm-auth-link" onClick={() => { void sendCode() }} disabled={submitting || !canResend}>
                    {canResend ? 'Send kode igen' : `Send ny kode om ${resendSeconds} s`}
                  </button>
                  <button type="button" className="pm-auth-link" onClick={() => (mode === 'phone_change' ? (setEditPhone(true), setErr('')) : backToSignup(true))}>
                    Forkert nummer? Ret det
                  </button>
                </div>
              </>
            ) : (
              <>
                {mode === 'phone_change' ? (
                  <div className="pm-trin-card pm-opret-felter">
                    <Felt
                      id="verify-phone"
                      label="Telefonnummer"
                      type="tel"
                      autoComplete="tel"
                      inputMode="tel"
                      placeholder="20 11 22 33"
                      value={phoneInput}
                      onChange={(e) => { setPhoneInput(e.target.value); setErr('') }}
                    />
                  </div>
                ) : null}
                {captcha}
              </>
            )}
            {mode === 'phone_change' ? (
              <div className="pm-opret-links">
                <button type="button" className="pm-auth-link" onClick={() => { void logOut() }}>Log ud</button>
              </div>
            ) : null}
            <PublicLegalFooter />
          </div>
          <footer className="pm-trin-foot">
            {err ? <p role="alert">{err}</p> : null}
            <button type="submit" className="pm-trin-next" disabled={submitting || (!codeStep && waitForNext)}>
              {codeStep
                ? (submitting ? 'Bekræfter…' : 'Bekræft')
                : submitting ? 'Sender…' : waitForNext ? `Send igen om ${resendSeconds} s` : 'Send SMS-kode'}
            </button>
          </footer>
        </form>
      </section>
    </main>
  )
}
