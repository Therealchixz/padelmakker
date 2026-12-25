/**
 * Skift plads på 2v2 (ejeren 25. dec. 2026): et tryk på pilene viste først Hold 2 venstre og lige
 * efter højre. Appen gættede på den gamle side, og databasen valgte siden efter profilen.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { movePlayerToSeat, shownSeat, sideOnOtherTeam } from '../../src/lib/matchTeams.js';

const anna = { id: '1', user_id: 'a', team: 1, court_side: 'left' };
const bo = { id: '2', user_id: 'b', team: 2, court_side: 'left' };
const gaest = { id: '3', user_id: null, is_guest: true, team: 1, court_side: 'right' };

test('pilene flytter til det andet hold på samme side, når den er ledig', () => {
  assert.equal(sideOnOtherTeam([anna], 'a', 2), 'left');
  assert.equal(sideOnOtherTeam([{ ...anna, court_side: 'right' }], 'a', 2), 'right');
  assert.equal(sideOnOtherTeam([anna, bo], 'a', 2), 'right');
  assert.equal(sideOnOtherTeam([anna, bo, { ...bo, id: '4', user_id: 'c', court_side: 'right' }], 'a', 2), null);
});

test('siden er den, skærmen viser, også når den ikke er gemt', () => {
  assert.deepEqual(shownSeat([{ ...anna, court_side: null }], 'a'), { team: 1, side: 'left' });
  assert.deepEqual(shownSeat([gaest, { ...anna, court_side: null }], 'a'), { team: 1, side: 'left' });
  assert.equal(shownSeat([gaest], 'a'), null);
});

test('flytningen viser den nye plads, og de andre bliver siddende', () => {
  const after = movePlayerToSeat([anna, bo], 'a', { team: 2, side: 'right' });
  assert.deepEqual(shownSeat(after, 'a'), { team: 2, side: 'right' });
  assert.deepEqual(shownSeat(after, 'b'), { team: 2, side: 'left' });
});

test('sidder makkeren der allerede, bytter de to side, også når det er en gæst', () => {
  const after = movePlayerToSeat([anna, gaest], 'a', { team: 1, side: 'right' });
  assert.deepEqual(after.map((p) => p.court_side), ['right', 'left']);
});

test('hver flytning går samme vej: én ny plads på skærmen, før databasen har svaret', () => {
  const kampe = readFileSync('src/dashboard/KampeTab.jsx', 'utf8');
  const move = kampe.slice(kampe.indexOf('const moveToSeat'), kampe.indexOf('const addGuest'));
  assert.ok(move.indexOf('movePlayerToSeat(') < move.indexOf('await applyMatchPlayerTeam('));
  assert.ok(move.indexOf('await applyMatchPlayerTeam(') < move.indexOf('await applyMatchPlayerCourtSide(matchId, targetUserId, side)'));
  // Listen henter også nyt af sig selv. Sker det midt i en flytning, må den halve plads ikke vises.
  assert.match(kampe, /const isStale = \(\) => reqId !== loadDataReqIdRef\.current \|\| movingSeatRef\.current;/);
  assert.ok(move.indexOf('movingSeatRef.current = false') < move.indexOf('await loadData()'));
  assert.equal(kampe.match(/await applyMatchPlayerTeam\(/g).length, 1);
  // Knapperne må ikke forsvinde, mens flytningen gemmes. Så blinker siden.
  const view = readFileSync('src/components/kampe/MatchCourtView.jsx', 'utf8');
  assert.doesNotMatch(view, /'-switch|'-side'/);
});
