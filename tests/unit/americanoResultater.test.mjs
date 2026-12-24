/**
 * Americano/Mexicano i gang og spillet: stilling og resultater i samme udseende som ligaen
 * (ejeren 23. dec. 2026: "Ja lav dem").
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import {
  americanoMatchScore,
  americanoPointsPerMatch,
  americanoRounds,
  americanoStandings,
  currentAmericanoRound,
  isAmericanoMatchDone,
} from '../../src/lib/americanoStandings.js';

const read = (rel) => readFileSync(rel, 'utf8');
const folk = ['Anna', 'Bo', 'Carl', 'Dorte', 'Eva'].map((n, i) => ({ id: `p${i}`, user_id: `u${i}`, display_name: n }));
const kamp = (round, ids, a = null, b = null, x = {}) => ({
  id: `r${round}`, round_number: round, court_index: 0,
  team_a_p1: `p${ids[0]}`, team_a_p2: `p${ids[1]}`, team_b_p1: `p${ids[2]}`, team_b_p2: `p${ids[3]}`,
  team_a_score: a, team_b_score: b, results_locked: a != null, ...x,
});

test('point pr. kamp er 16, 24 eller 32', () => {
  assert.deepEqual([16, 24, 32, 20, null].map((n) => americanoPointsPerMatch({ points_per_match: n })), [16, 24, 32, 16, 16]);
});

test('en kamp tæller kun, når holdenes point giver kampens point tilsammen', () => {
  assert.deepEqual(americanoMatchScore(kamp(1, [0, 1, 2, 3], 14, 10), 24), [14, 10]);
  assert.deepEqual(americanoMatchScore(kamp(1, [0, 1, 2, 3], 12, 12), 24), [12, 12]);
  assert.deepEqual(americanoMatchScore(kamp(1, [0, 1, 2, 3], 0, 24), 24), [0, 24]);
  assert.equal(americanoMatchScore(kamp(1, [0, 1, 2, 3], 14, 9), 24), null);
  assert.equal(americanoMatchScore(kamp(1, [0, 1, 2, 3]), 24), null);
});

test('stillingen: alle point tæller, lige point deler pladsen, og den sidste runde vises', () => {
  const kampe = [kamp(1, [0, 1, 2, 3], 14, 10), kamp(2, [4, 0, 1, 2], 14, 10), kamp(3, [0, 2, 3, 4])];
  const rows = americanoStandings(folk, kampe, 24);
  assert.deepEqual(rows.map((r) => [r.rank, r.name, r.points, r.played, r.lastRound]), [
    [1, 'Anna', 28, 2, 14],
    [2, 'Bo', 24, 2, 10],
    [3, 'Carl', 20, 2, 10],
    [4, 'Eva', 14, 1, 14],
    [5, 'Dorte', 10, 1, null],
  ]);
  const lige = americanoStandings(folk.slice(0, 4), [kamp(1, [3, 1, 2, 0], 14, 10)], 24);
  assert.deepEqual(lige.map((r) => [r.rank, r.name]), [[1, 'Bo'], [1, 'Dorte'], [3, 'Anna'], [3, 'Carl']]);
});

test('runden, der spilles, er den første med en kamp uden resultat', () => {
  const kampe = [kamp(1, [0, 1, 2, 3], 14, 10), kamp(2, [0, 2, 1, 3]), kamp(3, [0, 3, 1, 2])];
  assert.equal(currentAmericanoRound(kampe), 2);
  assert.equal(currentAmericanoRound([kampe[0]]), null);
  // Opretteren har låst kampen op igen.
  assert.equal(isAmericanoMatchDone(kamp(1, [0, 1, 2, 3], 14, 10, { results_locked: false })), false);
  const rækker = americanoRounds([{ ...kampe[1], court_index: 1, id: 'b' }, kampe[1], kampe[0]]);
  assert.deepEqual(rækker.map((r) => [r.round, r.matches.map((m) => m.id)]), [[1, ['r1']], [2, ['r2', 'b']]]);
});

test('i gang: din kamp først, så beskeder, stilling og kampe', () => {
  const panel = read('src/features/americano/AmericanoResultsPanel.tsx');
  const order = ['<AmericanoMyMatch', '{afterMatch ?', 'title="Stilling"', 'title="Kampe"'].map((t) => panel.lastIndexOf(t));
  assert.ok(order.every((n, i) => n > 0 && (i === 0 || n > order[i - 1])), order.join());
  assert.match(panel, /Du sidder over i denne runde/);
  assert.match(panel, /rpc\('report_americano_match_score'/);
  assert.match(panel, /rpc\('complete_americano_tournament'/);
  // Fejl fra databasen må ikke stå på skærmen med tekniske ord.
  assert.doesNotMatch(panel, /showToast\([^\n]*(message|msg|eloData\.error|String\()/);
});

test('alle, der ser siden, kan følge stillingen, og spillede turneringer har vinder og slutstilling', () => {
  const tab = read('src/features/americano/AmericanoTab.tsx');
  assert.match(tab, /const results = t\.status === 'playing' \? \(\s*<AmericanoResultsPanel/);
  assert.match(tab, /t\.status === 'completed' \? \(\s*<AmericanoFinalResults/);
  assert.doesNotMatch(tab, /live scoreboard/);
  const final = read('src/features/americano/AmericanoFinalResults.tsx');
  assert.match(final, /title="Slutstilling"/);
  assert.match(final, /Delt førsteplads/);
  assert.match(final, /'Skjul kampene' : 'Se alle kampe'/);
  // Opretteren kan melde en fejl i resultatet, ligesom på 2v2.
  assert.match(final, /\{isCreator \? \([\s\S]*?<ReportResultErrorButton\s+sourceType="americano"/);
  assert.equal(existsSync('src/features/americano/AmericanoCompletedCard.tsx'), false);
});

test('stilling og kampe bruger ligaens tabel og resultattavle', () => {
  const parts = read('src/features/americano/AmericanoScoreParts.tsx');
  assert.match(parts, /className="pm-ld-table pm-ar-table"/);
  assert.match(parts, /className="pm-kd-card pm-ld-list"/);
  assert.match(parts, /liga-detalje\.css/);
});

test('point trykkes ind på tal-knapper, uden tastatur, og det andet hold regnes ud', () => {
  const parts = read('src/features/americano/AmericanoScoreParts.tsx');
  assert.match(parts, /Array\.from\(\{ length: pointsPerMatch \+ 1 \}/, 'alle tal fra 0 til kampens point');
  assert.match(parts, /side === 0 \? \[value, pointsPerMatch - value\] : \[pointsPerMatch - value, value\]/);
  assert.doesNotMatch(parts, /<input/);
});

test('Mexicano laver én runde ad gangen, så siden viser det planlagte antal runder', () => {
  const utils = read('src/features/americano/americanoDisplayUtils.ts');
  assert.match(utils, /format === 'mexicano' \? Math\.max\(plannedRounds, progress\.totalRounds\)/);
  for (const f of ['AmericanoDetailSheet.tsx', 'AmericanoListCard.tsx']) {
    assert.match(read(`src/features/americano/${f}`), /shownTotalRounds\(tournament\.format, metaTotalRounds, roundProgress\)/, f);
  }
});
