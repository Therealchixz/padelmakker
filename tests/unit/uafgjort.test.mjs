/**
 * 2v2 (ejeren 25. dec. 2026): "det er jo ikke fordi den time er gået, at kampen skal gøres ugyldig …
 * endte 2-1, og så er det jo bare det hold med 2-1, der vinder. Og er det 1-1, så er det jo bare
 * uafgjort, men man kan stadigvæk få ELO."
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ONLY_LAST_SET, padelOutcome, superTiebreakSet } from '../../src/lib/padelSetRules.js';
import { validateSubmittedPadelResult } from '../../src/lib/padelResultGuards.js';
import { buildMatchResultInsertPayload } from '../../src/lib/matchResultPayload.js';
import { formatMatchResultScore, setsFromMatchResult } from '../../src/lib/matchResultScore.js';
import { matchResultRowToPadelResult } from '../../src/lib/matchResultFromRow.js';
import { calculate2v2EloChanges } from '../../src/lib/eloV2Math.js';
import { nytLine } from '../../src/lib/homeNyt.js';
import { lossPercent, rankPartnerOpponentRelations } from '../../src/lib/partnerOpponentRanking.js';
import { getKampeDetailStatusBadge, startedMatchLabel } from '../../src/lib/kampeListCardStatus.js';
import { buildKampeMatchLists } from '../../src/lib/matchListFilters.js';

/** "6-4 4-6 2-1" → sæt. "6-6(3-2)" er 6-6 med point. */
const sets = (text) => text.split(' ').map((s, i) => {
  const [, a, b, x, y] = /^(\d+)-(\d+)(?:\((\d+)-(\d+)\))?$/.exec(s);
  return {
    setNumber: i + 1, gamesTeam1: Number(a), gamesTeam2: Number(b),
    ...(x ? { tiebreakTeam1: Number(x), tiebreakTeam2: Number(y) } : {}),
  };
});
const outcome = (text) => {
  const o = padelOutcome(sets(text));
  return o.error ?? `${o.winner} ${o.team1Sets}-${o.team2Sets}`;
};

test('det hold, der fører i det sidste sæt, får sættet, og står det lige, er kampen uafgjort', () => {
  for (const [score, expected] of [
    ['6-4 4-6 2-1', 'team1 2-1'],
    ['6-4 4-6 1-2', 'team2 1-2'],
    ['6-4 4-6', 'draw 1-1'],
    ['6-4 4-6 1-1', 'draw 1-1'],
    ['6-4 2-2', 'team1 1-0'],
    ['6-4 2-3', 'draw 1-1'],
    ['4-3', 'team1 1-0'],
    ['3-3', 'draw 0-0'],
    ['6-5', 'team1 1-0'],
    ['6-6', 'draw 0-0'],
    ['6-6(3-2)', 'team1 1-0'],
    ['6-4 6-3', 'team1 2-0'],
    ['2-1 6-4', ONLY_LAST_SET],
    ['7-4', 'Ugyldigt sæt. Et sæt slutter 6-0 til 6-4, 7-5 eller 7-6.'],
    ['6-4 6-3 1-0', 'Kampen var afgjort efter to sæt, så der skal ikke være et tredje.'],
  ]) assert.equal(outcome(score), expected, score);
});

test('en super tiebreak kan også stoppe undervejs', () => {
  const both = sets('6-4 4-6');
  assert.equal(padelOutcome([...both, superTiebreakSet(8, 6)]).winner, 'team1');
  assert.equal(padelOutcome([...both, superTiebreakSet(5, 5)]).winner, 'draw');
  assert.equal(padelOutcome([...both, superTiebreakSet(10, 8)]).unfinished, false);
});

const players = [
  { user_id: 'a', team: 1, user_name: 'Sofie Krogh' }, { user_id: 'b', team: 1, user_name: 'Mads Holm' },
  { user_id: 'c', team: 2, user_name: 'Freja Lind' }, { user_id: 'd', team: 2, user_name: 'Emil Bach' },
];
const saved = (list) => {
  const o = padelOutcome(list);
  const result = { sets: list, winner: o.winner, completed: true };
  assert.equal(validateSubmittedPadelResult(result).ok, true);
  return buildMatchResultInsertPayload({ matchId: 'm', submittedBy: 'a', players, result });
};

test('det, der gemmes, vises og åbnes igen, er det samme, som blev tastet', () => {
  for (const [list, score, winner] of [
    [sets('6-4 4-6'), '6-4, 4-6', 'draw'],
    [sets('6-4 4-6 2-1'), '6-4, 4-6, 2-1', 'team1'],
    [sets('6-6(3-2)'), '6-6 (TB 3-2)', 'team1'],
    [[...sets('6-4 4-6'), superTiebreakSet(8, 6)], '6-4, 4-6, 8-6', 'team1'],
    [[...sets('6-4 4-6'), superTiebreakSet(5, 5)], '6-4, 4-6, 5-5', 'draw'],
  ]) {
    const row = saved(list);
    assert.equal(row.match_winner, winner, score);
    assert.equal(formatMatchResultScore(row), score);
    assert.equal(matchResultRowToPadelResult(row).winner, winner);
    assert.equal(padelOutcome(matchResultRowToPadelResult(row).sets).winner, winner, score);
    assert.equal(setsFromMatchResult(row).length, list.length);
  }
});

const elo = (ratings, winner = 'draw', gamesPlayed = 40) => calculate2v2EloChanges({
  players: ratings.map((rating, i) => ({ userId: `u${i}`, team: i < 2 ? 1 : 2, rating, gamesPlayed })),
  winner, team1Games: 10, team2Games: 10,
}).sort((a, b) => a.userId.localeCompare(b.userId)).map((r) => r.delta);

test('ELO ved uafgjort: favoritterne mister lidt, det andet hold får lidt, og lige hold bliver stående', () => {
  assert.deepEqual(elo([1000, 1000, 1000, 1000]), [0, 0, 0, 0]);
  const [a, b, c, d] = elo([1200, 1200, 1000, 1000]);
  assert.ok(a < 0 && b < 0 && c > 0 && d > 0);
  assert.equal(a + b + c + d, 0);
  assert.ok(Math.abs(a) < Math.abs(elo([1200, 1200, 1000, 1000], 'team2')[0]), 'mindre end ved et nederlag');
  // Makkere går altid samme vej, også når den ene er meget stærkere end den anden.
  const mixed = elo([1500, 1000, 1100, 1100]);
  assert.ok(mixed[0] <= 0 && mixed[1] <= 0 && mixed[2] >= 0 && mixed[3] >= 0, String(mixed));
});

test('databasen regner som appen', () => {
  const sql = readFileSync(new URL('../../supabase/sql/uafgjort_og_tid.sql', import.meta.url), 'utf8');
  assert.match(sql, /ARRAY\['team1'::text, 'team2'::text, 'draw'::text\]/);
  assert.match(sql, /WHEN v_draw THEN 1\.0/);
  assert.match(sql, /WHEN v_draw THEN 0\.5::numeric/);
  assert.match(sql, /CASE WHEN v_draw THEN 'draw'/);
  assert.match(sql, /interval '14 days'/);
});

test('"Nyt på PadelMakker" fortæller om en uafgjort kamp', () => {
  const row = {
    type: 'match_group', match_id: 'm1', winner: 'draw', score: '6-4, 4-6', court: 'Bane', date: '2026-12-25T19:00:00Z',
    players: players.map((p, i) => ({ id: p.user_id, name: p.user_name, team: i < 2 ? 1 : 2, win: false, change: 0 })),
  };
  const line = nytLine(row);
  assert.match(`${line.who} ${line.text}`, /Sofie.* og Mads.* spillede uafgjort mod Freja.* og Emil/);
  assert.match(line.sub, /6-4,\s4-6/);
});

test('uafgjort er ikke et nederlag i relationerne', () => {
  const rel = (id, games, wins, draws) => ({ id, asPartner: { games, wins, draws }, asOpponent: { games: 0, wins: 0, draws: 0 } });
  assert.equal(lossPercent({ games: 4, wins: 1, draws: 1 }), 50);
  assert.equal(lossPercent({ games: 4, wins: 2 }), 50);
  const { partners } = rankPartnerOpponentRelations([rel('x', 4, 2, 0), rel('y', 4, 2, 2)]);
  assert.equal(partners[0].id, 'y');
});

test('en kamp står ikke som "I gang" i dagevis, men mangler et resultat', () => {
  const match = { id: 'k', date: '2026-12-22', time: '18:00', time_end: '19:00' };
  const at = (t) => Date.parse(`2026-12-22T${t}:00+01:00`);
  assert.equal(startedMatchLabel({ match }, at('18:30')), null);
  assert.equal(startedMatchLabel({ match }, at('20:30')), null, 'de spiller måske videre');
  assert.equal(startedMatchLabel({ match, joined: true }, at('20:30')), 'Spiller I stadig?');
  assert.equal(startedMatchLabel({ match }, at('21:30')), 'Mangler resultat');
  assert.equal(startedMatchLabel({ match, hasResult: true }, at('21:30')), 'Venter på svar');
  assert.equal(getKampeDetailStatusBadge({ winnerTeam: 'draw' }).label, 'Uafgjort');
});

test('andres kampe, der bare mangler et resultat, fylder ikke på Kampe', () => {
  const match = { id: 'k', status: 'in_progress', date: '2026-12-22', time: '18:00', time_end: '19:00', max_players: 4 };
  const shown = (joined, t) => buildKampeMatchLists({
    matches: [match], matchPlayers: { k: players }, joinedMatchIds: new Set(joined ? ['k'] : []), currentUserId: 'a',
    now: Date.parse(`2026-12-${t}:00+01:00`),
  }).activeMatches.length;
  assert.deepEqual([shown(false, '22T18:30'), shown(false, '22T20:30'), shown(false, '22T21:30')], [1, 1, 0]);
  assert.equal(shown(true, '30T12:00'), 1, 'spillerne kan stadig skrive resultatet');
});

test('ligaen er uændret: alle sæt skal spilles færdigt', () => {
  const liga = readFileSync(new URL('../../src/dashboard/LigaSelectedDetail.jsx', import.meta.url), 'utf8');
  assert.doesNotMatch(liga, /mayStopEarly/);
});
