import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { URL } from 'node:url';

const read = (path) => readFile(new URL(`../../${path}`, import.meta.url), 'utf8');

test('log ind er kort: én e-mail, én adgangskode med vis/skjul, og læk-tjek ved Næste', async () => {
  const page = await read('src/pages/OnboardingPage.jsx');
  const steps = await read('src/components/opret/ProfilTrin.jsx');
  const reminder = await read('src/components/EmailConfirmReminder.jsx');

  // Ejeren 4. nov. 2026: "Kortere trin 1". Gentag-felterne er væk.
  assert.doesNotMatch(page + steps, /email_confirm/);
  assert.doesNotMatch(page + steps, /password_confirm/);
  assert.match(steps, /Vis adgangskode/);
  assert.match(steps, /Skjul adgangskode/);
  // Fejl vises først, når feltet er forladt.
  assert.match(steps, /onBlur=\{\(\) => touch\('email'\)\}/);
  assert.match(page, /touched\.email &&/);
  // Lækket adgangskode fanges, hvor den skrives, ikke først ved oprettelsen.
  assert.match(page, /step === 'login' && !oauthSession && breachCheckedPasswordRef\.current !== form\.password/);
  assert.match(steps, /autoComplete="bday-day"/);
  // En tastefejl i e-mailen kan rettes bagefter inde i appen.
  assert.match(reminder, /Forkert e-mail\? Ret den/);
  assert.match(reminder, /supabase\.auth\.updateUser\(\{ email: next \}\)/);
});

test('oprettelsen er ét spørgsmål ad gangen i samme ramme som Opret kamp', async () => {
  const page = await read('src/pages/OnboardingPage.jsx');
  const steps = await read('src/components/opret/ProfilTrin.jsx');

  // Ejeren 25. dec. 2026: ét spørgsmål ad gangen, og til sidst "Sådan ser de andre dig".
  assert.match(page, /<OpretTrin/);
  for (const title of ['Hvad hedder du?', 'Hvordan vil du logge ind?', 'Hvor godt spiller du?', 'Hvor og hvornår spiller du?', 'Sådan ser de andre dig']) {
    assert.ok(page.includes(`'${title}'`), title);
  }
  assert.match(steps, /LEVEL_CARDS/);
  assert.match(steps, /vises ikke offentligt/i);
  // Ejeren 24. sep. 2026: man skal selv kunne skrive sit niveau (fx 3.5).
  assert.match(steps, />Skriv det selv</);
  // Dage og tider kan ses og rettes på overblikket.
  assert.match(steps, /label="Du kan spille"[^>]*onClick=\{\(\) => edit\('sted'\)\}/);
});

test('signup confirmation page gives clear next steps and troubleshooting', async () => {
  const confirmationPage = await read('src/pages/SignupEmailSentPage.jsx');

  assert.match(confirmationPage, /samme browser/i);
  assert.match(confirmationPage, /24 timer/i);
  assert.match(confirmationPage, /spam/i);
  assert.match(confirmationPage, /kan du logge ind/i);
});

test('hvert trin begynder øverst', async () => {
  const frame = await read('src/components/opret/OpretTrin.jsx');
  assert.match(frame, /window\.scrollTo\(0, 0\)/);
});
