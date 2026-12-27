import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { daysLabel, sharedAvailabilityLabel, timesLabel } from '../../src/lib/sharedAvailability.js';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const page = read('src/dashboard/ProfileEditPage.jsx');

// Ejeren 24. dec. 2026, forslag "A": Rediger profil er en liste med dine svar.

test('alle svar har en linje, og intet er faldet ud', () => {
  const labels = [...page.matchAll(/<AnswerRow label="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(labels, [
    'Navn', 'Fødselsdato', 'Region', 'By',
    'Niveau', 'Spillestil', 'Side på banen', 'Du søger mest', 'Om dig som spiller',
    'Tider', 'Dage',
    'Rankedin', 'Blokerede spillere', 'Slet min konto',
  ]);
  assert.match(page, /Skift billede/);
  // Hver linje åbner noget, der findes.
  for (const [, key] of page.matchAll(/setOpen\('(\w+)'\)/g)) assert.match(page, new RegExp(`open === '${key}'`), key);
});

test('svarene gemmes ét ad gangen, og siden har ingen fælles gem-knap', () => {
  assert.doesNotMatch(page, /Gem ændringer/);
  assert.match(page, /queue\.current\.then\(\(\) => updateProfile\(fields\)\)/);
  // Går det galt, kommer det gamle svar tilbage, og man får det at vide.
  assert.match(page, /finally \{\s+setSaving\(/);
  assert.match(page, /showToast\(SAVE_FAILED, 'error'\)/);
});

test('et vindue med noget, der ikke er gemt, spørger, før det lukker', () => {
  const list = read('src/components/AnswerList.jsx');
  assert.match(list, /title: 'Vil du lukke uden at gemme\?'/);
  assert.match(list, /if \(busy \|\| asking\.current\) return;/);
  assert.match(page, /<AnswerWindow /);
  assert.match(read('src/components/WhenSheet.jsx'), /<AnswerSheet /);
});

test('et nyt svar sender ikke de gamle konto-oplysninger med', () => {
  const auth = read('src/lib/AuthContext.jsx');
  assert.doesNotMatch(auth, /const meta = \{ \.\.\.\(user\.user_metadata/);
});

test('et dobbelttryk lukker ikke arket igen og rammer ikke det bagved', () => {
  assert.match(read('src/components/BottomSheet.jsx'), /useBackdropClose\(open, onClose\)/);
  assert.match(read('src/components/ChoiceSheet.jsx'), /if \(closing\.current \|\| isSecondTap\(openedAt\.current, performance\.now\(\)\)\) return;/);
});

test('manglende region åbner listen med regioner med det samme', () => {
  const tab = read('src/dashboard/ProfilTab.jsx');
  assert.match(tab, /setRegionOpen\(true\)/);
  assert.match(tab, /updateProfile\(buildRegionPatch\(user, area\)\)/);
  assert.match(tab, /<ChoiceSheet\s*open=\{regionOpen\}/);
});

test('tider og dage som korte svar', () => {
  assert.equal(timesLabel(['Weekender', 'Aftener']), 'Aftener, weekender');
  assert.equal(timesLabel(['Flexibel']), 'Fleksibel');
  assert.equal(timesLabel([]), '');
  assert.equal(daysLabel(['sun', 'thu']), 'Tor, søn');
  assert.equal(daysLabel(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']), 'Alle dage');
  assert.equal(daysLabel(null), '');
  assert.equal(sharedAvailabilityLabel({ availability: ['Aftener'], available_days: [] }), 'Aftener · alle dage');
});
