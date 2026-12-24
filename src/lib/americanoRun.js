/**
 * Americano/Mexicano på banen: start, resultater, en spiller, der må stoppe, og slut
 * (ejeren 24. dec. 2026: det må ikke gå i stå, når man står med en masse spillere).
 *
 * Databasen gør hver ting i ét hug og tåler, at der trykkes to gange. Derfor kan man altid prøve
 * igen, når nettet i hallen er dårligt.
 */
import { orderParticipantsForSchedule } from './americanoParticipantOrder.ts';
import { namesText } from './americanoPlayers.js';
import { americanoPlan, benchCountPerRound, buildAmericanoMatchRows, recommendedCourtsPerRound } from './americanoRoundRobinSchedule.ts';
import { currentAmericanoRound, isAmericanoMatchDone } from './americanoStandings.js';
import { countLabel } from './danishCount.js';
import { isMexicanoFormat, mexicanoRounds } from './mexicanoSchedule.js';
import { fnv1aHash, mulberry32 } from './seededRandom.js';
import { roundsAtStart } from './turneringRunder.js';
import { withTimeout } from './withTimeout.js';

/** @typedef {import('./americanoStandings.js').AmericanoMatch} Match */

const WAIT_MS = 15000;
export const NO_NET = 'Der er ikke hul igennem til nettet. Prøv igen.';

const ERRORS = {
  tournament_not_found: 'Turneringen findes ikke længere.',
  tournament_completed: 'Turneringen er allerede afsluttet.',
  tournament_not_playing: 'Turneringen er ikke i gang.',
  not_authenticated: 'Du skal være logget ind.',
  not_creator: 'Kun den, der har oprettet turneringen, kan gøre det.',
  players_not_answered: 'Ikke alle har svaret endnu.',
  wrong_player_count: 'Der skal være 4 til 16 spillere.',
  players_changed: 'Der er lige kommet eller gået en spiller. Se listen, og tryk Start igen.',
  has_results: 'Der er skrevet et resultat ind, så starten kan ikke fortrydes.',
  not_in_tournament: 'Spilleren er ikke med i turneringen.',
  too_few_left: 'I skal være mindst 4 tilbage for at spille videre.',
  all_played: 'Alle runder er spillet.',
  round_changed: 'Runden skiftede lige. Prøv igen.',
  match_not_found: 'Kampene er lagt om. Se den nye plan.',
  not_on_court: 'Du spiller ikke i den kamp.',
  already_locked: 'Resultatet er allerede skrevet ind. Er det forkert, kan den, der har oprettet turneringen, rette det.',
  earlier_round_open: 'Runden før skal være færdig først.',
};

/** Er det kun nettet, der driller? Så er det værd at prøve igen. */
const isNetError = (error) => /timeout|failed to fetch|networkerror|network request|load failed|fetch failed/i.test(String(error?.message || error));

/** Fejlen med en tekst, man kan vise. `code` er databasens ord for den, eller 'net'. */
function runError(code, fallback) {
  const error = new Error(code === 'net' ? NO_NET : ERRORS[code] || fallback);
  error.code = code;
  return error;
}

async function send(request, fallback) {
  let res;
  try {
    res = await withTimeout(request, WAIT_MS);
    if (res.error) throw res.error;
  } catch (e) {
    console.warn('americano:', e?.message || e);
    throw Object.assign(runError(isNetError(e) ? 'net' : '', fallback), { again: isBlip(e) });
  }
  return res.data;
}

/** Et kort hul i nettet, eller to baner, der gemte i samme øjeblik. Så prøves der én gang til af sig selv. */
const isBlip = (error) => (isNetError(error) && error?.message !== 'timeout') || ['40P01', '40001'].includes(error?.code);

async function call(client, name, args, fallback) {
  let data;
  try {
    data = await send(client.rpc(name, args), fallback);
  } catch (e) {
    if (!e.again) throw e;
    await new Promise((resolve) => { setTimeout(resolve, 700); });
    data = await send(client.rpc(name, args), fallback);
  }
  if (!data?.success) throw runError(data?.error || '', fallback);
  return data;
}

/**
 * Så mange runder er planlagt. En Americano fra før 24. dec. 2026 har alle sine runder fra starten.
 * @param {{ format?: string | null, rounds?: number | null, opponent_passes?: number | null }} tournament
 * @param {number} players @param {Match[]} matches
 */
export function totalRounds(tournament, players, matches) {
  if (isMexicanoFormat(tournament?.format)) return mexicanoRounds(tournament, players);
  return Number(tournament?.rounds) || Math.max(0, ...(matches || []).map((m) => Number(m.round_number)));
}

/**
 * Start med dem, der er på listen. `expected` er det antal, man lige har sagt ja til.
 * @param {{ from: Function, rpc: Function }} client @param {any} tournament @param {number} expected
 */
export async function startAmericano(client, tournament, expected) {
  const fallback = 'Turneringen blev ikke startet. Prøv igen.';
  const people = await send(client.from('americano_participants').select('id, joined_at').eq('tournament_id', tournament.id), fallback);
  if (people.length !== expected) throw runError('players_changed', fallback);
  const rounds = roundsAtStart(tournament, people.length);
  return call(client, 'start_americano_tournament', {
    p_tournament_id: tournament.id,
    p_rounds: rounds,
    p_matches: isMexicanoFormat(tournament.format)
      ? []
      : buildAmericanoMatchRows(tournament.id, orderParticipantsForSchedule(people, tournament.id), rounds),
  }, fallback);
}

/** Så længe intet resultat er skrevet ind. @param {{ rpc: Function }} client @param {string} tournamentId */
export const undoAmericanoStart = (client, tournamentId) =>
  call(client, 'undo_americano_start', { p_tournament_id: tournamentId }, 'Starten blev ikke fortrudt. Prøv igen.');

const seats = (m) => [m.team_a_p1, m.team_a_p2, m.team_b_p1, m.team_b_p2];

/**
 * De sidste runder for dem, der er tilbage. Af mange mulige rækkefølger vælges den, hvor alle ender
 * tættest på lige mange kampe, og hvor den, der sidder over nu, ikke gør det igen lige bagefter.
 *
 * @param {{ tournamentId: string, players: string[], matches: Match[], now: number, total: number }} input
 *   players: dem, der er tilbage. now: den runde, der spilles nu.
 */
export function planAfterStop({ tournamentId, players, matches, now, total }) {
  if (total <= now) return [];
  const plan = americanoPlan(players.length, total - now);
  const kept = matches.filter((m) => Number(m.round_number) <= now);
  const games = new Map(players.map((id) => [id, kept.filter((m) => seats(m).includes(id)).length]));
  const playing = new Set(kept.filter((m) => Number(m.round_number) === now).flatMap(seats));
  const later = players.map((_, seat) => plan.flat(2).filter((s) => s === seat).length);
  const first = new Set(plan[0].flat());
  const random = mulberry32(fnv1aHash(`${tournamentId}|${now}|${players.length}`));

  let best = null;
  for (let attempt = 0; attempt < 200; attempt += 1) {
    const order = [...players].map((id) => ({ id, draw: random() })).sort((a, b) => a.draw - b.draw).map((x) => x.id);
    const sums = order.map((id, seat) => games.get(id) + later[seat]);
    const twice = order.filter((id, seat) => !playing.has(id) && !first.has(seat)).length;
    const cost = 10 * (Math.max(...sums) - Math.min(...sums)) + twice;
    if (!best || cost < best.cost) best = { order, cost };
  }
  return plan.flatMap((round, index) => round.map(([a, b, c, d], court) => ({
    tournament_id: tournamentId,
    round_number: now + 1 + index,
    court_index: court,
    team_a_p1: best.order[a],
    team_a_p2: best.order[b],
    team_b_p1: best.order[c],
    team_b_p2: best.order[d],
  })));
}

/**
 * En spiller må stoppe. Svaret fortæller, hvem der hopper ind i kampen nu (deltagerens id).
 * @param {{ from: Function, rpc: Function }} client @param {any} tournament @param {string} participantId
 * @returns {Promise<{ substitute?: string | null }>}
 */
export async function stopAmericanoPlayer(client, tournament, participantId) {
  const fallback = 'Planen blev ikke lagt om. Prøv igen.';
  const attempt = async () => {
    const [people, matches] = await Promise.all([
      send(client.from('americano_participants').select('id, stopped').eq('tournament_id', tournament.id), fallback),
      send(client.from('americano_matches').select('*').eq('tournament_id', tournament.id), fallback),
    ]);
    const now = currentAmericanoRound(matches);
    if (now == null) throw runError('all_played', fallback);
    const players = people.filter((p) => !p.stopped && p.id !== participantId).map((p) => p.id).sort();
    if (players.length < 4) throw runError('too_few_left', fallback);
    return call(client, 'stop_americano_player', {
      p_tournament_id: tournament.id,
      p_participant_id: participantId,
      p_from_round: now + 1,
      p_matches: isMexicanoFormat(tournament.format)
        ? []
        : planAfterStop({ tournamentId: tournament.id, players, matches, now, total: totalRounds(tournament, people.length, matches) }),
    }, fallback);
  };
  try {
    return await attempt();
  } catch (e) {
    // Der kom et resultat ind imens, så planen skal lægges fra en runde senere.
    if (e.code !== 'round_changed') throw e;
    return attempt();
  }
}

/** @param {{ rpc: Function }} client @param {string} matchId @param {number} a @param {number} b */
export const reportAmericanoScore = (client, matchId, a, b) =>
  call(client, 'report_americano_match_score', { p_match_id: matchId, p_score_a: a, p_score_b: b }, 'Resultatet blev ikke gemt. Prøv igen.');

/**
 * Afslut. `early`: tiden er gået, og kampe uden resultat falder væk.
 * @param {{ rpc: Function }} client @param {string} tournamentId
 */
export const completeAmericano = (client, tournamentId, early = false) =>
  call(client, 'complete_americano_tournament', { p_tournament_id: tournamentId, ...(early ? { p_early: true } : {}) }, 'Turneringen blev ikke afsluttet. Prøv igen.');

const EARLY_ELO_ROUNDS = 3;

/**
 * Det, man siger ja til, når tiden er gået, og der stadig er runder tilbage.
 * @param {{ matches: Match[], people: { id: string, is_guest?: boolean | null }[], total: number }} input
 */
export function endEarlyQuestion({ matches, people, total }) {
  const done = matches.filter(isAmericanoMatchDone);
  const rounds = new Set(done.map((m) => m.round_number)).size;
  const games = people.map((p) => done.filter((m) => seats(m).includes(p.id)).length);
  const now = currentAmericanoRound(matches);
  const partly = now != null && done.some((m) => m.round_number === now);
  return [
    `Slut turneringen nu? I er nået til runde ${now ?? rounds} af ${total}.`,
    partly ? 'Kampe uden resultat tæller ikke med.' : '',
    Math.min(...games) !== Math.max(...games) ? 'Alle har ikke spillet lige mange kampe, så det er point pr. kamp, der afgør den.' : '',
    people.some((p) => p.is_guest)
      ? 'Den tæller ikke i ELO, fordi der er spillere uden appen.'
      : rounds < EARLY_ELO_ROUNDS ? `Den tæller ikke i ELO, fordi der kun er spillet ${countLabel(rounds, 'runde', 'runder')}.` : '',
    'Det kan ikke fortrydes.',
  ].filter(Boolean).join(' ');
}

/** "7 spillere på 1 bane, og 3 sidder over ad gangen" @param {number} players */
export function courtsText(players) {
  const bench = benchCountPerRound(players);
  return `${countLabel(players, 'spiller', 'spillere')} på ${countLabel(recommendedCourtsPerRound(players), 'bane', 'baner')}${bench ? `, og ${bench} sidder over ad gangen` : ''}`;
}

/** Hvem sidder over i runden? Tom, når alle spiller. @param {{ id: string, stopped?: boolean | null }[]} people @param {Match[]} roundMatches @param {(id: string) => string} nameOf */
export function benchText(people, roundMatches, nameOf) {
  const playing = new Set(roundMatches.flatMap(seats));
  return namesText(people.filter((p) => !p.stopped && !playing.has(p.id)).map((p) => nameOf(p.id)));
}
