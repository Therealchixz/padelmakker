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
  assert.match(s, /\{!tabLoading && activeOverviewCards\.length > 0 \? \(/);
  assert.match(s, /label: "Runder vundet"/);
  assert.match(s, /label: "Ligaer"/);
  // Genveje-kortene (Mine kampe, rangliste) findes andre steder.
  assert.doesNotMatch(s, /Genveje ·/);
  assert.doesNotMatch(s, /Liga i Kampe/);
  // Højdepunkter: bedste stime er det nye; stimen lige nu står også på Profil.
  assert.match(s, /label="Flest sejre i træk"/);
  assert.match(s, /Lige nu: \$\{twoV2CurrentStreak\} i træk/);
  // Americano havde en tom "Højdepunkter"-overskrift.
  assert.match(s, /const showPerformanceSection = is2v2Mode && !statsLoading;/);
  // Mærker og "Vinder mest med/mod" er der stadig.
  assert.match(s, /<ProfileBadgeGallery /);
  assert.match(s, /winMostWith: "Vinder mest med"/);
});

test('Beskeden slås til og fra på selve siden, ikke et andet sted (ejeren 24. dec. 2026)', async () => {
  const kamp = await src('src/dashboard/MatchSearchFilterPage.jsx');
  const makker = await src('src/dashboard/MakkerSearchFilterPage.jsx');
  for (const s of [kamp, makker]) {
    assert.match(s, /<AnswerSwitch label="Giv mig besked"/);
    assert.doesNotMatch(s, /på Hjem eller|Du slår det til og fra/);
  }
});
