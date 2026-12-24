/**
 * Matematisk/kodningsmæssig matrix for Liga: standings, Swiss-parring, divisioner, scores.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeStandings,
  isTiebreakScore,
  knockoutRanking,
  leagueScoreFrom,
  parseGameDiff,
  parseLeagueSets,
} from '../../src/lib/ligaStandings.js';

function makeTeams(n, eloStart = 2000) {
  return Array.from({ length: n }, (_, i) => ({
    id: `t${i + 1}`,
    name: `Hold ${i + 1}`,
    elo_combined: eloStart - i * 50,
    division: 1,
  }));
}

function reported(team1Id, team2Id, winnerId, scoreText) {
  return {
    team1_id: team1Id,
    team2_id: team2Id,
    winner_id: winnerId,
    score_text: scoreText,
    status: 'reported',
  };
}

// ── Score helpers ───────────────────────────────────────────────────────────

test('isTiebreakScore', () => {
  assert.equal(isTiebreakScore('7-6'), true);
  assert.equal(isTiebreakScore('6-7'), true);
  assert.equal(isTiebreakScore('6-4'), false);
  assert.equal(isTiebreakScore('7-5'), false);
});

test('parseGameDiff er symmetrisk ift. vinder', () => {
  assert.equal(parseGameDiff('6-4', 't1', 't1'), 2);
  assert.equal(parseGameDiff('6-4', 't2', 't1'), -2);
  assert.equal(parseGameDiff('7-6', 't1', 't1'), 1);
  assert.equal(parseGameDiff('bad', 't1', 't1'), 0);
});

// ── Standings ───────────────────────────────────────────────────────────────

test('computeStandings: win/loss point og gameDiff', () => {
  const teams = makeTeams(4);
  const matches = [
    reported('t1', 't2', 't1', '6-3'),
    reported('t3', 't4', 't3', '6-4'),
  ];
  const s = computeStandings(teams, matches);
  const byId = Object.fromEntries(s.map((row) => [row.id, row]));
  assert.equal(byId.t1.points, 3);
  assert.equal(byId.t1.wins, 1);
  assert.equal(byId.t1.gameDiff, 3);
  assert.equal(byId.t2.points, 0);
  assert.equal(byId.t2.losses, 1);
  assert.equal(byId.t2.gameDiff, -3);
  assert.equal(byId.t3.gameDiff, 2);
  assert.equal(byId.t4.gameDiff, -2);
  assert.equal(s[0].id, 't1'); // samme points som t3, men større gameDiff
});

test('computeStandings: 7-6 giver loser pointsDraw (ikke 0)', () => {
  const teams = makeTeams(2);
  const matches = [reported('t1', 't2', 't1', '7-6')];
  const s = computeStandings(teams, matches, { pointsWin: 3, pointsDraw: 1, pointsLoss: 0 });
  const byId = Object.fromEntries(s.map((row) => [row.id, row]));
  assert.equal(byId.t1.points, 3);
  assert.equal(byId.t2.points, 1);
  assert.equal(byId.t2.losses, 1);
});

test('computeStandings: custom pointtal og sort-tiebreakers', () => {
  const teams = [
    { id: 'a', elo_combined: 100 },
    { id: 'b', elo_combined: 300 },
    { id: 'c', elo_combined: 200 },
  ];
  const matches = [
    reported('a', 'b', 'a', '6-4'), // a +2 diff, b -2
    reported('a', 'c', 'c', '6-2'), // c +4, a -4 → a ends 2-(-4)=-2? wait a first match +2 then -4 = -2
  ];
  // After: a: 3pts, 1W1L, gd=-2; c: 3pts 1W, gd=+4; b: 0pts
  const s = computeStandings(teams, matches, { pointsWin: 3, pointsDraw: 1, pointsLoss: 0 });
  assert.equal(s[0].id, 'c');
  assert.equal(s[1].id, 'a');
  assert.equal(s[2].id, 'b');
});

// ── Kampe i flere sæt (dec. 2026: Diff stod altid på 0) ─────────────────────

test('sættene læses, og point i tiebreak tæller ikke som partier', () => {
  assert.deepEqual(parseLeagueSets('6-4, 3-6, 7-6 (TB 7-5)'), [[6, 4], [3, 6], [7, 6]]);
  assert.deepEqual(parseLeagueSets('6-4'), [[6, 4]]);
  assert.deepEqual(parseLeagueSets(null), []);
});

test('scoren vendes, så den står rigtigt for holdet til venstre', () => {
  // Skrevet af vinderne med deres egne tal først.
  assert.deepEqual(leagueScoreFrom('6-4, 3-6, 7-5', true), { sets: [[6, 4], [3, 6], [7, 5]], won: [2, 1] });
  assert.deepEqual(leagueScoreFrom('6-4, 3-6, 7-5', false), { sets: [[4, 6], [6, 3], [5, 7]], won: [1, 2] });
  // Skrevet af taberne.
  assert.deepEqual(leagueScoreFrom('2-6, 4-6', true), { sets: [[6, 2], [6, 4]], won: [2, 0] });
});

test('Diff er forskellen over alle sæt, og de to hold får det samme tal med hver sit fortegn', () => {
  assert.equal(parseGameDiff('6-4, 6-3', 'a', 'a'), 5);
  assert.equal(parseGameDiff('6-4, 6-3', 'b', 'a'), -5);
  const table = computeStandings(makeTeams(2), [reported('t1', 't2', 't2', '6-4, 3-6, 7-6 (TB 7-5)')]);
  assert.deepEqual(table.map((t) => [t.id, t.gameDiff]), [['t2', 0], ['t1', 0]]);
  const clear = computeStandings(makeTeams(2), [reported('t1', 't2', 't2', '6-1, 6-2')]);
  assert.deepEqual(clear.map((t) => [t.id, t.gameDiff]), [['t2', 9], ['t1', -9]]);
});

test('i knockout står de hold, der stadig er med, øverst, og så efter hvor langt de nåede', () => {
  const round = (n, m) => ({ ...m, round_number: n });
  const teams = makeTeams(4);
  const ranking = knockoutRanking(teams, [
    round(1, reported('t1', 't4', 't4', '6-4, 6-4')),
    round(1, reported('t2', 't3', 't2', '6-0, 6-0')),
    round(2, reported('t2', 't4', 't4', '6-4, 6-4')),
  ]);
  assert.deepEqual(ranking.slice(0, 2).map((t) => [t.id, t.out]), [['t4', false], ['t2', true]]);
  assert.deepEqual(ranking.slice(2).map((t) => t.out), [true, true]);
  // At sidde over er ikke et nederlag.
  assert.equal(knockoutRanking(teams, [round(1, reported('t1', null, 't1', null))]).some((t) => t.out), false);
});
