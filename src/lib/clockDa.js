/**
 * Klokkeslæt som "21:02" med kolon, ligesom resten af appen.
 * (Browserens danske format giver ellers "21.02".)
 */
export function clockDa(input) {
  const d = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(d.getTime())) return '';
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
