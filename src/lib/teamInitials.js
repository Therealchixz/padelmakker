/**
 * Forbogstaver til et hold: de to første ord, fx "Smash Brothers" → "SB".
 * Tegn som "&" og "+" springes over, så "Kragh & Dam" bliver "KD" (ikke "K&").
 */
export function teamInitials(name) {
  const words = String(name || '')
    .trim()
    .split(/\s+/)
    .filter((w) => /^[\p{L}\p{N}]/u.test(w));
  return words.slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?';
}
