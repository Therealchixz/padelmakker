/**
 * Hjælpetekster til tom-tilstande under Kampe — opret via Spil-knappen i menuen.
 */

export const KAMPE_CREATE_SPIL_HINT = {
  padel: 'Tryk på Spil i menuen for at oprette en kamp.',
  americano: 'Tryk på Spil i menuen for at oprette en Americano/Mexicano.',
  liga: 'Tryk på Spil i menuen for at oprette en liga.',
};

/** Når kanalen har egen opret-knap (fx standalone Liga-fane). */
export const KAMPE_CREATE_STANDALONE_HINT = {
  liga: 'Tryk på Opret liga øverst for at oprette en ny liga.',
  americano: 'Tryk på Opret Americano/Mexicano øverst for at komme i gang.',
};

export function kampeCreateHint(channel, { embedInKampe = true } = {}) {
  if (embedInKampe) return KAMPE_CREATE_SPIL_HINT[channel] || '';
  return KAMPE_CREATE_STANDALONE_HINT[channel] || KAMPE_CREATE_SPIL_HINT[channel] || '';
}
