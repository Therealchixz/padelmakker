/** Spørgsmålene i oprettelsen (ejeren 25. dec. 2026): hvad der skal være udfyldt, og hvad der står, når noget mangler. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { birthDateErrorIn, missingInStep, missingText, signupSteps } from '../../src/lib/signupSteps.js';
import { resolveOnboardingFieldIdFromMissing } from '../../src/lib/formValidationScroll.js';

const EMPTY = { first_name: '', last_name: '', email: '', phone: '', password: '', levelNumeric: null, style: '', court_side: '', area: '', city: '', latitude: null, longitude: null, birth_year: '', birth_month: '', birth_day: '' };
const FULL = { ...EMPTY, first_name: 'Nanna', last_name: 'Prøvesen', birth_day: '14', birth_month: '5', birth_year: '1991', phone: '20 11 22 33', email: 'nanna@eksempel.dk', password: 'PadelProeve-77x', levelNumeric: 3, city: 'Valby', latitude: 55.66, longitude: 12.51, area: 'Hovedstaden', court_side: 'Højre side', style: 'Offensiv' };
const all = (form, opts) => signupSteps(opts).flatMap((s) => missingInStep(s, form, opts));

test('er man fritaget for SMS-koden, spørges der ikke om, hvordan man vil logge ind', () => {
  assert.deepEqual(signupSteps(), ['navn', 'login', 'niveau', 'sted', 'overblik']);
  assert.deepEqual(signupSteps({ phoneExempt: true }), ['navn', 'niveau', 'sted', 'overblik']);
});

test('alt udfyldt: intet mangler', () => {
  assert.deepEqual(all(FULL, { acceptedTerms: true }), []);
  // Et valgt niveau på 0,5 er også et svar.
  assert.deepEqual(missingInStep('niveau', { ...FULL, levelNumeric: 0.5 }), []);
});

test('intet udfyldt: hvert trin siger, hvad der mangler, og siden kan finde feltet', () => {
  const missing = all(EMPTY, {});
  assert.deepEqual(missing, ['fornavn og efternavn', 'gyldig fødselsdato', 'gyldigt telefonnummer', 'gyldig e-mail', 'adgangskode på mindst 8 tegn', 'niveau', 'by', 'side på banen', 'spillestil', 'accept af vilkår og privatlivspolitik']);
  for (const m of missing) {
    assert.ok(resolveOnboardingFieldIdFromMissing([m]), m);
    assert.notEqual(missingText([m]), '', m);
  }
});

test('med Google mangler kun telefonnummeret', () => {
  assert.deepEqual(missingInStep('login', EMPTY, { oauthSession: true }), ['gyldigt telefonnummer']);
});

test('byen skal være valgt på listen, og kendes regionen ikke, skal den vælges', () => {
  assert.deepEqual(missingInStep('sted', { ...FULL, latitude: null, longitude: null }), ['by']);
  assert.deepEqual(missingInStep('sted', { ...FULL, area: '' }), ['region']);
});

test('dage og tidspunkter er valgfri', () => {
  assert.deepEqual(missingInStep('sted', { ...FULL, available_days: [], availability: [] }), []);
});

test('under 16 år: fejlen vises først, når hele datoen er skrevet', () => {
  const young = String(new Date().getFullYear() - 10);
  assert.equal(birthDateErrorIn({ ...FULL, birth_year: young.slice(0, 2) }), '');
  assert.match(birthDateErrorIn({ ...FULL, birth_year: young }), /mindst 16 år/);
  assert.deepEqual(missingInStep('navn', { ...FULL, birth_year: young }), ['gyldig fødselsdato']);
});

test('teksten er en almindelig sætning', () => {
  assert.equal(missingText(['gyldigt telefonnummer', 'gyldig e-mail', 'adgangskode på mindst 8 tegn']), 'Skriv dit telefonnummer, din e-mail og en adgangskode på mindst 8 tegn.');
  assert.equal(missingText(['side på banen', 'spillestil', 'accept af vilkår og privatlivspolitik']), 'Vælg side på banen og spillestil. Sæt flueben ved handelsbetingelserne.');
  assert.equal(missingText(['by']), 'Vælg din by på listen.');
  assert.equal(missingText([]), '');
});
