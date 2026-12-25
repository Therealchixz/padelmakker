import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const src = (rel) => readFile(new URL(`../../${rel}`, import.meta.url), 'utf8');

// Ejeren 16. dec. 2026: "Jeg synes der er virkelig mange ting på den side" → Hjem viser kun
// det, man åbner den for. Kortet, genvejene, filter-boksen og ELO-forklaringen er fjernet.
test('Hjem: kort, genveje, filter-boks og ELO-forklaring er væk', async () => {
  const s = await src('src/dashboard/HomeTab.jsx');
  for (const gone of ['HomeNearbyMapLazy', 'const homeNearby', 'const homeTiles', 'const homeFilterBanner', 'const homeEloHint', 'pm_niveau_elo_hint_v1', 'countOpenMatchesMatchingFilter']) {
    assert.ok(!s.includes(gone), `${gone} står stadig på Hjem`);
  }
});

test('"Opret kamp" står kun som knap, når der ingen åbne kampe er', async () => {
  const s = await src('src/dashboard/HomeTab.jsx');
  assert.match(s, /const homeNoOpenMatches = !feedLoading && !feedFailed && homeOpenMatches\.length === 0;/);
  assert.match(s, /showStart=\{homeNoOpenMatches\}/);
  assert.match(s, /Ingen lige nu\. Sig hvornår du kan spille, så får spillere på dit niveau besked\./);
  const panel = await src('src/components/PlayIntentPanel.jsx');
  assert.match(panel, /export function PlayIntentPanel\(\{[^}]*showStart = true \}\)/);
  // Kampforslag (også fra en notifikation) og dine egne spilletider vises stadig.
  assert.match(panel, /const showStartBlock = showStart \|\| intents\.length > 0;/);
  assert.match(panel, /if \(!showStartBlock && proposals\.length === 0 && !focusId && !viewPlayer\) return null;/);
  assert.match(panel, /onClick=\{\(\) => navigate\('\/dashboard\/kampe\?create=1'\)\}/);
});

test('kortere lister: højst 2 kampe under din næste kamp, nyt fra banen 6 fra starten', async () => {
  const s = await src('src/dashboard/HomeTab.jsx');
  assert.match(s, /upcomingItems\.slice\(0, 3\)\.map\(/);
  assert.match(await src('src/components/HomeNyt.jsx'), /const FIRST = NYT_MIN;/);
  assert.doesNotMatch(s, /pm-feed-filters/);
});

test('rundvisningen peger på de åbne kampe i stedet for de fjernede genveje', async () => {
  const dash = await src('src/dashboard/DashboardPage.jsx');
  assert.doesNotMatch(dash, /quick-action-makkere/);
  assert.match(dash, /selector: '\[data-tour="home-open-matches"\]'/);
});
