/**
 * Ejeren 24. dec. 2026: 2v2 må ikke gå i stå på banen, når fire telefoner skriver, bekræfter,
 * starter og sletter på samme tid, eller når nettet er dårligt.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pendingResultNote, scoreSeenFrom } from '../../src/lib/matchResultScore.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const read = (rel) => readFileSync(join(root, rel), 'utf8');
const sql = read('supabase/sql/liga_og_2v2_gaar_ikke_i_staa.sql');
const kampe = read('src/dashboard/KampeTab.jsx');
const fn = (name) => sql.slice(sql.indexOf(`FUNCTION public.${name}(`)).split('$function$')[1];

const players = [
  { user_id: 'a', user_name: 'Anna Ask', team: 1 },
  { user_id: 'b', user_name: 'Bo Berg', team: 1 },
  { user_id: 'd', user_name: 'David Dal', team: 2 },
  { user_id: null, user_name: 'Gæst', team: 2, is_guest: true },
];
const result = { submitted_by: 'a', confirmed: false, score_display: '6-4, 3-6, 6-2' };

test('kampens side fortæller, hvad der er skrevet, og hvem der skal svare', () => {
  assert.equal(pendingResultNote({ result, players, userId: 'a' }), 'Du har skrevet 6-4, 3-6, 6-2. Modstanderne skal bekræfte det.');
  assert.equal(pendingResultNote({ result, players, userId: 'b' }), 'Anna har skrevet 6-4, 3-6, 6-2. Modstanderne skal bekræfte det.');
  assert.equal(pendingResultNote({ result, players, userId: 'd', needsMyAnswer: true }), 'Anna har skrevet 4-6, 6-3, 2-6. Passer det?');
  assert.equal(pendingResultNote({ result: { ...result, confirmed: true }, players, userId: 'a' }), '');
  assert.equal(pendingResultNote({ result, players, userId: 'fremmed' }), '');
  assert.equal(pendingResultNote({ result: null, players, userId: 'a' }), '');
});

test('scoren vises med ens eget hold først', () => {
  assert.equal(scoreSeenFrom('6-7 (TB 5-7), 6-4', 2), '7-6 (TB 7-5), 4-6');
  assert.equal(scoreSeenFrom('6-4', 1), '6-4');
  assert.equal(scoreSeenFrom(null, 2), '');
});

test('"Slet kamp" er ét skridt i databasen, så en kamp ikke kan ende halvt aflyst', () => {
  const body = fn('cancel_open_match');
  assert.match(body, /FOR UPDATE/);
  assert.match(body, /'not_creator'/);
  assert.match(body, /'has_result'/);
  assert.match(body, /NOT IN \('open', 'full'\)/);
  assert.match(body, /DELETE FROM public\.match_players[\s\S]*status = 'cancelled'/);
  assert.match(kampe, /await rpcCancelMatch\(matchId\)/);
  assert.doesNotMatch(kampe, /from\("match_players"\)\.delete/);
});

test('"Start kamp" kan fortrydes af alle fire, indtil der er et resultat', () => {
  const body = fn('undo_match_start');
  assert.match(body, /mp\.user_id = v_uid/);
  assert.match(body, /match_results r WHERE r\.match_id = p_match_id/);
  assert.match(body, /'full' ELSE 'open'/);
  assert.match(kampe, /onUndoStart=\{isPlayerInMatch && status === "in_progress" && !mr/);
});

test('et afvist resultat giver to nye døgn til at skrive det rigtige ind', () => {
  assert.match(sql, /AFTER DELETE ON public\.match_results\s+FOR EACH ROW WHEN \(OLD\.confirmed IS NOT TRUE\)/);
  assert.match(fn('expire_abandoned_in_progress_matches'), /greatest\(public\.match_end_at\(mt\.date, mt\.time, mt\.time_end\), mt\.result_rejected_at\) < now\(\) - interval '48 hours'/);
});

test('man bytter ikke sin makkers side væk ved at melde sig til', () => {
  const join2 = kampe.slice(kampe.indexOf('const joinMatchWithTeam'), kampe.indexOf('const patchMatchPlayerTeamLocally'));
  assert.doesNotMatch(join2, /set_match_player_court_side/);
  assert.match(join2, /result\?\.court_side \|\| courtSide/);
});
