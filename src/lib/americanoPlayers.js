/**
 * Spillerne i en Americano/Mexicano, før den starter (forslag A, ejeren 24. dec. 2026).
 *
 * Opretteren kan sætte venner uden appen på (kun et navn) og spillere fra appen. Spillere fra appen
 * får besked og skal selv sige ja, og turneringen kan ikke starte, før alle har svaret.
 */
import { firstNameOrDeleted, isDeletedPlayerName } from './deletedPlayer.js';
import { cleanGuestName, isGuestPlayer } from './matchGuests.js';
import { toPersonNameCase } from './personNameCase.js';

/**
 * En, opretteren sætter på. Uden user_id er det en ven uden appen.
 * @typedef {{ name: string, user_id?: string | null, avatar?: string | null, note?: string }} NewPlayer
 */

/** Som kortet på Kampe viser dem. @param {NewPlayer[]} players */
export const asParticipants = (players) => players.map((p) => ({
  user_id: p.user_id || '', display_name: p.name, avatar: p.avatar, is_guest: !p.user_id,
}));

/** Sat på af opretteren og har ikke svaret endnu. */
export const isWaitingPlayer = (player) => player?.accepted === false;

/** Det, der står under navnet. @returns {string} */
export function playerNote(player) {
  if (isGuestPlayer(player)) return 'Uden appen';
  return isWaitingPlayer(player) ? 'Har ikke svaret' : '';
}

/** "Bo", "Bo og Emma" eller "Bo, Emma og Tina". @param {string[]} names */
export function namesText(names) {
  return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} og ${names[names.length - 1]}`;
}

/**
 * Korte navne, der ikke kan forveksles: "Emma", men "Morten K." og "Morten S.", når der er to.
 * @param {{ id: string, display_name: string }[]} people @returns {Map<string, string>}
 */
export function shortNames(people) {
  const key = (name) => name.toLocaleLowerCase('da');
  const first = people.map((p) => firstNameOrDeleted(p.display_name));
  const isTwin = (names, name) => names.filter((other) => key(other) === key(name)).length > 1;
  const withLetter = people.map((p, i) => {
    const last = String(p.display_name || '').trim().split(/\s+/).slice(1).pop();
    return isTwin(first, first[i]) && last && !isDeletedPlayerName(p.display_name) ? `${first[i]} ${last[0].toLocaleUpperCase('da')}.` : first[i];
  });
  return new Map(people.map((p, i) => [
    p.id,
    isTwin(withLetter, withLetter[i]) ? String(p.display_name || '').trim() || first[i] : withLetter[i],
  ]));
}

/** Den, der allerede hedder det. To med samme navn kan ikke kendes fra hinanden i stillingen. @param {NewPlayer[]} players @param {string} name */
export function sameName(players, name) {
  const plain = (n) => String(n || '').trim().toLocaleLowerCase('da');
  return players.find((p) => plain(p.name) === plain(name)) ?? null;
}

/** Et navn, der er skrevet i hånden: "morten  b" bliver til "Morten B", men "McCoy" får lov at være. */
export function typedName(text) {
  const name = cleanGuestName(text);
  return name === name.toLocaleLowerCase('da') ? toPersonNameCase(name) : name;
}

/**
 * Spillerne på PadelMakker, der passer til det, man er ved at skrive ("em" og "emma f" finder
 * Emma Forsøg). Ét bogstav passer til for mange.
 *
 * @template {{ id: string, full_name?: string, name?: string }} P
 * @param {P[]} players @param {string} text @param {Set<string>} taken Id'erne på dem, der allerede er med.
 * @returns {P[]}
 */
export function findPlayers(players, text, taken, max = 4) {
  const words = String(text || '').toLocaleLowerCase('da').split(/\s+/).filter(Boolean);
  if (words.join('').length < 2) return [];
  return players.filter((p) => {
    const parts = String(p.full_name || p.name || '').toLocaleLowerCase('da').split(/[\s-]+/);
    return !taken.has(String(p.id)) && words.every((w) => parts.some((part) => part.startsWith(w)));
  }).slice(0, max);
}

const ERRORS = {
  missing_name: 'Skriv et navn.',
  tournament_full: 'Der er ikke plads til flere.',
  tournament_not_open: 'Turneringen er startet, så spillerne kan ikke ændres.',
  tournament_not_found: 'Turneringen findes ikke længere.',
  not_creator: 'Kun den, der har oprettet turneringen, kan sætte spillere på.',
  player_unavailable: 'Spilleren kan ikke sættes på.',
  not_in_tournament: 'Du er ikke med i turneringen længere.',
  banned: 'Din konto kan ikke bruge denne funktion.',
};

async function call(client, name, args) {
  const { data, error } = await client.rpc(name, args);
  if (error) throw error;
  if (!data?.success) throw new Error(ERRORS[data?.error] || 'Det lykkedes ikke. Prøv igen.');
  return data;
}

/**
 * Beskederne til spillerne ligger i appen, når svaret kommer. `notices` er til telefonen (sendMatchNoticePushes).
 * @param {{ rpc: Function }} client @param {string} tournamentId @param {NewPlayer[]} players
 */
export const addAmericanoPlayers = (client, tournamentId, players) => call(client, 'add_americano_players', {
  p_tournament_id: tournamentId,
  p_players: players.map((p) => (p.user_id ? { user_id: p.user_id } : { name: p.name })),
});

/** Ja, jeg er med, eller nej, jeg melder fra. @param {{ rpc: Function }} client @param {string} tournamentId @param {boolean} yes */
export const answerAmericanoSeat = (client, tournamentId, yes) => call(client, 'answer_americano_seat', {
  p_tournament_id: tournamentId,
  p_yes: yes,
});
