import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const activeSeeking = readFileSync(join(root, 'src/lib/activeSeeking.js'), 'utf8');
const panel = readFileSync(join(root, 'src/components/ActiveSeekingPanel.jsx'), 'utf8');
const onboarding = readFileSync(join(root, 'src/components/ActiveSeekingOnboardingPrompt.jsx'), 'utf8');

test('activeSeeking kombinerer feedVisible og notify i én switch', () => {
  assert.match(activeSeeking, /isCombinedSeekingEnabled/);
  assert.match(activeSeeking, /isSeekingUiActive/);
  assert.match(activeSeeking, /buildExpiredSeekingSyncPatch/);
  assert.match(activeSeeking, /prefs\.feedVisible && \(channel === 'makker' \|\| prefs\.notify\)/);
  assert.match(activeSeeking, /feedVisible: true,\s*\n\s*notify: true/s);
  assert.match(activeSeeking, /feedVisible: false,\s*\n\s*notify: false/s);
  assert.match(activeSeeking, /buildSeekingProfilePatch/);
  assert.match(activeSeeking, /canonicalRegionForForm\(user\?\.area\)/);
});

test('"Synlig som makker" er to linjer i et hvidt kort uden forklaring', () => {
  assert.match(panel, /<AnswerToggle label="Synlig som makker" checked=\{active\} onChange=\{toggle\} \/>/);
  assert.match(panel, /label="Besked om nye makkere"\s+value=\{isMakkerNotifyOn\(displayUser\) \? 'Til' : 'Fra'\}/);
  assert.doesNotMatch(panel, /<p[\s>]/);
  // Kontakten skifter med det samme og går tilbage, hvis det ikke blev gemt.
  assert.match(panel, /setLocalUser\(\{ \.\.\.displayUser, \.\.\.patch \}\);\s+await updateProfile\(patch\);/);
  assert.match(panel, /catch \(err\) \{\s+setLocalUser\(null\);/);
  assert.match(panel, /notifyMakkerWatchersForProfile/);
});

test('onboarding-prompt tilbyder kun makker (kampe klares af Opret kamp)', () => {
  assert.match(onboarding, /buildSeekingProfilePatch\(user, 'makker', true\)/);
  assert.match(onboarding, /pm-active-seeking-onboarding-v1/);
  assert.doesNotMatch(onboarding, /'kamp'/);
});

test('onboarding-prompt bruger det fælles vindue med ordentlig padding', () => {
  assert.match(onboarding, /className="pm-vindue"/);
  assert.doesNotMatch(onboarding, /padding: '4px 2px 8px'/);
});

test('ActiveSeekingPanel på Makkere; besked om nye kampe i Indstillinger for notifikationer', () => {
  const home = readFileSync(join(root, 'src/dashboard/HomeTab.jsx'), 'utf8');
  const makkere = readFileSync(join(root, 'src/dashboard/MakkereTab.jsx'), 'utf8');
  const kampe = readFileSync(join(root, 'src/dashboard/KampeTab.jsx'), 'utf8');
  assert.doesNotMatch(home, /ActiveSeekingPanel/);
  assert.doesNotMatch(home, /homeCard/);
  assert.match(home, /ActiveSeekingOnboardingPrompt/);
  assert.match(makkere, /ActiveSeekingPanel/);
  // "Besked om nye kampe" er flyttet fra Kampe til Indstillinger for notifikationer (ejeren 16. dec. 2026).
  assert.doesNotMatch(kampe, /ActiveSeekingPanel/);
  assert.doesNotMatch(kampe, /channel="kamp"/);
  const settings = readFileSync(join(root, 'src/pages/NotificationSettingsPage.jsx'), 'utf8');
  assert.match(settings, /label="Nye kampe" value=\{isMatchNotifyOn\(user\) \? 'Til' : 'Fra'\}/);
  assert.match(settings, /goTo\('\/dashboard\/kamp-filter'\)/);
});

test('filter-sider uden Kanaler-sektion; KampeFilterSheet uden søger-toggle', () => {
  const makkerPage = readFileSync(join(root, 'src/dashboard/MakkerSearchFilterPage.jsx'), 'utf8');
  const matchPage = readFileSync(join(root, 'src/dashboard/MatchSearchFilterPage.jsx'), 'utf8');
  const sheet = readFileSync(join(root, 'src/components/kampe/KampeFilterSheet.jsx'), 'utf8');
  assert.doesNotMatch(makkerPage, /Kanaler/);
  assert.doesNotMatch(matchPage, /Kanaler/);
  assert.match(makkerPage, /title="Besked om nye makkere"/);
  assert.match(matchPage, /title="Besked om nye kampe"/);
  assert.doesNotMatch(sheet, /Søger kamp/);
  assert.doesNotMatch(sheet, /showSeekingToggle/);
});
