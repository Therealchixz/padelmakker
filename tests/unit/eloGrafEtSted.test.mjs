import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

// Ejeren 16. dec. 2026: ELO-grafen skal kun stå ét sted. 2v2-grafen står på Profil
// (H-prototypen), så Min statistik viser kun Turnerings-ELO-grafen under fanerne.
test('Min statistik viser ikke 2v2-ELO-grafen igen', () => {
  const src = read('src/dashboard/ProfilTab.jsx');
  assert.doesNotMatch(src, /ELO hero inside profile card/);
  const graphAt = src.indexOf('<EloGraph');
  const tabsAt = src.indexOf('tabs={PROFILE_OVERVIEW_TABS}');
  assert.ok(graphAt > tabsAt, 'grafen står under fanerne');
  const before = src.slice(Math.max(0, graphAt - 2500), graphAt);
  assert.match(before, /\{!tabLoading && isAmericanoMode && \(/);
});

test('Profil har stadig ELO-kortet med grafen', () => {
  const mere = read('src/dashboard/MereTab.jsx');
  assert.match(mere, /EloGraph|EloSparkline|pm-mere-elo/);
});
