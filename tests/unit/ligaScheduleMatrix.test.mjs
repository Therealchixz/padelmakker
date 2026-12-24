/**
 * Det, ligasiden viser om kampsystemerne. Kampene lægges af databasen
 * (supabase/sql/liga_og_2v2_gaar_ikke_i_staa.sql).
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  knockoutTotalRounds,
  leagueRanking,
  leagueTeamRank,
  ligaRoundsLabel,
  plannedLigaRounds,
  resolveLigaMatchSystem,
  swissTotalRounds,
} from '../../src/lib/ligaSchedule.js';

function makeTeams(n, { division = 1, eloStart = 2000 } = {}) {
  return Array.from({ length: n }, (_, i) => ({
    id: `t${i + 1}`,
    name: `Hold ${i + 1}`,
    elo_combined: eloStart - i * 50,
    division,
  }));
}

// ── resolve / labels ────────────────────────────────────────────────────────

test('resolveLigaMatchSystem: eksplicit + legacy default swiss', () => {
  assert.equal(resolveLigaMatchSystem({ match_system: 'round_robin' }), 'round_robin');
  assert.equal(resolveLigaMatchSystem({ match_system: 'swiss' }), 'swiss');
  assert.equal(resolveLigaMatchSystem({ match_system: 'knockout' }), 'knockout');
  assert.equal(resolveLigaMatchSystem({}), 'swiss');
  assert.equal(resolveLigaMatchSystem({ match_system: null }), 'swiss');
  assert.equal(resolveLigaMatchSystem({ match_system: '' }), 'swiss');
});

// ── Det, ligasiden viser ────────────────────────────────────────────────────

test('antal runder: gætter på fyldte pladser, til ligaen er startet', () => {
  assert.equal(ligaRoundsLabel({ match_system: 'round_robin', max_teams: 8 }), 'Op til 7 runder');
  assert.equal(ligaRoundsLabel({ match_system: 'round_robin', max_teams: 7 }), 'Op til 7 runder');
  assert.equal(ligaRoundsLabel({ match_system: 'knockout', max_teams: 8 }), 'Op til 3 runder');
  assert.equal(ligaRoundsLabel({ match_system: 'swiss', max_teams: 8 }), 'Op til 4 runder');
  assert.equal(ligaRoundsLabel({ match_system: 'round_robin', max_teams: 8, num_divisions: 2 }), 'Op til 3 runder');
  assert.equal(ligaRoundsLabel({ match_system: 'knockout', max_teams: 2 }), 'Op til 1 runde');
  // Startet: det rigtige tal. Uden loft over hold kan man ikke vide det.
  assert.equal(ligaRoundsLabel({ match_system: 'round_robin', max_teams: 8, total_rounds: 3 }), '3 runder');
  assert.equal(ligaRoundsLabel({ match_system: 'round_robin', max_teams: null }), '');
  assert.equal(plannedLigaRounds({ max_teams: 1 }), null);
});

test('så mange runder lægger databasen også', () => {
  assert.deepEqual([2, 3, 4, 5, 6, 8, 9, 16].map(swissTotalRounds), [1, 3, 3, 4, 4, 4, 5, 5]);
  assert.deepEqual([2, 3, 4, 5, 8, 9, 16].map(knockoutTotalRounds), [1, 2, 2, 3, 3, 4, 4]);
});

test('holdets plads er i dets egen division', () => {
  const teams = [...makeTeams(2, { division: 1 }), ...makeTeams(2, { division: 2, eloStart: 1000 }).map((t) => ({ ...t, id: `b${t.id}` }))];
  const won = (team1_id, team2_id) => ({ team1_id, team2_id, winner_id: team1_id, status: 'reported', score_text: '6-1, 6-1' });
  const league = { match_system: 'round_robin', num_divisions: 2 };
  const ranking = leagueRanking(league, teams, [won('t1', 't2'), won('bt1', 'bt2')]);
  assert.deepEqual(leagueTeamRank(league, ranking, 'bt1'), { rank: 1, of: 2 });
  assert.deepEqual(leagueTeamRank(league, ranking, 'bt2'), { rank: 2, of: 2 });
  // To divisioner er planlagt, men der kom kun hold nok til én.
  assert.equal(leagueTeamRank(league, ranking.map((t) => ({ ...t, division: 1 })), 'bt1').of, 4);
  assert.equal(leagueTeamRank(league, ranking, 'findes ikke'), null);
});

test('ligaens egne point bruges i stillingen, men ikke i knockout', () => {
  const teams = makeTeams(2);
  const matches = [{ team1_id: 't1', team2_id: 't2', winner_id: 't2', status: 'reported', score_text: '6-1, 6-1', round_number: 1 }];
  const table = leagueRanking({ match_system: 'round_robin', points_win: 2, points_loss: 0 }, teams, matches);
  assert.deepEqual([table[0].id, table[0].points], ['t2', 2]);
  assert.deepEqual(leagueRanking({ match_system: 'knockout' }, teams, matches).map((t) => [t.id, t.out]), [['t2', false], ['t1', true]]);
});
