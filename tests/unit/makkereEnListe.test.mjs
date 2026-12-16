import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

// Ejeren 16. dec. 2026: på Find makker skal den samme spiller ikke stå to (eller tre) gange.
test('Find makker viser enten kortet med forslag eller én samlet liste', () => {
  const src = read('src/dashboard/MakkereTab.jsx');
  assert.match(src, /const makkerListMode = showAllSuggestions \|\| !hasSuggestionSheet;/);
  assert.match(src, /\{makkerListMode \? \(/);
  // Ingen faner (Forslag / Alle spillere / Favoritter) og ingen store forslagskort længere:
  // én liste, og Favoritter er et filter på den.
  assert.doesNotMatch(src, />Foreslåede makkere</);
  assert.doesNotMatch(src, /id: 'forslag'/);
  assert.doesNotMatch(src, /effectiveListTab/);
  assert.doesNotMatch(src, /function SuggestionCard/);
  assert.match(src, />Alle spillere</);
  assert.match(src, /onClick=\{\(\) => handleFilterChange\(\(\) => setFilterFav\(\(v\) => !v\)\)\}/);
  assert.match(src, /aria-pressed=\{filterFav\}/);
  // Boksen "N spillere matcher dit makker-filter" er væk.
  assert.doesNotMatch(src, /matcher dit makker-filter/);
  assert.doesNotMatch(src, /countSeekersMatchingMakkerFilter/);
  // "Se alle" åbner listen; man kommer tilbage med "Vis kort".
  assert.match(src, /onClick=\{\(\) => openMakkerList\(\)\}/);
  assert.match(src, /onClick=\{\(\) => setShowAllSuggestions\(false\)\}/);
  // Den der søger, får samme ord som i listen ("Søger kamp" / "Søger makker").
  assert.match(src, /\$\{seekingActivityLabelDisplay\(tp\)\} nu/);
  assert.doesNotMatch(src, /'Søger makker nu'/);
});

test('"Vis kort"-knappen er fælles for Kampe og Find makker', () => {
  const css = read('src/styles/app-v4.css');
  assert.match(css, /\.pm-listhead-back \{/);
  assert.match(read('src/dashboard/KampeTab.jsx'), /className="pm-listhead-back"/);
  assert.match(read('src/dashboard/MakkereTab.jsx'), /className="pm-listhead-back"/);
});
