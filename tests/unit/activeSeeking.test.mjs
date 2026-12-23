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
  assert.match(activeSeeking, /formatSeekingTtlCountdown/);
  assert.match(activeSeeking, /buildActiveSeekingFilterSummary/);
  assert.match(activeSeeking, /seekingAvailabilitySummary/);
  assert.match(activeSeeking, /filterSummary/);
  assert.match(activeSeeking, /prefs\.feedVisible && prefs\.notify/);
  assert.match(activeSeeking, /feedVisible: true,\s*\n\s*notify: true/s);
  assert.match(activeSeeking, /feedVisible: false,\s*\n\s*notify: false/s);
  assert.match(activeSeeking, /buildSeekingProfilePatch/);
  assert.match(activeSeeking, /canonicalRegionForForm\(user\?\.area\)/);
});

test('søger-labels: besked om nye kampe (uden udløb) og synlig som makker', () => {
  assert.match(activeSeeking, /Besked om nye kampe/);
  assert.doesNotMatch(activeSeeking, /24 timer: besked/);
  assert.match(activeSeeking, /Synlig som makker/);
  assert.match(activeSeeking, /seekingChannelHint/);
  assert.match(activeSeeking, /får I begge besked/);
  assert.match(panel, /seekingChannelHint/);
});

test('ActiveSeekingPanel har home dropdown og compact med optimistisk state', () => {
  assert.match(panel, /variant === 'compact'/);
  assert.match(panel, /homeExpanded/);
  assert.match(panel, /homeExpanded/);
  assert.match(panel, /isSeekingUiActive/);
  assert.match(panel, /localUser/);
  assert.match(panel, /updateProfile/);
  assert.match(panel, /describeActiveSeeking/);
  assert.match(panel, /notifyMakkerWatchersForProfile/);
  assert.match(panel, /pm-active-seeking-filter/);
  assert.match(panel, /SeekingTtlCountdown/);
  assert.doesNotMatch(panel, /Juster makker-kriterier/);
});

test('onboarding-prompt tilbyder kun makker (kampe klares af Opret kamp)', () => {
  assert.match(onboarding, /buildSeekingProfilePatch\(user, 'makker', true\)/);
  assert.match(onboarding, /pm-active-seeking-onboarding-v1/);
  assert.doesNotMatch(onboarding, /'kamp'/);
});

test('onboarding-prompt bruger modal-body med ordentlig padding', () => {
  assert.match(onboarding, /pm-modal-body pm-modal-body--compact pm-active-seeking-onboarding/);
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
  assert.match(makkere, /channel="makker"/);
  // "Besked om nye kampe" er flyttet fra Kampe til Indstillinger for notifikationer (ejeren 16. dec. 2026).
  assert.doesNotMatch(kampe, /ActiveSeekingPanel/);
  assert.doesNotMatch(kampe, /channel="kamp"/);
  const settings = readFileSync(join(root, 'src/components/NotificationSettingsPanel.jsx'), 'utf8');
  assert.match(settings, /title="Besked om nye kampe"/);
  assert.match(settings, /await updateProfile\(buildMatchNotifyPatch\(profile, on\)\);/);
  assert.match(settings, /navigate\('\/dashboard\/kamp-filter', \{ state: \{ filterReturnTo: FILTER_RETURN_BESKEDER \} \}\)/);
});

test('filter-sider uden Kanaler-sektion; KampeFilterSheet uden søger-toggle', () => {
  const makkerPage = readFileSync(join(root, 'src/dashboard/MakkerSearchFilterPage.jsx'), 'utf8');
  const matchPage = readFileSync(join(root, 'src/dashboard/MatchSearchFilterPage.jsx'), 'utf8');
  const sheet = readFileSync(join(root, 'src/components/kampe/KampeFilterSheet.jsx'), 'utf8');
  assert.doesNotMatch(makkerPage, /Kanaler/);
  assert.doesNotMatch(matchPage, /Kanaler/);
  assert.match(makkerPage, />Besked om nye makkere</);
  assert.match(matchPage, /Vælg hvilke kampe du vil have besked om/);
  assert.doesNotMatch(sheet, /Søger kamp/);
  assert.doesNotMatch(sheet, /showSeekingToggle/);
});
