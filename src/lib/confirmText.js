/**
 * Deler "Afslut ligaen nu? To kampe mangler." i en overskrift (spørgsmålet) og en forklaring, så
 * alle "Er du sikker?"-vinduer ser ens ud. Står spørgsmålet til sidst ("Sofie vandt 6-4. Er det
 * rigtigt?"), bliver det stadig overskriften.
 *
 * @param {unknown} message
 * @returns {{ title: string, description: string } | null} null, når der ikke er et spørgsmål
 */
export function splitQuestion(message) {
  const text = String(message ?? '').trim();
  const end = text.search(/\?(?=\s|$)/);
  if (end < 0) return null;
  let start = 0;
  // En ny sætning: punktum, mellemrum og stort bogstav. "Sofie K. Holm" er ikke en ny sætning.
  for (const m of text.slice(0, end).matchAll(/(\S+)[.!]\s+(?=["A-ZÆØÅ])/g)) {
    if (m[1].length > 1) start = m.index + m[0].length;
  }
  return {
    title: text.slice(start, end + 1),
    description: [text.slice(0, start).trim(), text.slice(end + 1).trim()].filter(Boolean).join(' '),
  };
}
