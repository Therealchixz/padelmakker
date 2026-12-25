import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');

test('PlaytomicLevelPicker supports fine-tuned decimal level', () => {
  const src = readFileSync(join(root, 'src/components/PlaytomicLevelPicker.jsx'), 'utf8');
  assert.match(src, /step=\{0\.1\}/);
  assert.match(src, /til beskrivelsen passer på dig lige nu/);
  // Intet niveau er valgt på forhånd ved oprettelse (ejeren 22. dec. 2026).
  assert.match(src, /chosen \? formatPlaytomicLevel\(level\) : '–'/);
  assert.match(src, /aria-live/);
  assert.doesNotMatch(src, /Hurtig valg/);
  // Feltet viser niveauet med komma ("4,0") og tager imod komma eller punktum.
  assert.match(src, /<LevelNumberInput/);
  const field = readFileSync(join(root, 'src/components/LevelNumberInput.jsx'), 'utf8');
  assert.match(field, /inputMode="decimal"/);
});

test('onboarding and profil use same PlaytomicLevelPicker', () => {
  const onboarding = readFileSync(join(root, 'src/components/opret/ProfilTrin.jsx'), 'utf8');
  const profil = readFileSync(join(root, 'src/dashboard/ProfileEditPage.jsx'), 'utf8');
  assert.match(onboarding, /levelNumeric/);
  assert.match(onboarding, /PlaytomicLevelPicker/);
  assert.match(profil, /levelNumeric/);
  assert.match(profil, /PlaytomicLevelPicker/);
  assert.doesNotMatch(onboarding, /Ikke sikker\? Vælg det niveau/);
  assert.doesNotMatch(onboarding, /ELO-vindue/);
});

test('levelBandTitleForNum maps slider values to full band text', () => {
  const constants = readFileSync(join(root, 'src/lib/platformConstants.js'), 'utf8');
  assert.match(constants, /levelBandTitleForNum/);
  assert.match(constants, /LEVEL_FINE_DESCS/);
  assert.match(constants, /Fair match/);
});

test('picker has no 1-7 scale marks under slider', () => {
  const src = readFileSync(join(root, 'src/components/PlaytomicLevelPicker.jsx'), 'utf8');
  assert.doesNotMatch(src, /SCALE_MARKS/);
});
