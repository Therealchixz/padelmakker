import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
const KORT = ['FaqPage', 'HelpContactPage', 'OmPage', 'EloExplainerPage', 'InstallAppPage'];
const JURA = ['CampaignRulesPage', 'PrivacyPage', 'TermsPage', 'CookiesPage'];

// Ejeren 24. dec. 2026: tekstsiderne skal ligne resten (hvide kort som på Baner).
test('alle tekstsider bruger den fælles ramme og ingen egne farver eller mål', () => {
  for (const name of [...KORT, ...JURA]) {
    const s = read(`src/pages/${name}.jsx`);
    assert.match(s, /<LegalPageLayout/, name);
    assert.doesNotMatch(s, /style=\{/, name);
  }
  for (const name of JURA) assert.match(read(`src/pages/${name}.jsx`), /^\s*legal$|\slegal[\s>]/m, name);
});

test('genvejene på FAQ peger på en overskrift, der findes', () => {
  const s = read('src/pages/FaqPage.jsx');
  assert.match(s, /href=\{`#\$\{g\.id\}`\}/);
  const groups = [...s.matchAll(/\{ id: '([^']+)', label:/g)].map((m) => m[1]);
  assert.ok(groups.length >= 3);
  for (const id of groups) assert.match(s, new RegExp(`id="${id}"`), id);
  // Et skridt i historikken for hver genvej ville få tilbage-pilen til at blive på siden.
  assert.match(s, /onClick=\{\(e\) => jumpTo\(e, g\.id\)\}/);
});

test('Turneringer viser det samme kort som Kampe og aldrig deltagernes navne', () => {
  const s = read('src/pages/PublicEventsPage.jsx');
  for (const part of ['KampeDayList', 'KampeCard', 'KampeListSkeleton', 'EmptyState', 'ErrorState']) {
    assert.ok(s.includes(`<${part}`), part);
  }
  assert.match(s, /buildPublicTournamentPath\(row\.id\)/);
  assert.doesNotMatch(s, /avatar|full_name|creator/i);
});

test('siden, der ikke findes, har samme top og bund og kommer ikke i Google', () => {
  const s = read('src/pages/NotFoundPage.jsx');
  assert.match(s, /<PublicSiteHeader \/>/);
  assert.match(s, /<PublicSiteFooter \/>/);
  assert.match(s, /meta\.content = 'noindex'/);
});

// Ejeren 24. dec. 2026 ("der er stadigvæk noget i toppen"): knappen rørte iPhonens egen streg under uret.
test('toppen har luft under uret på iPhone', () => {
  const css = read('src/styles/public-site.css');
  assert.match(css, /\.pm-pub-header \{[^}]*padding-top: calc\(env\(safe-area-inset-top, 0px\) \+ 8px\)/);
});
