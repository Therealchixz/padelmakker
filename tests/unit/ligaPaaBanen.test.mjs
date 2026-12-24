/**
 * Ligaen må ikke gå i stå (ejeren 24. dec. 2026). Databasens del står i
 * supabase/sql/liga_og_2v2_gaar_ikke_i_staa.sql.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  correctableLeagueMatch, reportLeagueMatch, resultSavedText, startLeague, startLeagueQuestion, teamStillIn, winnerFirstScore,
} from '../../src/lib/ligaRun.js';
import { computeStandings, knockoutRanking, leagueScoreText } from '../../src/lib/ligaStandings.js';
import { buildMineOtherItems } from '../../src/lib/mineKampeItems.js';
import { fetchWithLimit, limitMsFor } from '../../src/lib/fetchWithLimit.js';
import { NO_NET } from '../../src/lib/rpcRunner.js';

test('starten siger, hvem der ikke kommer med', () => {
  const league = { name: 'Vinterliga', match_system: 'round_robin' };
  const teams = [{ status: 'ready' }, { status: 'ready' }, { status: 'pending' }];
  assert.equal(
    startLeagueQuestion(league, teams),
    'Start "Vinterliga" med 2 hold? 1 hold kommer ikke med, fordi makkeren ikke har svaret. Der kan ikke komme flere med bagefter. Alle kampe bliver lagt med det samme.',
  );
  assert.match(startLeagueQuestion({ name: 'A', match_system: 'swiss' }, teams.slice(0, 2)), /med 2 hold\? Der kan ikke komme flere med bagefter\. Runde 1/);
});

test('databasens fejl står i hverdagssprog, og et kort hul i nettet klares af sig selv', async () => {
  const says = (data) => ({ rpc: async () => ({ data, error: null }) });
  await assert.rejects(startLeague(says({ success: false, error: 'teams_changed' }), 'l', 4), /lige kommet eller gået et hold/);
  await assert.rejects(
    reportLeagueMatch(says({ success: false, error: 'bad_score', message: 'Et sæt kan ikke ende 9-9.' }), { matchId: 'm', winnerId: 'w', score: '9-9' }),
    /9-9/,
  );
  let calls = 0;
  const blip = { rpc: async () => { calls += 1; return calls === 1 ? { data: null, error: { message: 'Failed to fetch' } } : { data: { success: true, round: 2 }, error: null }; } };
  assert.equal((await reportLeagueMatch(blip, { matchId: 'm', winnerId: 'w', score: '6-4, 6-4' })).round, 2);
  const gone = { rpc: async () => ({ data: null, error: { message: 'Failed to fetch' } }) };
  await assert.rejects(startLeague(gone, 'l', 4), (e) => e.code === 'net' && e.message === NO_NET);
});

test('efter et resultat får man at vide, om næste runde er klar, eller om ligaen er slut', () => {
  assert.equal(resultSavedText(1, { round: 1, status: 'active' }), 'Resultatet er gemt.');
  assert.equal(resultSavedText(1, { round: 2, status: 'active' }), 'Resultatet er gemt. Runde 2 er klar.');
  assert.match(resultSavedText(3, { round: 3, status: 'completed' }), /Ligaen er slut/);
});

test('scoren skrives med vinderens tal først, og vises fra ens egen side bagefter', () => {
  const set = (a, b, tb = []) => ({ gamesTeam1: a, gamesTeam2: b, tiebreakTeam1: tb[0], tiebreakTeam2: tb[1] });
  assert.equal(winnerFirstScore({ winner: 'team2', sets: [set(4, 6), set(3, 6)] }), '6-4, 6-3');
  assert.equal(winnerFirstScore({ winner: 'team1', sets: [set(6, 4), set(6, 3)] }), '6-4, 6-3');
  assert.equal(leagueScoreText('6-4, 7-6 (TB 7-5)', true), '6-4, 7-6 (TB 7-5)');
  assert.equal(leagueScoreText('6-4, 7-6 (TB 7-5)', false), '4-6, 6-7 (TB 5-7)');
});

test('kun det hold, der skrev resultatet, kan rette det, og kun det første døgn', () => {
  const now = Date.parse('2026-12-24T12:00:00Z');
  const team = { id: 't1', player1_id: 'a', player2_id: 'b' };
  const match = { id: 'm', round_number: 2, team1_id: 't2', team2_id: 't1', status: 'reported', score_text: '6-4, 6-4', reported_by: 'b', reported_at: '2026-12-24T09:00:00Z' };
  assert.equal(correctableLeagueMatch([match], team, now)?.id, 'm');
  assert.equal(correctableLeagueMatch([{ ...match, reported_by: 'c' }], team, now), null);
  assert.equal(correctableLeagueMatch([{ ...match, reported_at: '2026-12-23T09:00:00Z' }], team, now), null);
  assert.equal(correctableLeagueMatch([{ ...match, score_text: null }], team, now), null);
  assert.equal(correctableLeagueMatch([match], null, now), null);
});

test('et hold, der har trukket sig, står nederst og er ikke med længere', () => {
  const teams = [{ id: 'a', elo_combined: 3, stopped: true }, { id: 'b', elo_combined: 2 }, { id: 'c', elo_combined: 1 }];
  const matches = [{ team1_id: 'a', team2_id: 'b', winner_id: 'a', status: 'reported', score_text: '6-0, 6-0', round_number: 1 }];
  assert.deepEqual(computeStandings(teams, matches).map((t) => t.id), ['c', 'b', 'a']);
  const ko = knockoutRanking(teams, matches);
  assert.deepEqual(ko.map((t) => [t.id, t.out]), [['c', false], ['a', true], ['b', true]]);
  assert.equal(teamStillIn(teams[0], ko), false);
  assert.equal(teamStillIn(teams[1], ko), false);
  assert.equal(teamStillIn(teams[2], ko), true);
  assert.equal(teamStillIn(null, ko), false);
});

test('Mine kampe viser kun den runde, I er i, og ikke de runder, I sad over', () => {
  const teams = [{ id: 't1', name: 'Os', league_id: 'L', leagues: { id: 'L', name: 'Liga', status: 'active', current_round: 2 } }];
  const row = (n, rest) => ({ id: `m${n}`, league_id: 'L', round_number: n, team1_id: 't1', team2_id: 't2', status: 'pending', ...rest });
  const { upcoming, played } = buildMineOtherItems({
    teams,
    teamNames: { t2: 'Dem' },
    leagueMatches: [
      row(1, { team2_id: null, status: 'reported', winner_id: 't1' }),
      row(2, { status: 'reported', winner_id: 't2', score_text: '6-4, 6-2' }),
      row(3, {}),
    ],
  }, '2026-12-24');
  assert.deepEqual(played.map((p) => [p.result, p.score]), [['loss', '4-6, 2-6']]);
  assert.deepEqual(upcoming.map((u) => u.whenLabel), ['I gang']);
});

test('et kald, der aldrig får svar, ender i en fejl', async (t) => {
  assert.equal(limitMsFor('https://x/rest/v1/matches'), 20000);
  assert.equal(limitMsFor('https://x/functions/v1/send-push'), 60000);
  assert.equal(limitMsFor('https://x/storage/v1/object/avatars'), 120000);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  t.mock.method(globalThis, 'fetch', (_url, { signal }) => new Promise((_, reject) => {
    signal.addEventListener('abort', () => reject(new DOMException('afbrudt', 'AbortError')));
  }));
  const late = assert.rejects(fetchWithLimit('https://x/rest/v1/matches'), /timeout/);
  t.mock.timers.tick(20000);
  await late;
  // Afbryder appen selv kaldet, er det ikke nettets skyld.
  const own = new AbortController();
  const stopped = assert.rejects(fetchWithLimit('https://x/rest/v1/matches', { signal: own.signal }), { name: 'AbortError' });
  own.abort();
  await stopped;
  assert.match(readFileSync('src/lib/supabase.js', 'utf8'), /global: \{ fetch: fetchWithLimit \}/);
});
