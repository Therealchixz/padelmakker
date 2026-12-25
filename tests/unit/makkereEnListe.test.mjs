import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

// Ejeren 16. dec. 2026: på Find makker skal den samme spiller ikke stå to (eller tre) gange.
test('Find makker viser enten kortet med forslag eller én samlet liste', () => {
  const src = read('src/dashboard/MakkereTab.jsx');
  assert.match(src, /const makkerListMode = showAllSuggestions \|\| !hasSuggestionSheet;/);
  assert.match(src, /\{makkerListMode && !loadError \? \(/);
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

// Ejeren 23. dec. 2026: "Kriterier" og "Flere kriterier" stod ved siden af hinanden og gjorde
// to forskellige ting. Listen har ét "Filter"; hvem man får besked om, vælges et andet sted.
test('Find makker har ét sted at filtrere listen', () => {
  const src = read('src/dashboard/MakkereTab.jsx');
  // Ejeren 25. dec. 2026: valgene står i det samme ark som på Kampe, ikke som felter på siden.
  assert.match(src, /<FilterSheet\s+open=\{showFilters\}/);
  assert.doesNotMatch(src, /<select/);
  assert.match(src, /<SlidersHorizontal size=\{13\} aria-hidden \/>\s+Filter\n/);
  assert.doesNotMatch(src, /Flere kriterier|Dine makker-kriterier|\n\s+Kriterier\n/);
  const page = read('src/dashboard/MakkerSearchFilterPage.jsx');
  assert.match(page, /title="Besked om nye makkere"/);
  assert.doesNotMatch(page, />\s*Filter\s*</);
  const dash = read('src/dashboard/DashboardPage.jsx');
  assert.match(dash, /'makker-filter': \{ title: 'Besked om nye makkere'/);
  assert.match(dash, /'kamp-filter': \{ title: 'Besked om nye kampe'/);
});

test('Find makker har en "Vis kort"-knap tilbage fra listen', () => {
  const css = read('src/styles/app-v4.css');
  assert.match(css, /\.pm-listhead-back \{/);
  assert.match(read('src/dashboard/MakkereTab.jsx'), /className="pm-listhead-back"/);
});
