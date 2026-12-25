/**
 * Byens landsdel, ud fra postnummeret i nærheden.
 *
 * Før skulle nye spillere selv vælge region, og cirka hver tiende valgte en anden, end den de bor i
 * (fx "Sjælland" i København). Så passer regionens lister og beskeder ikke. Nu udfyldes den, når
 * man har valgt sin by, og man kan altid rette den.
 *
 * Grænserne følger Danmarks Statistiks landsdele (se banerRegions.js). Grindsted og Nørre Nebel
 * står under Vestjylland, fordi banerne dér gør.
 */
const RULES = [
  // Undtagelser først: [fra, til, landsdel].
  [2670, 2690, 'Sjælland'], // Greve, Solrød, Karlslunde
  [4050, 4050, 'Hovedstaden'], // Skibby
  [6830, 6830, 'Vestjylland'], // Nørre Nebel
  [6880, 6999, 'Vestjylland'], // Tarm, Skjern, Ringkøbing …
  [7130, 7171, 'Østjylland'], // Juelsminde, Tørring, Uldum …
  [7173, 7199, 'Sydjylland'],
  [7200, 7299, 'Vestjylland'], // Grindsted, Sønder Felding …
  [7300, 7323, 'Sydjylland'], // Jelling, Give …
  [7324, 7699, 'Vestjylland'],
  [7700, 7789, 'Nordjylland'], // Thy
  [7790, 7899, 'Vestjylland'], // Thyholm, Skive
  [7900, 7999, 'Nordjylland'], // Mors
  [8800, 8850, 'Vestjylland'], // Viborg
  [9632, 9632, 'Vestjylland'], // Møldrup
  // De store linjer.
  [800, 3699, 'Hovedstaden'],
  [3700, 3799, 'Bornholm'],
  [4000, 4999, 'Sjælland'],
  [5000, 5999, 'Fyn'],
  [6000, 7199, 'Sydjylland'],
  [8000, 8999, 'Østjylland'],
  [9000, 9999, 'Nordjylland'],
];

/** @param {string | number} postnummer */
export function regionForPostnummer(postnummer) {
  const nr = Number(postnummer);
  const rule = RULES.find(([from, to]) => nr >= from && nr <= to);
  return rule ? rule[2] : '';
}
