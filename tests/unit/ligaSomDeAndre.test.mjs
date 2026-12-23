/**
 * Ejeren 23. dec. 2026: en spillet liga åbner ligaen (ikke kampene), toppen viser et kort
 * ligesom 2v2 og Americano, og admin kan rette ligaresultater med flere sæt.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { leagueMatchToPadelResult } from '../../src/lib/ligaStandings.js';
import { regionMapView } from '../../src/lib/venueCoords.js';
import { APP_REGIONS } from '../../src/lib/appRegions.js';

const read = (rel) => readFileSync(rel, 'utf8');

test('"Se resultater" og "Se stillingen" åbner ligaen, og kampene ligger derinde', () => {
  const overview = read('src/dashboard/LigaOverview.jsx');
  assert.match(overview, /label: 'Se resultater', secondary: true \}/);
  assert.match(overview, /label: 'Se stillingen', secondary: true \}/);
  assert.doesNotMatch(overview, /onSchedule/);
  assert.match(read('src/dashboard/LigaSelectedDetail.jsx'), /onClick=\{onSchedule\}>Se alle kampe</);
});

test('ligaens top viser et kort over landsdelen', () => {
  for (const region of APP_REGIONS) {
    const view = regionMapView(region);
    assert.ok(view, `mangler kort for ${region}`);
    assert.ok(view.latitude > 54.5 && view.latitude < 58 && view.longitude > 8 && view.longitude < 15.5, region);
  }
  assert.equal(regionMapView('Ukendt'), null);
  assert.equal(regionMapView(null), null);
  assert.match(read('src/components/kampe/EventDetailHero.jsx'), /regionMapView\(region\)/);
  assert.match(read('src/dashboard/LigaDetailSheet.jsx'), /region=\{regionLabel\}/);
});

test('en gemt ligakamp vises i "Ret resultat" fra hold 1', () => {
  const m = (score, winner) => leagueMatchToPadelResult({ team1_id: 'a', team2_id: 'b', winner_id: winner, score_text: score }, 'A', 'B');
  const games = (r) => r.sets.map((s) => [s.gamesTeam1, s.gamesTeam2]);
  assert.deepEqual(games(m('6-4, 6-3', 'a')), [[6, 4], [6, 3]]);
  // Skrevet af det hold, der vandt: vendes, når det var hold 2.
  assert.deepEqual(games(m('6-4, 3-6, 6-1', 'b')), [[4, 6], [6, 3], [1, 6]]);
  const tb = m('7-6 (TB 7-4), 6-2', 'b');
  assert.deepEqual(tb.sets[0], { setNumber: 1, gamesTeam1: 6, gamesTeam2: 6, tiebreakTeam1: 4, tiebreakTeam2: 7 });
  assert.equal(tb.winner, 'team2');
  assert.deepEqual(m(null, 'a').sets, []);
});

test('admin retter med samme sætvindue som spillerne, og databasen tager 1-3 sæt', () => {
  const editor = read('src/components/AdminLeagueResultEditor.jsx');
  assert.match(editor, /<PadelMatchResultInput/);
  assert.match(editor, /title=\{editing \? 'Ret resultat' : 'Ret liga-resultater'\}/);
  assert.match(editor, /nextRoundWarning\(match, winnerId\)/);
  const file = readdirSync('supabase/migrations').find((f) => f.endsWith('_admin_ret_liga_flere_saet.sql'));
  const sql = read(`supabase/migrations/${file}`);
  assert.equal(sql, read('supabase/sql/admin_ret_liga_flere_saet.sql'));
  assert.match(sql, /is_admin\(\) IS NOT TRUE/);
  assert.match(sql, /REVOKE ALL ON FUNCTION public\._league_score_error\(text\) FROM PUBLIC/i);
});
