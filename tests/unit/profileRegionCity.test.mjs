import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const dir = dirname(fileURLToPath(import.meta.url));
const profileUtils = readFileSync(join(dir, '../../src/lib/profileUtils.js'), 'utf8');
const onboarding = readFileSync(join(dir, '../../src/pages/OnboardingPage.jsx'), 'utf8');
const profilTab = readFileSync(join(dir, '../../src/dashboard/ProfilTab.jsx'), 'utf8');
const makkereTab = readFileSync(join(dir, '../../src/dashboard/MakkereTab.jsx'), 'utf8');
const kampeTab = readFileSync(join(dir, '../../src/dashboard/KampeTab.jsx'), 'utf8');
const dash = readFileSync(join(dir, '../../src/dashboard/DashboardPage.jsx'), 'utf8');
const matchFilterPage = readFileSync(join(dir, '../../src/dashboard/MatchSearchFilterPage.jsx'), 'utf8');

test('region og by påkrævet med DAWA-søgning i onboarding og profil', () => {
  assert.match(profileUtils, /isValidProfileRegion/);
  assert.match(profileUtils, /city: metaCity \|\| null/);
  assert.doesNotMatch(profileUtils, /meta\.area \|\| meta\.region \|\| meta\.city/);
  assert.match(onboarding, /isValidProfileRegion\(form\.area\)/);
  assert.match(onboarding, /missing\.push\("by"\)/);
  assert.match(onboarding, /CityPlaceSearchField/);
  assert.match(onboarding, /id="onb-email"/);
  assert.match(onboarding, /Dit område/);
  assert.match(makkereTab, /loadError/);
  assert.match(makkereTab, /formatProfileLocationLine/);
  assert.match(makkereTab, /const \[showFilters, setShowFilters\] = useState\(false\)/);
  const queries = readFileSync(join(dir, '../../src/lib/profileQueries.js'), 'utf8');
  assert.match(queries, /attachResolvedCityCoords/);
  assert.doesNotMatch(onboarding, /seeking_match/);
  // intent_now blev taget ud af oprettelsen sammen med de andre matchmaking-
  // felter. Ejeren valgte 24. sep. 2026 at spørge om netop den igen
  // ("Hvad søger du mest?", valgfri), fordi kun 5 af 99 havde den.
  assert.match(onboarding, /Hvad søger du mest\?/);
  assert.doesNotMatch(onboarding, /Matchmaking-præferencer/);
  assert.match(profilTab, /Vi bruger din by til at vise ca\. afstand/);
  // Tips om åbne kampe ligger sammen med de andre notifikationer (ejeren 22. dec. 2026).
  assert.doesNotMatch(profilTab, /REACTIVATION_OPEN_MATCHES_OPTIONS/);
  const notif = readFileSync(join(dir, '../../src/components/NotificationSettingsPanel.jsx'), 'utf8');
  assert.match(notif, /REACTIVATION_OPEN_MATCHES_OPTIONS/);
  assert.match(notif, /Tips, til du har spillet din første kamp/);
  assert.match(profilTab, /handleQuickCitySave/);
  // Mangler regionen, åbner knappen listen med regioner dér, hvor man står.
  assert.match(profilTab, /!isValidProfileRegion\(user\.area\)/);
  assert.match(profilTab, /onClick=\{\(\) => setRegionOpen\(true\)\}/);
  assert.match(dash, /CityRequiredModal/);
  assert.match(dash, /!isValidCityPlace\(user\)/);
  assert.match(dash, /welcomeOpen && isValidCityPlace\(user\)/);
  const cityModal = readFileSync(join(dir, '../../src/components/CityRequiredModal.jsx'), 'utf8');
  assert.match(cityModal, /zIndex=\{1400\}/);
  const platform = readFileSync(join(dir, '../../src/padelmakker-platform.jsx'), 'utf8');
  assert.match(platform, /\/profil\/fuldfoer/);
});

test('aktiv søgning på Find makker; besked om nye kampe ikke på Kampe', () => {
  assert.match(makkereTab, /ActiveSeekingPanel/);
  assert.match(makkereTab, /channel="makker"/);
  assert.doesNotMatch(kampeTab, /channel="kamp"/);
  // Redesign v4: Hjem, Kampe, Makkere og Mere i menuen; Spil er en knap.
  assert.match(dash, /id: "hjem"[\s\S]*id: "kampe"[\s\S]*id: "makkere"[\s\S]*id: "mere"/);
  assert.doesNotMatch(dash, /id: "liga",\s*label: "Liga"/);
  // "Hvornår kan du spille?" spørges kun i profilen (ejeren 16. dec. 2026).
  assert.doesNotMatch(matchFilterPage, /Hvornår søger du kamp/);
  assert.doesNotMatch(matchFilterPage, /Kun kampe med ledige pladser/);
  assert.doesNotMatch(matchFilterPage, /Hvilke kampe/);
});
