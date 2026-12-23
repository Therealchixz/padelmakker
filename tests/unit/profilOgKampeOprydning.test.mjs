/**
 * Ejeren 16. dec. 2026 ("Lav dem alle"): færre dobbelte knapper og tal på Profil,
 * Min statistik og Kampe.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const src = (p) => readFile(new URL(`../../${p}`, import.meta.url), 'utf8');

test('Min statistik: 2v2-tallene og Genveje er væk, de unikke tal er tilbage', async () => {
  const s = await src('src/dashboard/ProfilTab.jsx');
  // Kampe, sejre, procent og i træk står på Profil; her kun Americano- og liga-tallene.
  assert.doesNotMatch(s, /twoVTwoOverviewCards/);
  assert.match(s, /: overviewMode === "liga"\s+\? ligaOverviewCards\s+: \[\];/);
  assert.match(s, /\{activeOverviewCards\.length > 0 \? \(/);
  assert.match(s, /label: "Runder vundet"/);
  assert.match(s, /label: "Ligaer"/);
  // Genveje-kortene (Mine kampe, rangliste) findes andre steder.
  assert.doesNotMatch(s, /Genveje ·/);
  assert.doesNotMatch(s, /Liga i Kampe/);
  // Højdepunkter: bedste stime er det nye; stimen lige nu står også på Profil.
  assert.match(s, />Flest sejre i træk</);
  assert.match(s, /Lige nu: \{currentStreak\} i træk/);
  // Americano havde en tom "Højdepunkter"-overskrift.
  assert.match(s, /const showPerformanceSection = is2v2Mode && !statsLoading;/);
  // Mærker og "Vinder mest med/mod" er der stadig.
  assert.match(s, /<ProfileBadgeGallery /);
  assert.match(s, /winMostWith: "Vinder mest med"/);
});

test('Filter-teksterne peger ikke på Hjem længere', async () => {
  const kamp = await src('src/dashboard/MatchSearchFilterPage.jsx');
  const makker = await src('src/dashboard/MakkerSearchFilterPage.jsx');
  assert.match(kamp, /Du slår det til og fra under Profil → Indstillinger for notifikationer\./);
  assert.match(makker, /Du slår det til og fra med &quot;Synlig som makker&quot; på Find makker\./);
  assert.doesNotMatch(kamp + makker, /på Hjem eller/);
});
