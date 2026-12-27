/**
 * "Om dig som spiller": korte svar, man trykker på (ejeren 27. dec. 2026). De færreste skriver selv
 * en tekst om sig selv, så profilerne var tomme.
 *
 * Navnene gemmes i `profiles.about_tags`. Teksten må gerne laves om her, og et svar må gerne fjernes:
 * et navn, der ikke står på listen, vises ikke.
 */
export const ABOUT_TAGS = [
  { value: 'kort_varsel', label: 'Kan med kort varsel' },
  { value: 'fast_makker', label: 'Søger fast makker' },
  { value: 'alle_niveauer', label: 'Spiller med alle niveauer' },
  { value: 'blive_bedre', label: 'Vil gerne blive bedre' },
  { value: 'ny_i_padel', label: 'Ny i padel' },
  { value: 'koerer_langt', label: 'Kører gerne lidt længere' },
  { value: 'kaffe', label: 'Kaffe bagefter' },
  { value: 'fast_bane', label: 'Har en fast bane' },
];

/** De kendte svar i samme rækkefølge som på listen. Tåler null og ukendte navne. */
export function knownAboutTags(tags) {
  const chosen = Array.isArray(tags) ? tags : [];
  return ABOUT_TAGS.filter((t) => chosen.includes(t.value)).map((t) => t.value);
}

export function aboutTagLabels(tags) {
  const known = knownAboutTags(tags);
  return ABOUT_TAGS.filter((t) => known.includes(t.value)).map((t) => t.label);
}
