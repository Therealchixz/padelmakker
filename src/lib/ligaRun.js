/**
 * Ligaen undervejs: start, resultater, et hold, der trækker sig, og slut (ejeren 24. dec. 2026: det
 * må ikke gå i stå). Databasen lægger selv næste runde, når det sidste resultat i runden er skrevet
 * ind, og slutter ligaen efter den sidste.
 */
import { countLabel } from './danishCount.js';
import { resolveLigaMatchSystem } from './ligaSchedule.js';
import { formatSetScore } from './matchResultScore.js';
import { rpcRunner } from './rpcRunner.js';

const ERRORS = {
  league_not_found: 'Ligaen findes ikke længere.',
  league_completed: 'Ligaen er allerede slut.',
  league_not_active: 'Ligaen er ikke i gang.',
  not_authenticated: 'Du skal være logget ind.',
  not_host: 'Det kan kun den, der holder ligaen. Er du admin, så åbn Admin, og skriv koden først.',
  too_few_teams: 'Der skal være mindst 2 hold, hvor begge har sagt ja.',
  teams_changed: 'Der er lige kommet eller gået et hold. Se listen, og tryk Start igen.',
  has_results: 'Der er skrevet et resultat ind, så starten kan ikke fortrydes.',
  match_not_found: 'Kampen er lagt om. Se den nye kampplan.',
  not_in_match: 'I spiller ikke i den kamp.',
  wrong_winner: 'Kampen er lagt om. Se den nye kampplan.',
  round_not_open: 'Runden før skal være færdig først.',
  already_reported: 'Det andet hold har lige skrevet et andet resultat ind. Se, om det passer.',
  too_late: 'Resultatet kan ikke rettes herfra længere. Skriv til den, der holder ligaen.',
  next_round_played: 'Vinderen har allerede spillet i næste runde, så vinderen kan ikke ændres.',
  team_not_found: 'Holdet er ikke med i ligaen længere.',
  no_score: 'Skriv resultatet ind først.',
};

const { call } = rpcRunner('liga', ERRORS);

/** @typedef {{ rpc: Function }} Client */

/** `teams` er det antal hold, man lige har sagt ja til. @param {Client} client @param {string} leagueId @param {number} teams */
export const startLeague = (client, leagueId, teams) =>
  call(client, 'start_league', { p_league_id: leagueId, p_teams: teams }, 'Ligaen blev ikke startet. Prøv igen.');

/** Så længe ingen kamp er spillet. @param {Client} client @param {string} leagueId */
export const undoLeagueStart = (client, leagueId) =>
  call(client, 'undo_league_start', { p_league_id: leagueId }, 'Starten blev ikke fortrudt. Prøv igen.');

/**
 * Uden score: kampen bliver ikke spillet, og `winnerId` får sejren (kun den, der holder ligaen).
 * @param {Client} client
 * @param {{ matchId: string, winnerId: string, score?: string | null, correct?: boolean }} result
 */
export const reportLeagueMatch = (client, { matchId, winnerId, score = null, correct = false }) =>
  call(client, 'report_league_match', {
    p_match_id: matchId, p_winner_id: winnerId, p_score: score, p_correct: correct,
  }, 'Resultatet blev ikke gemt. Prøv igen.');

/** @param {Client} client @param {string} teamId */
export const withdrawLeagueTeam = (client, teamId) =>
  call(client, 'withdraw_league_team', { p_team_id: teamId }, 'Holdet blev ikke trukket. Prøv igen.');

/** @param {Client} client @param {string} leagueId */
export const completeLeague = (client, leagueId) =>
  call(client, 'complete_league', { p_league_id: leagueId }, 'Ligaen blev ikke afsluttet. Prøv igen.');

const turnSet = (set) => ({
  ...set,
  gamesTeam1: set.gamesTeam2,
  gamesTeam2: set.gamesTeam1,
  tiebreakTeam1: set.tiebreakTeam2,
  tiebreakTeam2: set.tiebreakTeam1,
});

/**
 * Scoren, som databasen gemmer den, med vinderens tal først: "6-4, 3-6, 7-6 (TB 10-8)". Den vises
 * gennem leagueScoreText, hvor en super tiebreak bliver til "10-8".
 * @param {{ winner: string, sets: any[] }} result
 */
export const winnerFirstScore = (result) => (result.winner === 'team1' ? result.sets : result.sets.map(turnSet))
  .map((set) => formatSetScore(set.gamesTeam1, set.gamesTeam2, set.tiebreakTeam1, set.tiebreakTeam2))
  .filter(Boolean)
  .join(', ');

/** Det, man siger ja til, når ligaen startes. @param {any} league @param {{ status?: string }[]} allTeams */
export function startLeagueQuestion(league, allTeams) {
  const waiting = allTeams.filter((t) => t.status === 'pending').length;
  return [
    `Start "${league.name}" med ${countLabel(allTeams.length - waiting, 'hold', 'hold')}?`,
    waiting > 0 ? `${countLabel(waiting, 'hold', 'hold')} kommer ikke med, fordi makkeren ikke har svaret.` : '',
    'Der kan ikke komme flere med bagefter.',
    resolveLigaMatchSystem(league) === 'round_robin' ? 'Alle kampe bliver lagt med det samme.' : 'Runde 1 bliver lagt med det samme.',
  ].filter(Boolean).join(' ');
}

/** Hvad der skete, da resultatet blev gemt. @param {number} round den runde, kampen er i @param {{ round?: number, status?: string }} saved */
export function resultSavedText(round, saved) {
  if (saved?.status === 'completed') return 'Resultatet er gemt. Ligaen er slut 🏆';
  if (Number(saved?.round) > Number(round)) return `Resultatet er gemt. Runde ${saved.round} er klar.`;
  return 'Resultatet er gemt.';
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Den kamp, holdet selv skrev ind det seneste døgn, og derfor kan rette. Ellers null.
 * @param {any[]} matches @param {any} team @param {number} [now]
 */
export function correctableLeagueMatch(matches, team, now = Date.now()) {
  if (!team) return null;
  const mine = (matches || []).filter((m) => m.status === 'reported' && m.reported_at && m.score_text
    && now - Date.parse(m.reported_at) < DAY_MS
    && [m.team1_id, m.team2_id].includes(team.id)
    && [team.player1_id, team.player2_id].filter(Boolean).includes(m.reported_by));
  return mine.sort((a, b) => b.round_number - a.round_number)[0] || null;
}

/** Er holdet stadig med? I knockout er man ude, når man har tabt. @param {any} team @param {any[]} ranking */
export const teamStillIn = (team, ranking) => Boolean(team) && !team.stopped && !(ranking || []).find((t) => t.id === team.id)?.out;
