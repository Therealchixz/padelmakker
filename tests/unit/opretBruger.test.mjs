/** Oprettelse af en bruger (gennemgang 25. dec. 2026): svarene må ikke forsvinde, og ingen må sidde fast. */
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const store = new Map();
globalThis.sessionStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => { store.set(String(k), String(v)); },
  removeItem: (k) => { store.delete(k); },
};
beforeEach(() => store.clear());

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const { normalizeSignupPhone, isValidSignupPhone } = await import('../../src/lib/validationHelpers.js');
const { regionForPostnummer } = await import('../../src/lib/regionForPlace.js');
const { buildOnboardingProfileRowPatch } = await import('../../src/lib/profileUtils.js');
const { insertWithFreeEmail } = await import('../../src/lib/profileBootstrapPolicy.js');
const { isPhoneNotConfirmed, isWrongCode, mapAuthErrorMessage } = await import('../../src/lib/authErrorMessages.js');
const draft = await import('../../src/lib/signupDraft.js');

test('telefonnummer: 8 cifre eller et udenlandsk nummer med landekode', () => {
  for (const ok of ['20112233', '20 11 22 33', '+45 20112233', '4520112233', '0045 20 11 22 33']) {
    assert.equal(normalizeSignupPhone(ok), '+4520112233', ok);
  }
  assert.equal(normalizeSignupPhone('+46 70 112 23 34'), '+46701122334');
  for (const bad of ['', '2011223', '201122334', '10112233', '+45 2011223', '+45201122334', 'abc', '+123']) {
    assert.equal(isValidSignupPhone(bad), false, bad);
  }
});

test('landsdel ud fra postnummeret', () => {
  assert.equal(regionForPostnummer('0800'), 'Hovedstaden');
  assert.equal(regionForPostnummer(2670), 'Sjælland');
  assert.equal(regionForPostnummer(7100), 'Sydjylland');
  assert.equal(regionForPostnummer(7130), 'Østjylland');
  assert.equal(regionForPostnummer(3700), 'Bornholm');
  assert.equal(regionForPostnummer('ukendt'), '');
});

const answers = {
  onboarding_completed: true, full_name: 'Nanna Prøvesen', birth_year: 1991, area: 'Hovedstaden', city: 'Valby',
  latitude: 55.66, longitude: 12.5, availability: ['Aftener'], available_days: ['tue', 'thu'], level: 3,
};

test('dage og byens placering følger med fra oprettelsen til profilen', () => {
  const fresh = buildOnboardingProfileRowPatch(answers, null);
  assert.deepEqual(fresh.available_days, ['tue', 'thu']);
  assert.equal(fresh.latitude, 55.66);
  assert.equal(fresh.longitude, 12.5);

  const saved = { full_name: 'Nanna Prøvesen', birth_year: 1991, area: 'Hovedstaden', city: 'Valby', availability: ['Aftener'] };
  assert.deepEqual(buildOnboardingProfileRowPatch(answers, saved), {
    available_days: ['tue', 'thu'], city: 'Valby', latitude: 55.66, longitude: 12.5,
  }, 'er resten på plads, lægges kun det manglende ind');
  assert.equal(buildOnboardingProfileRowPatch(answers, { ...saved, available_days: ['mon'], latitude: 55.6, longitude: 12.4 }), null,
    'egne nyere svar bliver ikke rørt');
  assert.equal(buildOnboardingProfileRowPatch({ ...answers, onboarding_applied_to_profile: true }, saved), null);
});

test('e-mailen er på en anden profil: man får stadig sin egen profil', async () => {
  const tried = [];
  const insert = async (email) => {
    tried.push(email);
    return email === 'optaget@eksempel.dk' ? { data: null, error: { code: '23505' } } : { data: { email }, error: null };
  };
  const taken = await insertWithFreeEmail(insert, 'optaget@eksempel.dk', 'u1');
  assert.deepEqual(taken, { data: { email: 'user+u1@local.invalid' }, error: null, emailTaken: true });
  assert.equal((await insertWithFreeEmail(insert, 'fri@eksempel.dk', 'u2')).emailTaken, false);
  await insertWithFreeEmail(insert, '', 'u3');
  assert.deepEqual(tried, ['optaget@eksempel.dk', 'user+u1@local.invalid', 'fri@eksempel.dk', 'user+u3@local.invalid'],
    'to profiler kan heller ikke begge have en tom e-mail');
  const down = await insertWithFreeEmail(async () => ({ data: null, error: { code: '500' } }), 'a@b.dk', 'u4');
  assert.equal(down.error.code, '500', 'andre fejl skjules ikke');
});

test('kladden huskes i fanen, men adgangskoden gemmes aldrig', () => {
  draft.saveSignupDraft({ form: { first_name: 'Nanna', password: 'Hemmelig-77x' }, step: 2 });
  assert.doesNotMatch([...store.values()].join(), /Hemmelig/);
  assert.deepEqual(draft.readSignupDraft(), { form: { first_name: 'Nanna', password: 'Hemmelig-77x' }, step: 2 });
  assert.equal(draft.readSignupDraft('google-1').form.first_name, 'Nanna', 'skifter man til Google, følger den med');
  draft.saveSignupDraft({ form: { first_name: 'Gustav' }, step: 1, userId: 'google-1' });
  assert.equal(draft.readSignupDraft('google-2'), null, 'en andens svar vises ikke');
  draft.clearSignupDraft();
  assert.equal(draft.readSignupDraft('google-1'), null);
  assert.equal(draft.rememberedPassword(), '');
});

test('begynder man forfra med samme nummer, er det de nyeste svar, der gælder', () => {
  const user = { phone: '4520112233', user_metadata: { city: 'Aarhus', level: 2 } };
  assert.deepEqual(draft.signupAnswers(user), { city: 'Aarhus', level: 2 });
  draft.writePendingPhoneSignup({ phone: '+4520112233', email: ' ny@eksempel.dk ', answers: { city: 'Valby' } });
  assert.deepEqual(draft.signupAnswers(user), { city: 'Valby', level: 2 });
  assert.deepEqual(draft.signupAnswers({ ...user, phone: '4520112234' }), { city: 'Aarhus', level: 2 });
  assert.equal(draft.readPendingPhoneSignup().email, 'ny@eksempel.dk');
  assert.ok(draft.readPendingPhoneSignup().sentAt > 0);
  draft.clearPendingPhoneSignup();
  assert.equal(draft.readPendingPhoneSignup(), null);
});

test('fejl: forkert kode er ikke det samme som manglende forbindelse', () => {
  assert.equal(isWrongCode({ code: 'otp_expired', message: 'Token has expired or is invalid' }), true);
  assert.equal(isWrongCode({ message: 'Failed to fetch' }), false);
  assert.equal(isPhoneNotConfirmed({ message: 'Phone not confirmed' }), true);
  assert.equal(isPhoneNotConfirmed({ message: 'Invalid login credentials' }), false);
  assert.equal(mapAuthErrorMessage('For security purposes, you can only request this after 42 seconds.'), 'Vent 42 sekunder, og prøv igen.');
  assert.match(mapAuthErrorMessage('phone_exists', 'signup'), /findes allerede en profil med det telefonnummer/);
});

test('ingen blindgyder i oprettelsen', () => {
  const auth = read('src/lib/AuthContext.jsx');
  assert.match(auth, /identities\?*\.length === 0/, 'et optaget nummer får ingen SMS, så det skal siges');
  assert.match(read('src/pages/LoginPage.jsx'), /isPhoneNotConfirmed\(/, 'uden bekræftet nummer sendes man til koden');
  const code = read('src/pages/PhoneVerificationPage.jsx');
  assert.match(code, /Forkert nummer\? Ret det/);
  assert.doesNotMatch(code, /navigate\(['"]\/dashboard/, 'så et link til en kamp stadig ender på kampen');
  const form = read('src/pages/OnboardingPage.jsx');
  assert.match(form, /if \(finishingRef\.current\) return;/, 'dobbelttryk opretter kun én gang');
  assert.match(form, /regionForPlace\(/, 'landsdelen udfyldes ud fra byen');
  assert.match(form, /const alreadySent = waiting\?\.phone === normalizedPhone;/, 'tilbage fra koden: ingen ny SMS til samme nummer');
  assert.match(form, /if \(alreadySent\) \{\s+writePendingPhoneSignup\(\{ phone: normalizedPhone, email, answers, sentAt: waiting\.sentAt \}\);/, 'men de nye svar gemmes');
});
