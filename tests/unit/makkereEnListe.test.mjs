import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

// Ejeren 16. dec. 2026: på Find makker skal den samme spiller ikke stå to gange.
test('Find makker viser enten kortet med forslag eller én samlet liste', () => {
  const src = read('src/dashboard/MakkereTab.jsx');
  assert.match(src, /const makkerListMode = showAllSuggestions \|\| !hasSuggestionSheet;/);
  assert.match(src, /\{makkerListMode \? \(/);
  // De fulde forslagskort er en fane i listen, ikke en ekstra sektion over "Søg makker".
  assert.doesNotMatch(src, />Foreslåede makkere</);
  assert.match(src, /\{ id: 'forslag', label: 'Forslag' \}/);
  assert.match(src, /\{effectiveListTab === 'forslag' \? \(/);
  assert.match(src, /onDismiss=\{dismissSuggestion\}/);
  // "Se alle" og filter-genvejen åbner listen; man kommer tilbage med "Vis kort".
  assert.match(src, /onClick=\{\(\) => openMakkerList\('forslag'\)\}/);
  assert.match(src, /openMakkerList\('all'\)/);
  assert.match(src, /onClick=\{\(\) => setShowAllSuggestions\(false\)\}/);
});

test('"Vis kort"-knappen er fælles for Kampe og Find makker', () => {
  const css = read('src/styles/app-v4.css');
  assert.match(css, /\.pm-listhead-back \{/);
  assert.match(read('src/dashboard/KampeTab.jsx'), /className="pm-listhead-back"/);
  assert.match(read('src/dashboard/MakkereTab.jsx'), /className="pm-listhead-back"/);
});
