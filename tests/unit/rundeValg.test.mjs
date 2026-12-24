import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const files = (dir) => readdirSync(dir).flatMap((n) => {
  const p = join(dir, n);
  return statSync(p).isDirectory() ? files(p) : [p];
});

test('faner i en rund kasse brydes aldrig over flere linjer (ejeren 24. dec. 2026)', () => {
  const src = new URL('../../src', import.meta.url).pathname;
  const hits = files(src).filter((p) => /\.(jsx|tsx|css)$/.test(p) && readFileSync(p, 'utf8').includes('pm-pill-tabs--wrap'));
  assert.deepEqual(hits, []);
});

test('Rediger profil: region er én linje med en liste, og svarene er runde knapper', () => {
  const profil = read('src/dashboard/ProfilTab.jsx');
  assert.match(profil, /<RegionPickerRow\s+field/);
  for (const label of ['Spillestil', 'Foretrukken side på banen', 'Hvad søger du mest?', 'Hvornår kan du spille?', 'Spilledage']) {
    assert.match(profil, new RegExp(`<ChipGroup\\s+label="${label.replace('?', '\\?')}"`), label);
  }
});

test('makkerfilteret bruger de samme knapper som profilen', () => {
  const filter = read('src/dashboard/MakkerSearchFilterPage.jsx');
  assert.equal(filter.match(/<ChipGroup/g)?.length, 3);
  assert.doesNotMatch(filter, /fontSize: 12\b/);
});

test('et valgt svar er markeret, så appen spørger, før ændringer går tabt', () => {
  assert.match(read('src/components/ChipGroup.jsx'), /aria-pressed=\{active\}/);
  assert.match(read('src/lib/useCloseOnBack.js'), /\[aria-pressed\]/);
});
