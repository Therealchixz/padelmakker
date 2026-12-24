/**
 * Brugertekster for det fælles turneringssystem (Americano + Mexicano).
 * DB/API bruger stadig americano_* — kun labels her.
 *
 * ELO-ordbog (brug overalt i UI):
 * - TWO_V_TWO_ELO_LABEL = "2v2-ELO"
 * - TOURNAMENT_ELO_LABEL = "Turnerings-ELO" (Americano + Mexicano)
 */

import { namesText } from './americanoPlayers.js';
import { countLabel } from './danishCount.js';

/** Almindelig 2v2-kamp-rating */
export const TWO_V_TWO_ELO_LABEL = '2v2-ELO';

export const TOURNAMENT_SECTION_LABEL = 'Americano/Mexicano';
export const TOURNAMENT_KAMPE_TAB_LABEL = 'Americano/Mexicano';
/** Americano + Mexicano (adskilt fra 2v2-ELO) */
export const TOURNAMENT_ELO_LABEL = 'Turnerings-ELO';
export const TOURNAMENT_MODE_LABEL = 'Americano/Mexicano';
export const TOURNAMENT_RANKING_LABEL = 'Turnerings-rangliste';

export const TOURNAMENT_EMPTY = {
  // Uden "lige nu": så står den på én linje ved siden af Filter, som på 2v2 og Liga.
  noneOpen: 'Ingen åbne turneringer',
  createPrompt: 'Opret den første, og del linket med dem, du vil spille med.',
  createButton: 'Opret Americano/Mexicano',
};

export const TOURNAMENT_LOADING = 'Henter turneringer';
export const TOURNAMENT_LOAD_ERROR_TITLE = 'Kunne ikke hente turneringerne';
export const TOURNAMENT_LOGIN_REQUIRED = 'Log ind for at se turneringer og melde dig til.';

/** "Sådan fungerer Americano & Mexicano" under listen. */
export const AMERICANO_RULES = [
  'Americano er til hurtigt og hyggeligt spil med mange korte kampe.',
  'Du har ikke en fast makker. I spiller 2 mod 2, og du får nye makkere og modstandere fra runde til runde.',
  'En kamp spilles til et fast antal point (fx 16, 24 eller 32). Hvert point tæller med.',
  'Alle spiller for sig selv: dine point fra kampene lægges sammen, og den med flest point vinder.',
  'Americano: hele planen laves, når turneringen starter, så alle kampe er kendt på forhånd.',
  'Mexicano: efter hver runde sættes I sammen ud fra stillingen (nr. 1 og 4 mod nr. 2 og 3), så kampene bliver jævne. Har I lige spillet sammen, byttes der om.',
  'Der er 4 spillere på hver bane. Er I flere, sidder nogen over i hver runde.',
];

export const TOURNAMENT_ELO_GRAPH_LABEL = 'Turnerings-ELO';
export const TOURNAMENT_ELO_GRAPH_EMPTY =
  'Afslut mindst 2 Americano/Mexicano for at se din Turnerings-ELO-graf.';
export const TOURNAMENT_DATA_SOURCE = 'Datakilde: Americano og Mexicano';

export const TOURNAMENT_RANKING_ALL_TIME = 'Samlet Turnerings-ELO';
export const TOURNAMENT_RANKING_EMPTY_WEEK = 'Ingen Americano/Mexicano denne uge endnu';
export const TOURNAMENT_RANKING_EMPTY_MONTH = 'Ingen Americano/Mexicano denne måned endnu';
export const TOURNAMENT_RANKING_CTA = 'Spil en Americano eller Mexicano til ende, så kommer du på listen.';

export const TOURNAMENT_FORM_HINT =
  'Vælg Americano (færdig rundeplan ved start) eller Mexicano (parring efter stilling).';

export function tournamentFormatLabel(format) {
  return format === 'mexicano' ? 'Mexicano' : 'Americano';
}

/** Fallback når navn mangler (notifikationer m.m.). */
export function tournamentDefaultName(tournament) {
  const name = String(tournament?.name || '').trim();
  return name || 'Americano/Mexicano';
}

/**
 * Teksten over hovedknappen på en turnering, som på en 2v2-kamp (matchNextStepNote): hvad sker
 * der nu?
 *
 * @param {{ status?: string | null, joined?: boolean, canStart?: boolean, canStartFewer?: boolean, left: number, slots: number, asked?: boolean, waiting?: string[] }} p
 *   asked: opretteren har sat dig på, og du har ikke svaret. waiting: fornavne på alle, der ikke har svaret.
 *   canStartFewer: dagen er kommet, og I er nok til at starte uden de sidste.
 */
export function tournamentNextStepNote({ status, joined = false, canStart = false, canStartFewer = false, left, slots, asked = false, waiting = [] }) {
  if (status !== 'registration') return '';
  if (asked) return 'Du er sat på turneringen. Er du med?';
  if (left > 0 && canStartFewer) {
    return waiting.length > 0
      ? `${namesText(waiting)} har ikke svaret endnu. Vent på svar, eller fjern ${waiting.length === 1 ? 'spilleren' : 'dem'} og start.`
      : `I mangler ${countLabel(left, 'spiller', 'spillere')}. Del linket, eller start med dem, der er her.`;
  }
  if (left > 0) {
    return joined || canStart ? `I mangler ${countLabel(left, 'spiller', 'spillere')}. Del linket, så I bliver ${slots}.` : '';
  }
  if (waiting.length > 0 && (joined || canStart)) {
    return `${namesText(waiting)} har ikke svaret endnu. ${canStart ? 'Du kan starte, når alle har sagt ja.' : 'Turneringen kan starte, når alle har sagt ja.'}`;
  }
  if (canStart) return `I er ${slots}. Start turneringen, når I er klar.`;
  return joined ? `I er ${slots}. Den, der har oprettet turneringen, starter den.` : 'Alle pladser er taget.';
}
