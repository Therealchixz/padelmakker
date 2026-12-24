import { DELETED_PLAYER_NAME } from './deletedPlayer.js';

/**
 * Forbogstaver til et hold: de to første ord, fx "Smash Brothers" → "SB".
 * Tegn som "&" og "+" springes over, så "Kragh & Dam" bliver "KD" (ikke "K&").
 * "Slettet spiller" tæller ikke med: "Slettet spiller & Lone" bliver "L".
 */
export function teamInitials(name) {
  const words = String(name || '')
    .replaceAll(DELETED_PLAYER_NAME, ' ')
    .trim()
    .split(/\s+/)
    .filter((w) => /^[\p{L}\p{N}]/u.test(w));
  return words.slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?';
}
