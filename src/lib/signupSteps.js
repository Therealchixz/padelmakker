import { birthDateProblem } from './birthDate.js';
import { isValidCityPlace } from './dawaPlaceSearch.js';
import { nameFieldError } from './personNameCheck.js';
import { isValidProfileRegion } from './profileUtils.js';
import { isValidSignupEmail, isValidSignupPhone } from './validationHelpers.js';

/**
 * Spørgsmålene i oprettelsen (ejeren 25. dec. 2026): ét ad gangen, og til sidst "Sådan ser de andre
 * dig". Er man fritaget for SMS-koden, er der intet at skrive under "Hvordan vil du logge ind?".
 */
export const signupSteps = ({ phoneExempt = false } = {}) => (
  ['navn', ...(phoneExempt ? [] : ['login']), 'niveau', 'sted', 'overblik']
);

/** Fejlen ved fødselsdatoen, når alle tre felter er udfyldt. */
export function birthDateErrorIn(form) {
  const filled = form.birth_year.length === 4 && form.birth_month !== '' && form.birth_day !== '';
  return filled ? birthDateProblem({ year: form.birth_year, month: form.birth_month, day: form.birth_day }) : '';
}

/** Fejlen under et navn, der er skrevet, men ikke kan bruges. Et tomt felt nævnes over knappen. */
export const nameErrorsIn = (form) => ({
  first: form.first_name.trim() ? nameFieldError(form.first_name, 'fornavn') : '',
  last: form.last_name.trim() ? nameFieldError(form.last_name, 'efternavn') : '',
});

/** Det, der mangler på et trin, før man kan komme videre. */
export function missingInStep(step, form, { oauthSession = false, phoneExempt = false, acceptedTerms = false } = {}) {
  const missing = [];

  if (step === 'navn') {
    if (nameFieldError(form.first_name, 'fornavn') || nameFieldError(form.last_name, 'efternavn')) missing.push('fornavn og efternavn');
    if (form.birth_year.length !== 4 || !form.birth_month || !form.birth_day || birthDateErrorIn(form)) missing.push('gyldig fødselsdato');
  }

  if (step === 'login') {
    if (!phoneExempt && !isValidSignupPhone(form.phone)) missing.push('gyldigt telefonnummer');
    if (!oauthSession) {
      if (!isValidSignupEmail(form.email)) missing.push('gyldig e-mail');
      if (form.password.length < 8) missing.push('adgangskode på mindst 8 tegn');
    }
  }

  if (step === 'niveau' && (form.levelNumeric == null || !Number.isFinite(Number(form.levelNumeric)))) missing.push('niveau');

  // Dage og tidspunkter er valgfri. De kan altid sættes på profilen.
  if (step === 'sted') {
    if (!isValidCityPlace(form)) missing.push('by');
    else if (!isValidProfileRegion(form.area)) missing.push('region');
  }

  if (step === 'overblik') {
    if (!form.court_side) missing.push('side på banen');
    if (!form.style) missing.push('spillestil');
    if (!acceptedTerms) missing.push('accept af vilkår og privatlivspolitik');
  }

  return missing;
}

const WRITE = {
  'fornavn og efternavn': 'dit fulde navn',
  'gyldig fødselsdato': 'din fødselsdato',
  'gyldigt telefonnummer': 'dit telefonnummer',
  'gyldig e-mail': 'din e-mail',
  'adgangskode på mindst 8 tegn': 'en adgangskode på mindst 8 tegn',
};
const PICK = {
  niveau: 'dit niveau',
  by: 'din by på listen',
  region: 'din region',
  'side på banen': 'side på banen',
  spillestil: 'spillestil',
};

const list = (words) => [words.slice(0, -1).join(', '), words.at(-1)].filter(Boolean).join(' og ');
const sentence = (verb, words) => (words.length ? `${verb} ${list(words)}.` : '');

/** Fx "Skriv dit telefonnummer og din e-mail." Står over knappen, når man har prøvet at gå videre. */
export function missingText(missing) {
  return [
    sentence('Skriv', missing.map((m) => WRITE[m]).filter(Boolean)),
    sentence('Vælg', missing.map((m) => PICK[m]).filter(Boolean)),
    missing.includes('accept af vilkår og privatlivspolitik') ? 'Sæt flueben ved handelsbetingelserne.' : '',
  ].filter(Boolean).join(' ');
}
