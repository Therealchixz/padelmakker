import { isDeletedPlayerName } from './deletedPlayer.js';

/**
 * Forbogstaver til en rund avatar: "Sofie Holm Jensen" → "SJ", "Mike" → "M".
 * Bruges, når en spiller ikke har et billede (ejeren 16. dec. 2026: forbogstaver
 * siger mere end det samme ketsjer-ikon på alle). En slettet spiller får ingen, så ikonet vises.
 */
export function nameInitials(name) {
  if (isDeletedPlayerName(name)) return '';
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .map((p) => p.replace(/^[^\p{L}\p{N}]+/u, ''))
    .filter(Boolean);
  if (parts.length === 0) return '';
  const first = Array.from(parts[0])[0] || '';
  const last = parts.length > 1 ? Array.from(parts[parts.length - 1])[0] || '' : '';
  return (first + last).toLocaleUpperCase('da-DK');
}
