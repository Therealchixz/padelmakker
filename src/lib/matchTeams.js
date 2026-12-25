/**
 * Holdinddeling for 2v2-kampe.
 *
 * Laa i KampeTab. Ren logik uden React eller komponenttilstand.
 */
import { shortNames } from './americanoPlayers.js';
import { oppositeCourtSide, playerFirstName, sortPlayersByCourtSide, teamSlotsBySide } from './matchPlayerCourtSide.js';
import { shownPlayerName } from './matchGuests.js';

export function matchPlayerTeam(p) {
  return Number(p?.team);
}

/**
 * Deler spillere i hold 1 og 2. Spillere uden hold fordeles paa den side der
 * har plads - og ved lige stand paa hold 1 foerst, saa raekkefoelgen er stabil.
 */
export function splitPlayersByTeam(players) {
  const list = players || [];
  const t1 = sortPlayersByCourtSide(list.filter((p) => matchPlayerTeam(p) === 1));
  const t2 = sortPlayersByCourtSide(list.filter((p) => matchPlayerTeam(p) === 2));
  const unassigned = list.filter((p) => {
    const team = matchPlayerTeam(p);
    return team !== 1 && team !== 2;
  });
  for (const p of unassigned) {
    if (t1.length < 2 && t1.length <= t2.length) t1.push(p);
    else if (t2.length < 2) t2.push(p);
    else if (t1.length <= t2.length) t1.push(p);
    else t2.push(p);
  }
  return { t1, t2 };
}

/**
 * Korte navne paa dem, der er med i kampen: "Mads", men "Mads H." og "Mads K.", naar der er to.
 * Halvdelen af spillerne deler fornavn med en anden, og paa "Indtast resultat" stod der foer
 * "Mads & Jonas" mod "Mads & Emil".
 * @param {{ user_name?: string }[]} players
 * @returns {(player: any) => string} tom, naar spilleren ikke har et navn
 */
export function shortNamesIn(players) {
  const named = (players || []).filter((p) => String(p?.user_name || '').trim());
  const short = shortNames(named.map((p, i) => ({ id: String(i), display_name: shownPlayerName(p) })));
  return (player) => short.get(String(named.indexOf(player))) || (player?.user_name ? playerFirstName(player) : '');
}

/**
 * Navnene paa et hold: "Mads & Sofie" (eller `fallback`, naar holdet er tomt).
 * `everyone` er alle i kampen, saa to med samme fornavn paa hver sit hold kan kendes fra hinanden,
 * og `myId` er en selv: "Dig & Sofie".
 */
export function teamFirstNames(players, fallback = '', everyone = players, myId = null) {
  const nameOf = shortNamesIn(everyone);
  return (players || [])
    // Navnet maa ikke knaekke midt over ("Mads / K.").
    .map((p) => (myId != null && isRowOf(myId)(p) ? 'Dig' : nameOf(p).replace(/ /g, '\u00a0')))
    .filter(Boolean)
    .join(' & ') || fallback;
}

const isRowOf = (userId) => (p) => p?.user_id != null && String(p.user_id) === String(userId);

/** Pladsen, som skaermen viser spilleren paa: hold og side (ogsaa naar siden ikke er gemt). */
export function shownSeat(players, userId) {
  const { t1, t2 } = splitPlayersByTeam(players);
  for (const [team, list] of [[1, t1], [2, t2]]) {
    const slot = teamSlotsBySide(list).find((x) => isRowOf(userId)(x.player));
    if (slot) return { team, side: slot.side };
  }
  return null;
}

/**
 * Siden, man faar, naar man flytter til et andet hold: den samme som foer, hvis den er ledig,
 * ellers den anden. Null, naar holdet er fuldt.
 */
export function sideOnOtherTeam(players, userId, team) {
  const { t1, t2 } = splitPlayersByTeam(players);
  const free = teamSlotsBySide(Number(team) === 1 ? t1 : t2).filter((x) => !x.player).map((x) => x.side);
  const mine = shownSeat(players, userId)?.side;
  return free.includes(mine) ? mine : free[0] || null;
}

/** Spillerne, som de staar efter flytningen. Sidder makkeren der allerede, bytter de to side. */
export function movePlayerToSeat(players, userId, { team, side }) {
  const list = players || [];
  const { t1, t2 } = splitPlayersByTeam(list);
  const partner = teamSlotsBySide(Number(team) === 1 ? t1 : t2).find((x) => x.side === side)?.player;
  return list.map((p) => {
    if (isRowOf(userId)(p)) return { ...p, team: Number(team), court_side: side };
    return p === partner ? { ...p, court_side: oppositeCourtSide(side) } : p;
  });
}

/** Oversaetter fejlkoder fra set_match_player_team til dansk. */
export function teamMoveErrorMessage(data, fallbackTeam) {
  const code = data?.error;
  if (code === 'team_full') return `Hold ${data?.team ?? fallbackTeam} er fuldt.`;
  if (code === 'match_not_open') return 'Hold kan kun skiftes før kampen er startet.';
  if (code === 'not_authorized') return 'Du har ikke lov til at flytte denne spiller.';
  if (code === 'player_not_in_match') return 'Spilleren er ikke i kampen.';
  if (code === 'match_not_found') return 'Kampen blev ikke fundet.';
  return 'Spilleren blev ikke flyttet. Prøv igen.';
}
