/**
 * Ejeren 22. dec. 2026: niveau først, og ELO når den første kamp er spillet. Alle starter på
 * 1000, så tallet siger intet om en ny spiller.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { levelAndEloLabel, profileLevelDisplayText } from '../../src/lib/padelLevelUtils.js';
import { levelBandTitleForNum } from '../../src/lib/platformConstants.js';

const src = (p) => readFile(new URL(`../../${p}`, import.meta.url), 'utf8');

test('levelAndEloLabel: ELO først efter en kamp', () => {
  assert.equal(levelAndEloLabel({ level: 2.5, elo: 1000, games: 0 }), 'Niveau 2,5');
  assert.equal(levelAndEloLabel({ level: 2.5, elo: 1042.4, games: 3 }), 'Niveau 2,5 · ELO 1042');
  assert.equal(levelAndEloLabel({ level: null, elo: 1042, games: 3 }), 'ELO 1042');
  assert.equal(levelAndEloLabel({ level: null, elo: 1000, games: 0 }), '');
});

test('niveau skrives med komma og uden dobbelte parenteser', () => {
  assert.equal(profileLevelDisplayText(3), '3,0 (Øvet)');
  assert.equal(profileLevelDisplayText(3.5), '3,5 (Avanceret øvet)');
  assert.equal(levelBandTitleForNum(4.2), 'Meget øvet (4,0–4,9)');
});

test('ELO vises først, når den første kamp er spillet (Hjem, Profil og kampen)', async () => {
  // Hjem viser slet ingen tal, før den første kamp er spillet (ELO 1000 og 0 kampe siger intet).
  assert.match(await src('src/dashboard/HomeTab.jsx'), /const homeStats = homeMyGames === 0 \? null :/);
  assert.match(await src('src/dashboard/MereTab.jsx'), /const showElo = games > 0 \|\| !hasLevel;/);
  assert.match(await src('src/components/kampe/MatchCourtView.jsx'), /levelAndEloLabel\(/);
  assert.match(await src('src/components/MatchWinPrediction.jsx'), /prediction\.minGamesPlayed === 0\) return null/);
});

test('oprettelse: intet niveau er valgt på forhånd', async () => {
  const s = await src('src/pages/OnboardingPage.jsx');
  assert.match(s, /levelNumeric: null/);
  assert.match(s, /form\.levelNumeric == null \|\| !Number\.isFinite\(numericLevel\)/);
  assert.doesNotMatch(s, /Billedet gemmes lokalt/);
});

test('Hjem uden en kamp på vej: ledige baner og "Invitér en makker"', async () => {
  const s = await src('src/dashboard/HomeTab.jsx');
  assert.match(s, /const homeStart = nothingPlanned \?/);
  assert.match(s, /<HomeFreeCourtsLazy/);
  assert.match(s, /Invitér en makker/);
});
