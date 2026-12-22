import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const src = (rel) => readFile(new URL(`../../${rel}`, import.meta.url), 'utf8');

test('niveau-felterne viser komma og ikke punktum', async () => {
  const field = await src('src/components/LevelNumberInput.jsx');
  assert.match(field, /const shown = draft \?\? \(value == null \? '' : formatPlaytomicLevel\(value\)\);/);
  assert.match(field, /const n = Number\(raw\.replace\(',', '\.'\)\);/);
  for (const f of ['src/components/LevelRangeSlider.jsx', 'src/components/PlaytomicLevelPicker.jsx']) {
    const s = await src(f);
    assert.doesNotMatch(s, /type="number"/, f);
    assert.match(s, /<LevelNumberInput/, f);
  }
});

test('bundmenuen har plads til "Makkere" på 320px', async () => {
  const css = await src('src/styles/mere.css');
  assert.match(css, /@media \(max-width: 359px\) \{\s*\.pm-mobile-bottom-nav\.pm-nav-v4 \{\s*grid-template-columns: 1fr 1fr 70px 1fr 1fr;/);
});
