/**
 * 2v2 sæt for sæt (ejeren 25. dec. 2026): "Der skal i hvert fald være en måde for brugeren at
 * taste første kamp ind og vide den er gemt, så kan man gå videre til næste ... Så skal der være en
 * tydelig måde for brugeren at lukke kampen når man er færdig."
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { homeMatchStep } from '../../src/lib/homeUpcoming.js';
import { resultBannerTitle } from '../../src/lib/kampeListCardStatus.js';
import { isDecided, liveScoreboard, liveScoreText, liveSetsOf, nextSetLabel } from '../../src/lib/liveSets.js';
import { matchNextStepNote } from '../../src/lib/matchLifecycle.js';
import { emptySetForm, padelSetToForm, readSetForm } from '../../src/lib/padelSetForm.js';
import { padelOutcome } from '../../src/lib/padelSetRules.js';

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
const s = (team1, team2, tb1 = null, tb2 = null) => ({ team1, team2, tb1, tb2 });
const form = (games1, games2, tb1 = 0, tb2 = 0) => ({ games1, games2, tb1, tb2 });
const kamp = { id: 'k1', status: 'in_progress', date: '2026-12-22', time: '18:00:00', time_end: '19:30:00', current_players: 4, max_players: 4 };
const kl = (t, dag = '22') => Date.parse(`2026-12-${dag}T${t}:00+01:00`);

test('de gemte sæt læses fra kampen, og det, der ikke giver mening, tæller ikke med', () => {
  assert.deepEqual(liveSetsOf({ live_sets: [s(6, 3), s(6, 7, 5, 7)] }), [
    { setNumber: 1, gamesTeam1: 6, gamesTeam2: 3 },
    { setNumber: 2, gamesTeam1: 6, gamesTeam2: 7, tiebreakTeam1: 5, tiebreakTeam2: 7 },
  ]);
  for (const live_sets of [undefined, null, [], 'x', {}, [null], [s(6, 5)], [{}]]) assert.deepEqual(liveSetsOf({ live_sets }), []);
  assert.equal(liveSetsOf({ live_sets: [s(6, 3), s(4, 4), s(6, 1)] }).length, 1, 'efter et forkert sæt stopper vi');
  assert.deepEqual(liveSetsOf(null), []);
});

test('kampen er afgjort ved 2-0 og efter tre sæt, og aldrig efter ét', () => {
  const af = (...live_sets) => isDecided(liveSetsOf({ live_sets }));
  assert.equal(af(), false);
  assert.equal(af(s(6, 3)), false);
  assert.equal(af(s(6, 3), s(3, 6)), false);
  assert.equal(af(s(6, 3), s(7, 5)), true);
  assert.equal(af(s(6, 3), s(3, 6), s(7, 6, 10, 8)), true);
});

test('knappen og teksterne følger med stillingen', () => {
  const m = (...live_sets) => ({ ...kamp, live_sets });
  assert.deepEqual([m(), m(s(6, 3)), m(s(6, 3), s(2, 6)), m(s(6, 3), s(6, 2))].map(nextSetLabel), ['Skriv sæt 1', 'Skriv sæt 2', 'Skriv sæt 3', 'Afslut kampen']);
  assert.equal(liveScoreText(m(s(6, 3), s(6, 7, 5, 7)), 1), '6–3 · 6–7');
  assert.equal(liveScoreText(m(s(6, 3), s(2, 6)), 2), '3–6 · 6–2', 'set fra ens eget hold');
  assert.equal(liveScoreboard(m()), null);

  const note = (match, t, dag) => matchNextStepNote({ match, status: 'in_progress', joined: true, left: 0, isFull: true }, kl(t, dag));
  assert.equal(note(m(), '18:20'), 'Kampen er i gang. Gem hvert sæt, når det er slut.');
  assert.equal(note(m(s(6, 3), s(6, 2)), '19:00'), 'Kampen er afgjort. Afslut den, så resultatet bliver sendt.');
  assert.equal(note(m(s(6, 3)), '20:00'), 'Spiller I stadig? Afslut kampen, når I er færdige.');
  assert.equal(note(m(s(6, 3)), '10:00', '23'), 'Afslut kampen, så resultatet tæller med.');

  const banner = (match, t, dag) => resultBannerTitle({ match, when: 'i går', team: 1 }, kl(t, dag));
  assert.equal(banner(m(), '18:20'), 'Kampen er i gang. Skriv sæt 1');
  assert.equal(banner(m(s(6, 3)), '18:50'), 'Det står 6–3. Skriv sæt 2');
  assert.equal(banner(m(s(6, 3)), '20:00'), 'Spiller I stadig? Det står 6–3');
  assert.equal(banner(m(), '10:00', '23'), 'Indtast resultatet fra i går');
  assert.equal(banner(m(s(6, 3)), '10:00', '23'), 'Afslut kampen fra i går');
  assert.equal(homeMatchStep(m(s(6, 3)), kl('10:00', '23')).label, 'Afslut kampen');
  assert.equal(homeMatchStep(m(), kl('10:00', '23')).label, 'Tast resultat');
});

test('tallene, man er ved at skrive: tomt, færdigt, stoppet undervejs eller forkert', () => {
  assert.equal(readSetForm(0, emptySetForm()).empty, true);
  assert.deepEqual(readSetForm(0, form(6, 3)), { empty: false, error: null, done: true, stopped: false, winner: 'team1', set: { setNumber: 1, gamesTeam1: 6, gamesTeam2: 3 } });
  const midt = readSetForm(1, form(4, 2));
  assert.deepEqual([midt.done, midt.stopped], [false, true]);
  const forkert = readSetForm(1, form(7, 2));
  assert.deepEqual([forkert.done, forkert.stopped], [false, false]);
  assert.ok(forkert.error);
  assert.equal(readSetForm(2, form(0, 0, 10, 8), true).done, true);
  assert.equal(readSetForm(2, form(0, 0, 10, 9), true).done, false);
  // Et gemt sæt kommer uændret tilbage, når man trykker "Ret".
  for (const gemt of [s(6, 3), s(7, 6, 7, 5), s(7, 6), s(5, 7)]) {
    const [saet] = liveSetsOf({ live_sets: [gemt] });
    assert.deepEqual(readSetForm(0, padelSetToForm(saet)).set, saet);
  }
});

test('stopper man midt i sæt 2, tæller det som resten af appen siger', () => {
  const gemt = liveSetsOf({ live_sets: [s(6, 3)] });
  assert.equal(padelOutcome([...gemt, readSetForm(1, form(2, 4)).set]).winner, 'draw');
  assert.equal(padelOutcome([...gemt, readSetForm(1, form(4, 2)).set]).winner, 'team1');
});

test('vinduet: gem ét sæt, se det er gemt, og send aldrig af sig selv', () => {
  const modal = read('src/dashboard/KampSaetModal.jsx');
  assert.match(modal, /`Gem sæt \$\{index \+ 1\}`/);
  assert.match(modal, /<Check[^>]*\/>Gemt/);
  assert.match(modal, /Luk kampen uden resultat/);
  assert.equal((modal.match(/void send\(\)/g) || []).length, 1, 'kun knappen "Send resultat" sender');
  const tab = read('src/dashboard/KampeTab.jsx');
  assert.match(tab, /label: "Afslut kampen", onClick: \(\) => setResultMatch\(detailMatch\.id, "slut"\)/);
});

test('databasen: kun kampens spillere kan gemme, og ingen kan skrive stillingen uden om', () => {
  const sql = read('supabase/sql/saet_for_saet.sql');
  assert.match(sql, /ADD COLUMN[^;]*live_sets jsonb NOT NULL DEFAULT '\[\]'/);
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.save_match_set\([^)]*\) FROM PUBLIC, anon;/);
  for (const fejl of ['not_in_match', 'has_result', 'match_locked', 'set_order', 'bad_set', 'decided']) {
    assert.match(sql, new RegExp(`'${fejl}'`));
  }
  assert.match(sql, /NEW\.live_sets/);
  // Alle fejlkoder har en dansk tekst i appen.
  const join = read('src/lib/matchJoinUtils.js');
  for (const fejl of ['bad_set', 'set_order', 'decided', 'has_result', 'match_locked', 'not_in_match']) assert.match(join, new RegExp(`${fejl}: '`));
});
