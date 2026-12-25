/**
 * En række i filteret (FilterSheet). Svarets type siger, hvad det er for en række:
 * tekst = ét svar fra en liste ('' er "alle"), liste = flere svar, sand/falsk = en kontakt.
 *
 * `short` er svaret, som det står på linjen, når valget selv er længere.
 *
 * @typedef {{
 *   label: string,
 *   value: string | string[] | boolean,
 *   options?: { value: string, label: string, short?: string }[],
 *   any?: string,
 *   onChange: (value: any) => void,
 * }} FilterRow `any`: det, der står, når ingen af flere svar er valgt
 */

/** Skærer rækken noget væk? @param {FilterRow} row */
export const filterRowIsOn = ({ value }) => (Array.isArray(value) ? value.length > 0 : Boolean(value));

/** Svaret, som det står på linjen. @param {FilterRow} row */
export function filterRowText({ label, value, options = [], any = 'Alle' }) {
  if (typeof value === 'boolean') return label;
  if (Array.isArray(value)) {
    return options.filter((o) => value.includes(o.value)).map((o) => o.label).join(', ') || any;
  }
  const picked = options.find((o) => o.value === value);
  return picked?.short || picked?.label || any;
}
