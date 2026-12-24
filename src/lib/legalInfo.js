/**
 * Juridiske oplysninger vist på privatliv, vilkår, cookies og footer.
 * Ret `legalName` hvis det fulde navn i CVR-registret afviger fra handelsnavnet.
 */
export const LEGAL_INFO = {
  brand: 'PadelMakker',
  legalName: 'PadelMakker',
  cvr: '46403193',
  email: 'kontakt@padelmakker.dk',
  siteUrl: 'https://www.padelmakker.dk',
  lastUpdated: '7. oktober 2026',
  minAgeYears: 16,
};

/** Adresse, fuldt navn og det korte navn, der bruges, hvor der kun er én linje. */
export const LEGAL_LINKS = [
  ['/privatlivspolitik', 'Privatlivspolitik', 'Privatliv'],
  ['/handelsbetingelser', 'Handelsbetingelser', 'Betingelser'],
  ['/cookies', 'Cookies', 'Cookies'],
];
