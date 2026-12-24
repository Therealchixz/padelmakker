import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { otherRegionLabel } from '../../src/lib/appRegions.js';
import { leagueEndedOn } from '../../src/lib/ligaDisplayUtils.js';

const read = (path) => readFileSync(path, 'utf8');

test('en færdig kamp viser ELO fra dengang: ændringen lægges ikke til to gange', () => {
  const kampe = read('src/dashboard/KampeTab.jsx');
  assert.match(kampe, /"match_id, user_id, change, old_rating"/);
  assert.match(kampe, /playerEloByUserId\[String\(p\.user_id\)\] = before\[String\(p\.user_id\)\] \?\? resolvePlayerElo\(p\)/);
});

test('Hjem skriver regionen på kampe, der ikke er i ens egen', () => {
  assert.equal(otherRegionLabel('Region Nordjylland', 'Region Hovedstaden'), 'Nordjylland');
  assert.equal(otherRegionLabel('Region Nordjylland', 'Nordjylland'), '');
  assert.equal(otherRegionLabel('', 'Region Hovedstaden'), '');
  assert.equal(otherRegionLabel('Region Nordjylland', null), '');
});

test('en liga, der er færdig før tid, sluttede den dag, den blev færdig', () => {
  assert.equal(leagueEndedOn({ end_date: '2027-02-24', completed_at: '2026-12-23T20:00:00Z' }), '2026-12-23');
  assert.equal(leagueEndedOn({ end_date: '2026-11-30', completed_at: '2026-12-02T09:00:00Z' }), '2026-11-30');
  assert.equal(leagueEndedOn({ end_date: '2026-11-30', completed_at: null }), '2026-11-30');
  assert.equal(leagueEndedOn({ end_date: null, completed_at: null }), null);
  // Lige efter midnat dansk tid er det en ny dag, også om vinteren.
  assert.equal(leagueEndedOn({ end_date: null, completed_at: '2026-12-23T23:30:00Z' }), '2026-12-24');
});

test('har man blokeret en spiller, er vedkommende ikke under Find makker, og man kan ikke invitere', () => {
  const makkere = read('src/dashboard/MakkereTab.jsx');
  assert.match(makkere, /allPlayers\.filter\(\(p\) => !hidden\.has\(String\(p\.id\)\)\)/);
  assert.match(makkere, /fetchDmHiddenUserIds\(user\.id\)/);
  const profil = read('src/dashboard/PlayerProfileModal.jsx');
  assert.match(profil, /iBlockedThem \? \([\s\S]*?Du har blokeret[\s\S]*?\) : \(onInviteMatch \|\| onMessage\)/);
});

test('menuen spørger, før en halvt rettet profil går tabt', () => {
  const dash = read('src/dashboard/DashboardPage.jsx');
  assert.match(dash, /if \(backStack\(\)\.askBeforeLeaving\(go\)\) return false;/);
  // Vælger man "Bliv her", må bundmenuen ikke lyse på den anden side.
  assert.match(read('src/components/MobileBottomNav.jsx'), /if \(onTab\(t\.id\) === false\) setPressedId\(null\);/);
});

test('er der kun én plads tilbage, er der intet hold at vælge', () => {
  const modal = read('src/dashboard/TeamSelectModal.jsx');
  assert.match(modal, /'Den sidste plads'/);
  assert.match(modal, /onSelect\(place\.team, place\.side\)/);
});

test('trykker man på en ledig plads, er hold og side allerede valgt', () => {
  assert.match(read('src/components/kampe/MatchCourtView.jsx'), /onJoin\(\{ team: teamNum, side \}\)/);
  assert.match(read('src/dashboard/KampeTab.jsx'), /detailCanJoin \? \(seat\) => void startJoin\(detailMatch\.id, detailMatch\.level_range, seat\)/);
  assert.match(read('src/dashboard/TeamSelectModal.jsx'), /seatIsFree \? seat : null/);
});

test('kommer nettet tilbage, prøver skærmen selv igen', () => {
  assert.match(read('src/components/ScreenState.jsx'), /addEventListener\('online', retry\)/);
  assert.match(read('src/lib/useLiveRefetch.js'), /addEventListener\('online', schedule\)/);
});

test('det andet tryk i et dobbelttryk lukker ikke det vindue, det første åbnede', () => {
  const hook = read('src/lib/useBackdropClose.js');
  assert.match(hook, /DOUBLE_TAP_MS = 350/);
  assert.match(hook, /isSecondTap\(openedAt\.current, performance\.now\(\)\)\) return;/);
  for (const f of ['AppModal', 'BottomSheet', 'ConfirmDialog']) {
    assert.match(read(`src/components/${f}.jsx`), /onClick=\{onBackdropClick\}/, f);
  }
});
