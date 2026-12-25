/** Små ord midt i et navn: "Mia de la Cruz" og "Rasmus von der Holm". */
const SMALL_WORDS = new Set(['af', 'bin', 'de', 'del', 'den', 'der', 'ibn', 'la', 'van', 'von', 'zu']);

const lower = (s) => s.toLocaleLowerCase('da');
const upper = (s) => s.toLocaleUpperCase('da');

/** Telefonens skrå apostrof, lange bindestreger og usynlige tegn: "D’Angelo" → "D'Angelo". */
export function plainNameText(value) {
  return String(value ?? '')
    .normalize('NFC')
    .replace(/[\u2018\u2019\u201B\u02BC\u0060\u00B4]/g, "'")
    .replace(/[\u2010-\u2015\u2212]/g, '-')
    .replace(/[\u00AD\u200B-\u200F\u2060\uFEFF]/g, '')
    .trim()
    .replace(/\s+/g, ' ');
}

/**
 * Stort begyndelsesbogstav i hvert navn, når det er skrevet med lutter små eller store bogstaver.
 * Har man selv blandet dem, bliver det stående: "Ronald McDonald" og "Jens MacLeod".
 *
 * @param {unknown} value
 * @param {{ lastName?: boolean }} [opts] kun efternavnet: så må det begynde med et lille ord ("von Holm")
 */
export function toPersonNameCase(value, { lastName = false } = {}) {
  const words = plainNameText(value).split(' ').filter(Boolean);
  return words.map((word, i) => {
    const inside = i < words.length - 1 && (i > 0 || lastName);
    if (inside && word === lower(word) && SMALL_WORDS.has(word)) return word;
    return word.split('-').map((part) => part.split("'").map(titlePart).join("'")).join('-');
  }).join(' ');
}

function titlePart(part) {
  const chars = Array.from(part);
  const isLower = part === lower(part);
  const isUpper = part === upper(part);
  if (!isLower && !isUpper) return upper(chars[0]) + chars.slice(1).join('');
  // "JP" og "P." er forbogstaver, men "BO" er et navn.
  if (isUpper && (chars.length < 2 || (chars.length === 2 && !/[AEIOUYÆØÅ]/.test(part)))) return part;
  return part && upper(chars[0]) + lower(chars.slice(1).join(''));
}
