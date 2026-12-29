/**
 * UX-gennemgangens punkt 8-11 (spillerprofil, kampdetalje, opret kamp, Kampe-toppen).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { myLevelRange } from '../../src/lib/matchCreateRow.js';
import { MATCH_DEFAULT_LEVEL_WINDOW } from '../../src/lib/padelLevelUtils.js';

const read = (rel) => readFileSync(new URL(`../../${rel}`, import.meta.url), 'utf8');

test('punkt 8: invitér og send besked står fast i bunden af spillerprofilen', () => {
  const src = read('src/dashboard/PlayerProfileModal.jsx');
  const scrollEnd = src.lastIndexOf('</div>\n        {/* Handlingerne');
  const bar = src.indexOf('className="pm-player-profile-actions"');
  assert.ok(bar > 0 && scrollEnd > 0 && bar > scrollEnd, 'knapperne skal ligge uden for det rullende indhold');
  assert.match(read('src/responsive.css'), /\.pm-player-profile-actions \{[\s\S]*?env\(safe-area-inset-bottom/);
});

test('punkt 9: holdnavne i stedet for "Vindere/Modstandere", og resultatet står ét sted', () => {
  const src = read('src/components/kampe/MatchResult.jsx');
  assert.doesNotMatch(src, /Modstandere"/);
  assert.match(src, /teamFirstNames\(players, fallback, \[\.\.\.t1, \.\.\.t2\], currentUserId\)/);
  // Samme tavle som i kvitteringen og "Bekræft resultat".
  assert.match(src, /<ResultatTavle/);
  // ELO står ved hver spillers navn, ikke også i sit eget kort (ejeren 29. dec. 2026).
  assert.doesNotMatch(src, /ELO<\//);
  assert.match(read('src/components/kampe/MatchCourtView.jsx'), /pm-kd-slot-elo-end/);
  const sheet = read('src/components/kampe/KampeMatchDetailSheet.jsx');
  assert.match(sheet, /const showBooked = matchPrefs\?\.booked != null && !isFinished;/);
});

test('punkt 10: standard-niveau er dit eget niveau ± 0,5', () => {
  assert.equal(MATCH_DEFAULT_LEVEL_WINDOW, 0.5);
  assert.deepEqual(myLevelRange({ level: 3.2 }), { min: 2.7, max: 3.7 });
});

test('punkt 10: opret-formularen spørger om én ting ad gangen og viser kortet, før man opretter', () => {
  // Ejeren 23. dec. 2026 valgte forslag B. Det afløser "een skaerm" fra 15. nov. 2026.
  for (const [file, steps] of [
    ['src/components/kampe/CreateMatchForm.jsx', 3],
    ['src/features/americano/CreateAmericanoTournamentForm.tsx', 5],
    ['src/dashboard/CreateLeagueForm.jsx', 4],
  ]) {
    const form = read(file);
    assert.match(form, new RegExp(`useOpretTrin\\(${steps}\\)`), file);
    assert.match(form, /<OpretTrin/, file);
    assert.match(form, /<Forhaandsvisning>/, `${file}: kortet vises først`);
    assert.match(form, /<RetListe/, `${file}: alt kan rettes fra det sidste trin`);
  }
  assert.match(read('src/components/opret/OpretDele.jsx'), /gratis/i, 'gratis, indtil der er en pris');
});

test('punkt 11: kampene kommer før forklaringen', () => {
  const tab = read('src/dashboard/KampeTab.jsx');
  assert.ok(
    tab.indexOf('<div className="pm-kampe-v2-list">') < tab.indexOf('Sådan fungerer 2v2-kampe'),
    'forklaringen skal stå under listen',
  );
});
