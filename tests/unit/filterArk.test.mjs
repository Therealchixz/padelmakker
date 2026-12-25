import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { filterRowIsOn, filterRowText } from '../../src/lib/filterRows.js';
import {
  KAMPE_LIST_ELO_BANDS,
  getKampeListLevelBandLabel,
  kampeLevelFilterRangeFromUser,
  matchPassesKampeLevelBandFilter,
} from '../../src/lib/kampeListFilterCore.js';
import { dimColor, THEME_COLOR_LIGHT } from '../../src/lib/themeColor.js';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

// Ejeren 25. dec. 2026 om "Filtrér kampe": "Det ligner også vi design mæssigt skal rydde lidt op her?"

test('linjen viser det, man har valgt, og ved, om den skærer noget væk', () => {
  const options = [{ value: '', label: 'Alle niveauer' }, { value: 'close', label: 'Tæt på mit niveau (3,0–4,0)', short: '3,0–4,0' }];
  assert.equal(filterRowText({ label: 'Niveau', value: '', options }), 'Alle niveauer');
  assert.equal(filterRowText({ label: 'Niveau', value: 'close', options }), '3,0–4,0');
  assert.equal(filterRowIsOn({ value: '' }), false);
  assert.equal(filterRowIsOn({ value: 'close' }), true);

  const many = { label: 'Faciliteter', any: 'Ligegyldigt', options: [{ value: 'a', label: 'Parkering' }, { value: 'b', label: 'Bad' }] };
  assert.equal(filterRowText({ ...many, value: [] }), 'Ligegyldigt');
  // Samme rækkefølge som i listen, uanset hvad man trykkede på først.
  assert.equal(filterRowText({ ...many, value: ['b', 'a'] }), 'Parkering, Bad');
  assert.equal(filterRowIsOn({ value: [] }), false);
  assert.equal(filterRowIsOn({ value: ['a'] }), true);
  assert.equal(filterRowIsOn({ value: false }), false);
  assert.equal(filterRowIsOn({ value: true }), true);
});

// "Lidt bredere" og "Bredt" gav højst ±0,5 ligesom "Tæt på mit niveau".
test('de tre niveau-valg giver hvert sit spænd', () => {
  assert.deepEqual(kampeLevelFilterRangeFromUser('tight', 3.5), { min: 3, max: 4 });
  assert.deepEqual(kampeLevelFilterRangeFromUser('flex', 3.5), { min: 2.5, max: 4.5 });
  assert.deepEqual(kampeLevelFilterRangeFromUser('open', 3.5), { min: 1.5, max: 5.5 });
  assert.deepEqual(kampeLevelFilterRangeFromUser('open', 1.5), { min: 1, max: 3.5 });
  const labels = KAMPE_LIST_ELO_BANDS.filter((b) => b.delta).map((b) => getKampeListLevelBandLabel(b.id, 3.5));
  assert.equal(new Set(labels).size, 3);
  // En kamp på niveau 3,2–3,5 set fra niveau 4,5: for langt væk til "tæt på", men med i "lidt bredere".
  const match = { level_range: 'elo:947-974|booked:no' };
  assert.equal(matchPassesKampeLevelBandFilter(match, 'tight', 4.5), false);
  assert.equal(matchPassesKampeLevelBandFilter(match, 'flex', 4.5), true);
});

test('Kampe og Makkere bruger det samme filter uden forklarende tekster', () => {
  const kampe = read('src/components/kampe/KampeFilterSheet.jsx');
  assert.match(kampe, /<FilterSheet\s/);
  assert.match(read('src/dashboard/MakkereTab.jsx'), /<FilterSheet\s/);
  for (const src of [kampe, read('src/components/FilterSheet.jsx')]) {
    assert.doesNotMatch(src, /<p[\s>]/);
    assert.doesNotMatch(src, /Vi går efter banens region|en del af niveauet passer|Præferencer/);
  }
  // Region er én linje med en liste, også når man slår beskeder til uden at have en region.
  assert.match(read('src/components/ActiveSeekingPanel.jsx'), /<ChoiceSheet\s+open=\{regionModal != null\}/);
});

test('hvert aktivt filter på Kampe kan fjernes fra siden', () => {
  const src = read('src/dashboard/KampeTab.jsx');
  assert.match(src, /label: "Ledige pladser ×"/);
  assert.match(src, /label: "Booket bane ×"/);
});

test('et ark oven på et ark: det øverste har skærmen, Escape og klokken', () => {
  const css = read('src/styles/app-v4.css');
  const layer = (cls) => new RegExp(`\\.${cls} \\{[^}]*z-index: (\\d+);`).exec(css)?.[1];
  // Samme lag: så er det mørke bag det øverste ark over det nederste.
  assert.equal(layer('pm-sheet'), layer('pm-sheet-backdrop'));
  const focus = read('src/lib/useDialogFocus.js');
  assert.ok(focus.indexOf('if (inside && inside !== el) return;') < focus.indexOf("if (e.key === 'Escape') {"));
  assert.equal(dimColor(THEME_COLOR_LIGHT, 2), '#646669');
});
