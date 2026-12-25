import { toPersonNameCase } from './personNameCase.js';

/**
 * Gæster på en 2v2-kamp: "min fjerde mand er ikke på appen".
 * En gæst er en plads med et navn, men uden konto. Kampen kan blive fuld og få
 * et resultat, men tæller ikke i ELO (gæsten har ingen rating).
 */
export const GUEST_NAME_MAX = 40;

export function isGuestPlayer(player) {
  return player?.is_guest === true;
}

export function hasGuest(players) {
  return (players || []).some(isGuestPlayer);
}

/** Spillere med konto (gæster kan ikke få beskeder, profil eller ELO). */
export function playersWithAccount(players) {
  return (players || []).filter((p) => p?.user_id != null);
}

export function cleanGuestName(raw) {
  return String(raw || '').trim().replace(/\s+/g, ' ').slice(0, GUEST_NAME_MAX);
}

const NOT_A_NAME = /(^|\s)(fra|på|min|mit|mine|med|og|til|hos)(\s|$)/;

/**
 * Gæstens navn, som det vises. Det er skrevet i hånden og tit mere end et navn: "Jørgen fra
 * arbejdet" og "min bror" må ikke blive til "Jørgen Fra Arbejdet" og "Min Bror".
 */
export function guestDisplayName(raw) {
  const name = cleanGuestName(raw);
  if (name !== name.toLocaleLowerCase('da')) return name;
  return NOT_A_NAME.test(name) ? name.charAt(0).toLocaleUpperCase('da') + name.slice(1) : toPersonNameCase(name);
}

/** Navnet på en, der er med i en kamp: en gæst, som det er skrevet, og en spiller med store bogstaver. */
export const shownPlayerName = (player) =>
  (isGuestPlayer(player) ? guestDisplayName : toPersonNameCase)(player?.user_name || '');

/** Må jeg sætte en gæst på denne kamp? I lukkede kampe bestemmer opretteren. */
export function canAddGuest({ status, joined, left, isClosed, isCreator, isAdmin = false }) {
  if (status !== 'open' || !(left > 0)) return false;
  if (!joined && !isAdmin) return false;
  return !isClosed || Boolean(isCreator) || isAdmin;
}

/** Må jeg fjerne gæsten igen? Den, der satte gæsten på, eller opretteren. */
export function canRemoveGuest({ player, status, currentUserId, isCreator, isAdmin = false }) {
  if (!isGuestPlayer(player) || (status !== 'open' && status !== 'full')) return false;
  return Boolean(isCreator) || isAdmin || (player.added_by != null && String(player.added_by) === String(currentUserId));
}

const GUEST_ERRORS = {
  missing_name: 'Skriv gæstens navn.',
  match_full: 'Kampen er allerede fuld.',
  match_not_open: 'Kampen er ikke åben længere.',
  match_not_found: 'Kampen findes ikke længere.',
  not_in_match: 'Du skal selv være med for at sætte en gæst på.',
  not_creator: 'I en lukket kamp er det opretteren, der sætter gæster på.',
  banned: 'Din konto kan ikke bruge denne funktion.',
  guest_not_found: 'Gæsten er allerede fjernet.',
  match_locked: 'Kampen er gået i gang, så holdene kan ikke ændres.',
  not_allowed: 'Kun den, der satte gæsten på, eller opretteren kan fjerne gæsten.',
};

export function guestErrorMessage(data) {
  return GUEST_ERRORS[data?.error] || 'Det lykkedes ikke. Prøv igen.';
}

export async function addMatchGuest(supabaseClient, { matchId, name, team = null }) {
  const { data, error } = await supabaseClient.rpc('add_match_guest', {
    p_match_id: matchId,
    p_name: cleanGuestName(name),
    p_team: team,
  });
  if (error) throw error;
  if (!data?.success) throw new Error(guestErrorMessage(data));
  return data;
}

export async function removeMatchGuest(supabaseClient, playerRowId) {
  const { data, error } = await supabaseClient.rpc('remove_match_guest', { p_player_row_id: playerRowId });
  if (error) throw error;
  if (!data?.success) throw new Error(guestErrorMessage(data));
  return data;
}
