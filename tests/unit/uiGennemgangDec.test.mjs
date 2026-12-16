import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { countLabel, kampeCount } from '../../src/lib/danishCount.js';
import { clockDa } from '../../src/lib/clockDa.js';
import { formatMatchPricePerPerson, relativeDayLabelDa } from '../../src/lib/matchDisplayUtils.js';
import { kampeFocusFooterLabel } from '../../src/lib/kampeFocusNavigation.js';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

// UI-gennemgang 16. dec. 2026: små fejl i tekster og tal, som brugerne kunne se.

test('ental og flertal: "1 kamp", aldrig "1 kampe"', () => {
  assert.equal(kampeCount(1), '1 kamp');
  assert.equal(kampeCount(2), '2 kampe');
  assert.equal(kampeCount(0), '0 kampe');
  assert.equal(kampeCount(undefined), '0 kampe');
  assert.equal(countLabel(1, 'spiller', 'spillere'), '1 spiller');
  assert.equal(countLabel(3, 'plads', 'pladser'), '3 pladser');
});

test('klokkeslæt skrives med kolon som i resten af appen', () => {
  assert.equal(clockDa(new Date(2026, 11, 16, 7, 5)), '07:05');
  assert.equal(clockDa('ikke en dato'), '');
});

test('korte dagsord på lister: i dag, i morgen, ugedag, ellers dato', () => {
  const today = '2026-12-16';
  assert.equal(relativeDayLabelDa('2026-12-16', today), 'i dag');
  assert.equal(relativeDayLabelDa('2026-12-17', today), 'i morgen');
  assert.equal(relativeDayLabelDa('2026-12-19', today), 'lørdag');
  assert.equal(relativeDayLabelDa('2026-12-26', today), '26. dec.');
  assert.equal(relativeDayLabelDa('2027-05-05', today), '5. maj');
  assert.equal(relativeDayLabelDa('', today), '');
});

test('prisen fra opretteren vises på 2v2-kampen', () => {
  assert.equal(formatMatchPricePerPerson({ price_per_person: 85, payment_method: 'mobilepay' }), '85 kr. pr. person · MobilePay');
  assert.equal(formatMatchPricePerPerson({ price_per_person: 42.5, payment_method: 'cash' }), '42,50 kr. pr. person · betales ved fremmøde');
  assert.equal(formatMatchPricePerPerson({ price_per_person: 0, payment_method: 'mobilepay' }), null);
  assert.equal(formatMatchPricePerPerson({ price_per_person: 85, payment_method: 'free' }), null);
  assert.equal(formatMatchPricePerPerson(null), null);
  const sheet = read('src/components/kampe/KampeMatchDetailSheet.jsx');
  assert.match(sheet, /formatMatchPricePerPerson\(match\)/);
});

test('notifikationer siger, hvad et tryk åbner', () => {
  assert.equal(kampeFocusFooterLabel('americano', 'americano_started'), 'Tryk for at åbne turneringen →');
  assert.equal(kampeFocusFooterLabel('liga', 'league_started'), 'Tryk for at åbne ligaen →');
  assert.equal(kampeFocusFooterLabel('padel', 'match_join'), 'Tryk for at gå til kampen →');
});

test('danske ord i stedet for engelske og blandede', () => {
  const kampe = read('src/dashboard/KampeTab.jsx');
  assert.doesNotMatch(kampe, /Creator-værktøjer|Indrapportér resultat/);
  assert.match(kampe, /"Opretter-værktøjer"/);
  assert.match(kampe, /label: "Indtast resultat"/);
  const profil = read('src/dashboard/ProfilTab.jsx');
  assert.doesNotMatch(profil, /Performance ·|Sejrsstreak|2v2-ranking|Handlinger ·/);
  assert.doesNotMatch(read('src/dashboard/LigaDetailSheet.jsx'), />W-L</);
  assert.doesNotMatch(read('src/dashboard/LigaSelectedDetail.jsx'), /Indberét resultat/);
  assert.doesNotMatch(read('src/components/LevelRangeSlider.jsx'), /\$\{l\}\.0/);
  assert.doesNotMatch(read('src/components/landing/LandingStoryScreens.jsx'), /lvl: '\d\.\d'/);
  assert.doesNotMatch(read('src/dashboard/MatchSearchFilterPage.jsx'), /Flexibel \//);
});

test('Americano-tilmelding er skærmens lime hovedknap og siger "Tilmeld mig"', () => {
  const tab = read('src/features/americano/AmericanoTab.tsx');
  assert.match(tab, /className="pm-kd-primary"[\s\S]{0,200}onClick=\{\(\) => joinTournament\(t\)\}/);
  assert.match(tab, /`Tilmeld mig · \$\{slotsConfigured - partCount\}/);
  assert.doesNotMatch(tab, /generér runder\)/);
});
