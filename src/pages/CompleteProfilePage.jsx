import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/AuthContext';
import { supabase } from '../lib/supabase';
import { theme } from '../lib/platformTheme';
import { btnNavy, fieldHint, obInput, obLabel } from '../lib/onboardingStyles';
import { AuthShell } from '../components/AuthShell';
import { CityPlaceSearchField } from '../components/CityPlaceSearchField';
import {
  isValidCityPlace,
  hasIncompleteCityProfile,
  resolveCityPlaceFromName,
} from '../lib/dawaPlaceSearch';
import { isValidSignupEmail, isValidSignupPhone, normalizeSignupPhone, PHONE_HELP } from '../lib/validationHelpers';
import { mapAuthErrorMessage } from '../lib/authErrorMessages';
import { mapUserFacingError } from '../lib/userFacingErrors';
import { clearSignupEmailTaken, signupEmailTaken, writePendingSignupEmail } from '../lib/signupEmailPending';
import {
  getLoginCompletenessGaps,
  writePrefillPhone,
} from '../lib/profileCompleteness';
import { isPhoneVerificationExempt } from '../lib/phoneVerification';
import { scrollToFieldById } from '../lib/formValidationScroll';

export function CompleteProfilePage() {
  const navigate = useNavigate();
  const { user, profile, phoneVerificationExempt, updateProfile, signOut } = useAuth();
  const phoneExempt = isPhoneVerificationExempt(user, profile, phoneVerificationExempt);
  const gaps = useMemo(
    () => getLoginCompletenessGaps(user, profile, { phoneExempt }),
    [user, profile, phoneExempt],
  );

  const [email, setEmail] = useState('');
  const takenEmail = signupEmailTaken();
  const [phone, setPhone] = useState('');
  const [place, setPlace] = useState(null);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');

  const incompleteCity = hasIncompleteCityProfile(profile);
  const cityReady = isValidCityPlace(place);
  const emailReady = isValidSignupEmail(email);
  const phoneReady = isValidSignupPhone(phone);
  const canSubmit =
    (!gaps.email || emailReady)
    && (!gaps.phone || phoneReady)
    && (!gaps.city || cityReady || incompleteCity);

  const handleSubmit = async () => {
    if (gaps.email && !isValidSignupEmail(email)) {
      setErr('Tjek din e-mail. Den skal ligne navn@mail.dk.');
      scrollToFieldById('complete-email');
      return;
    }
    if (gaps.phone && !isValidSignupPhone(phone)) {
      setErr(PHONE_HELP);
      scrollToFieldById('complete-phone');
      return;
    }

    setSaving(true);
    setErr('');
    try {
      let cityPlace = place;
      if (gaps.city && !isValidCityPlace(cityPlace) && incompleteCity) {
        cityPlace = await resolveCityPlaceFromName(profile.city);
        if (!isValidCityPlace(cityPlace)) {
          setErr('Vælg din by fra listen, så vi kan vise afstand til andre makkere.');
          scrollToFieldById('complete-city');
          return;
        }
        setPlace(cityPlace);
      }
      if (gaps.city) {
        if (!isValidCityPlace(cityPlace)) {
          setErr('Vælg din by fra listen.');
          scrollToFieldById('complete-city');
          return;
        }
        await updateProfile({
          city: cityPlace.city,
          latitude: cityPlace.latitude,
          longitude: cityPlace.longitude,
        });
      }

      const normalizedPhone = gaps.phone ? normalizeSignupPhone(phone) : '';
      if (normalizedPhone) writePrefillPhone(normalizedPhone);

      if (gaps.email) {
        const normalizedEmail = email.trim().toLowerCase();
        const { error } = await supabase.auth.updateUser({ email: normalizedEmail });
        if (error) throw error;
        clearSignupEmailTaken();
        writePendingSignupEmail({
          email: normalizedEmail,
          phone: normalizedPhone || user?.phone || undefined,
        });
        try {
          await supabase.from('profiles').update({ email: normalizedEmail }).eq('id', user.id);
        } catch {
          /* email-kolonnen er skjult for API — ignorér */
        }
        // Er telefonen bekræftet, er man inde, og e-mailen bekræftes senere (som ved oprettelsen).
        if (!user.phone_confirmed_at) {
          navigate('/opret/bekraeft-email', {
            replace: true,
            state: { email: normalizedEmail, phone: normalizedPhone || '' },
          });
        }
        return;
      }

      if (gaps.phone) {
        navigate('/opret/bekraeft-telefon', {
          replace: true,
          state: { prefillPhone: normalizedPhone },
        });
      }
      // By gemt: routing sender videre når profilen er opdateret.
    } catch (e) {
      const raw = String(e?.message || '');
      const authMapped = mapAuthErrorMessage(raw, 'forgot');
      setErr(
        authMapped !== raw
          ? authMapped
          : mapUserFacingError(e, 'Kunne ikke gemme. Prøv igen.'),
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <AuthShell title="Færdiggør din profil" text="Vi mangler lige lidt, før du er inde.">
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void handleSubmit();
        }}
      >
        {gaps.email ? (
          <>
            {takenEmail ? (
              <p role="status" className="pm-auth-note" style={{ margin: '0 0 16px' }}>
                <strong style={{ color: theme.text, overflowWrap: 'anywhere' }}>{takenEmail}</strong> bruges allerede på en anden profil.
                Er den din, så log ud nederst på siden, og log ind på den. Ellers skriv en anden e-mail her.
              </p>
            ) : null}
            <label htmlFor="complete-email" style={obLabel}>E-mail</label>
            <input
              id="complete-email"
              type="email"
              autoCapitalize="none"
              autoComplete="email"
              inputMode="email"
              value={email}
              onChange={(e) => { setEmail(e.target.value); setErr(''); }}
              placeholder="navn@mail.dk"
              style={{ ...obInput, marginBottom: 16 }}
            />
          </>
        ) : null}

        {gaps.phone ? (
          <>
            <label htmlFor="complete-phone" style={obLabel}>Telefonnummer</label>
            <input
              id="complete-phone"
              type="tel"
              autoComplete="tel"
              inputMode="tel"
              value={phone}
              onChange={(e) => { setPhone(e.target.value); setErr(''); }}
              placeholder="20112233"
              style={{ ...obInput, marginBottom: 6 }}
            />
            <p style={{ ...fieldHint, margin: '0 0 16px' }}>
              Du får en kode på SMS bagefter.
            </p>
          </>
        ) : null}

        {gaps.city ? (
          <div id="complete-city" style={{ marginBottom: 16 }}>
            <label htmlFor="complete-city-input" style={obLabel}>
              By
            </label>
            <p style={{ ...fieldHint, margin: '0 0 8px' }}>
              {incompleteCity
                ? `Du har skrevet "${profile.city}". Vælg byen på listen, så vi ved, hvor den ligger.`
                : 'Så finder vi spillere, kampe og baner i nærheden. Vi bruger ikke GPS.'}
            </p>
            <CityPlaceSearchField
              id="complete-city-input"
              required
              value={place}
              onChange={setPlace}
              seedQuery={profile?.city || ''}
              inputStyle={obInput}
              placeholder="Søg efter by eller postnummer…"
            />
          </div>
        ) : null}

        <div role="alert">
          {err ? (
            <p style={{ color: theme.red, fontSize: 14, fontWeight: 600, marginBottom: 14, lineHeight: 1.45 }}>{err}</p>
          ) : null}
        </div>

        <button
          type="submit"
          disabled={saving || !canSubmit}
          style={{ ...btnNavy, opacity: saving || !canSubmit ? 0.55 : 1 }}
        >
          {saving ? 'Gemmer…' : 'Gem og fortsæt'}
        </button>
      </form>
      <button
        type="button"
        className="pm-auth-link"
        onClick={async () => {
          clearSignupEmailTaken();
          try { await signOut(); } catch { /* ignore */ }
          navigate('/login', { replace: true });
        }}
      >
        Log ud
      </button>
    </AuthShell>
  );
}
