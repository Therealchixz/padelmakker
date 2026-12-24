/**
 * En spiller, der har slettet sin konto (ejeren 24. dec. 2026). Spillede kampe bliver stående
 * for medspillerne, men pladsen har ingen konto mere og hedder "Slettet spiller".
 * Navnet skrives af databasen (delete_my_account) og skal være det samme her.
 */
export const DELETED_PLAYER_NAME = 'Slettet spiller';

export function isDeletedPlayerName(name) {
  return String(name || '').trim().toLowerCase() === DELETED_PLAYER_NAME.toLowerCase();
}

/** Plads i en 2v2-kamp uden konto, som ikke er en gæst. */
export function isDeletedPlayer(player) {
  return player != null && player.user_id == null && player.is_guest !== true;
}

export function hasDeletedPlayer(players) {
  return (players || []).some(isDeletedPlayer);
}

/** Fornavn til trange steder. "Slettet spiller" skrives altid helt ud. */
export function firstNameOrDeleted(name, fallback = '?') {
  if (isDeletedPlayerName(name)) return DELETED_PLAYER_NAME;
  return String(name || fallback).trim().split(/\s+/)[0] || fallback;
}
