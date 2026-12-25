import { LEGAL_INFO } from './legalInfo.js';

/** Ældste fødselsår, databasen tager imod. */
const MIN_BIRTH_YEAR = 1920;

export const MONTH_NAMES = ['Januar', 'Februar', 'Marts', 'April', 'Maj', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'December'];

/**
 * Tjek en fødselsdato, før den sendes til databasen.
 *
 * Uden dette kunne man vælge 31. februar, og et år uden for 1920-2015 blev afvist af
 * databasen med en fejl, ingen kunne forstå (eller profilens felter gik tabt uden besked).
 *
 * @param {{ year?: string|number|null, month?: string|number|null, day?: string|number|null }} parts
 * @param {{ today?: Date, requireDayAndMonth?: boolean }} [options]
 * @returns {string} Fejltekst på dansk, eller '' når datoen er i orden.
 */
export function birthDateProblem(parts, { today = new Date(), requireDayAndMonth = true } = {}) {
  const yearText = String(parts?.year ?? '').trim();
  const month = Number(parts?.month) || 0;
  const day = Number(parts?.day) || 0;
  if (!yearText || (requireDayAndMonth && (!month || !day))) return 'Udfyld din fødselsdato.';

  const year = Number(yearText);
  if (!/^\d{4}$/.test(yearText) || year < MIN_BIRTH_YEAR || year > today.getFullYear()) {
    return `Skriv dit fødselsår med fire tal, fx 1990.`;
  }

  let age = today.getFullYear() - year;
  if (month && day) {
    const date = new Date(year, month - 1, day);
    if (date.getMonth() !== month - 1 || date.getDate() !== day) {
      return 'Den dato findes ikke. Tjek dag og måned.';
    }
    const hadBirthday =
      today.getMonth() + 1 > month || (today.getMonth() + 1 === month && today.getDate() >= day);
    if (!hadBirthday) age -= 1;
  }
  if (age < LEGAL_INFO.minAgeYears) {
    return `Du skal være mindst ${LEGAL_INFO.minAgeYears} år for at bruge ${LEGAL_INFO.brand}.`;
  }
  return '';
}
