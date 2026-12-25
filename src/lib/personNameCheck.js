import { plainNameText } from './personNameCase.js';

/**
 * Er navnet i oprettelsen et rigtigt navn? Hellere et mærkeligt navn for meget end en spiller, der
 * ikke kan komme ind: "Mads P. Holm", "Sean O’Brien", "Jan Smrž" og "Ib Ø" skal alle igennem.
 * Kun det, der tydeligt er slået ind på må og få, bliver stoppet, og så siger appen hvorfor.
 */
const MAX_LENGTH = 50;

/** Ét bogstav er et helt navn, når det er Ø eller Å (findes i Danmark) eller et andet alfabet. "H" er en forkortelse. */
const ONE_LETTER_NAME = /^(?:[øå]|\P{Script=Latin})$/iu;

function looksLikeKeyboardMash(word) {
  if (/(.)\1{3,}/u.test(word)) return true;
  // Accenter fjernes, så "Kristjánsdóttir" også har vokaler. Andre alfabeter kan reglen ikke læse.
  const letters = word.normalize('NFD').replace(/[^\p{L}]/gu, '').toLowerCase();
  if (letters.length < 6 || /[^\p{Script=Latin}]/u.test(letters)) return false;
  const vowels = (letters.match(/[aeiouyæøœ]/g) || []).length;
  return vowels === 0 || vowels / letters.length < 0.12;
}

/** @param {unknown} raw @param {'fornavn' | 'efternavn'} which @returns {string} tom, når navnet er i orden */
export function nameFieldError(raw, which) {
  const name = plainNameText(raw);
  if (!name) return `Skriv dit ${which}.`;
  if (name.length > MAX_LENGTH) return `Højst ${MAX_LENGTH} tegn.`;
  if (!/^\p{L}[\p{L}\p{M}'. -]*$/u.test(name)) return 'Brug kun bogstaver.';
  const words = name.split(' ');
  if (!words.some((word) => (word.match(/\p{L}/gu) || []).length > 1) && !ONE_LETTER_NAME.test(name)) {
    return `Skriv hele dit ${which}.`;
  }
  return words.some(looksLikeKeyboardMash) ? 'Skriv dit rigtige navn.' : '';
}
