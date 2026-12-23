import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (rel) => readFile(new URL(`../../${rel}`, import.meta.url), 'utf8');

test('aktiv-søgning-vinduet venter, mens velkomst/rundvisning kører', async () => {
  const prompt = await read('src/components/ActiveSeekingOnboardingPrompt.jsx');
  assert.match(prompt, /deferred = false/);
  assert.match(prompt, /if \(!open \|\| !showToast \|\| deferred\) return null;/);

  const home = await read('src/dashboard/HomeTab.jsx');
  assert.match(home, /<ActiveSeekingOnboardingPrompt[^>]*deferred=\{deferOnboardingPrompt\}/);

  const dash = await read('src/dashboard/DashboardPage.jsx');
  assert.match(dash, /deferOnboardingPrompt=\{onboardingThisVisit \|\| welcomeOpen \|\| tourOpen\}/);
});

test('aktiv-søgning-vinduet siger tydeligt, at man bliver synlig', async () => {
  const prompt = await read('src/components/ActiveSeekingOnboardingPrompt.jsx');
  assert.match(prompt, /Andre spillere kan se dig under Find makker/);
  assert.match(prompt, /Ja, vis mig som makker/);
  assert.doesNotMatch(prompt, /'Ja, giv mig besked'/);
});

test('cookie-baren dækker ikke velkomstskærmens knap', async () => {
  const bar = await read('src/components/CookieNoticeBar.jsx');
  assert.match(bar, /--pm-cookie-bar-h/);
  assert.match(await read('src/components/WelcomeScreen.jsx'), /className="pm-velkommen pm-kvit"/);
  const css = await read('src/styles/opret-kvittering.css');
  assert.match(css, /\.pm-velkommen \.pm-kvit-foot \{[^}]*var\(--pm-cookie-bar-h, 0px\)/);
});

// ELO-forklaringen er fjernet fra Hjem (ejeren 16. dec. 2026; den står under Profil →
// "Sådan virker ELO"), så iPhone-tippet er den eneste hjælpeboks, der kan stå der.
test('Hjem viser kun én hjælpeboks ad gangen', async () => {
  const home = await read('src/dashboard/HomeTab.jsx');
  assert.doesNotMatch(home, /showNiveauEloHint/);
  // iPhone-boksen stod før øverst, over kampene. Nu er det samme rolige tilbud som på Android.
  assert.doesNotMatch(home, /showIosInstallHint/);
  assert.equal(home.match(/<PushNudge /g)?.length, 1);
});
