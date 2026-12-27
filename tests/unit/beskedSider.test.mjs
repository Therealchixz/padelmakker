import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createChoiceQueue } from '../../src/lib/useSavedChoices.js';
import { buildRegionPatch } from '../../src/lib/sharedAvailability.js';
import { buildProfilePatchFromMakkerSearchPrefs, normalizeMakkerSearchPrefs } from '../../src/lib/makkerSearchFilterCore.js';
import { buildProfilePatchFromMatchSearchPrefs, normalizeMatchSearchPrefs } from '../../src/lib/matchSearchFilterCore.js';
import { isCombinedSeekingEnabled, isMakkerNotifyOn } from '../../src/lib/activeSeeking.js';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

test('en anden region i filteret flytter ikke profilen', () => {
  const user = { area: 'Nordjylland', level: 3.5 };
  for (const [normalize, build] of [
    [normalizeMakkerSearchPrefs, buildProfilePatchFromMakkerSearchPrefs],
    [normalizeMatchSearchPrefs, buildProfilePatchFromMatchSearchPrefs],
  ]) {
    const prefs = { ...normalize({}, user), region: 'Østjylland' };
    const patch = build(prefs, user);
    assert.equal('area' in patch, false);
    const saved = patch.makker_search_prefs || patch.match_search_prefs;
    assert.equal(saved.region, 'Østjylland');
    // Mangler profilen en region, får den den, man vælger.
    assert.equal(build(prefs, { level: 3.5 }).area, 'Østjylland');
  }
});

test('skifter man region i profilen, følger filtrene med, undtagen en region, man selv har valgt', () => {
  const user = {
    area: 'Nordjylland',
    makker_search_prefs: { region: 'Region Nordjylland', notify: true },
    match_search_prefs: { region: 'Fyn', notify: true },
  };
  assert.deepEqual(buildRegionPatch(user, 'Østjylland'), {
    area: 'Østjylland',
    makker_search_prefs: { region: 'Østjylland', notify: true },
  });
  assert.deepEqual(buildRegionPatch({ area: 'Nordjylland' }, 'Fyn'), { area: 'Fyn' });
  assert.match(read('src/dashboard/ProfileEditPage.jsx'), /pick\(\{ area \}, buildRegionPatch\(user, area\)\)/);
});

test('"Nulstil valg" rører hverken beskeden eller synligheden', () => {
  const page = read('src/dashboard/MakkerSearchFilterPage.jsx');
  assert.match(page, /const \{ notify: _notify, feedVisible: _visible, feedVisibleSince: _since, days: _days, availability: _times, \.\.\.plain \}/);
  assert.match(page, /if \(yes\) pick\(standard\);/);
});

test('beskeden om nye makkere: samme regel som i databasen', () => {
  // Aldrig selv taget stilling: til, også når filteret er skrevet ind med "nej".
  assert.equal(isMakkerNotifyOn({ makker_watch_enabled: true, makker_watch_at: null, makker_search_prefs: { notify: false } }), true);
  assert.equal(isMakkerNotifyOn({ makker_watch_enabled: false, makker_watch_at: '2026-12-01', makker_search_prefs: { notify: false } }), false);
  assert.equal(isMakkerNotifyOn({ makker_watch_enabled: true, makker_watch_at: '2026-12-01', makker_search_prefs: { notify: true } }), true);
  // Beskeden slået fra: man er stadig synlig for andre.
  assert.equal(isCombinedSeekingEnabled({ makker_search_prefs: { feedVisible: true, notify: false } }, 'makker'), true);
});

test('to hurtige valg gemmes begge to, ét ad gangen', async () => {
  const written = [];
  let busy = 0;
  const write = async (all) => {
    busy += 1;
    assert.equal(busy, 1);
    await new Promise((r) => setTimeout(r, 5));
    written.push({ ...all });
    busy -= 1;
  };
  const queue = createChoiceQueue(() => {});
  await Promise.all([queue.save({ side: 'venstre' }, write), queue.save({ stil: 'Offensiv' }, write)]);
  assert.equal(written.length, 2);
  assert.deepEqual(written.at(-1), { side: 'venstre', stil: 'Offensiv' });
});

test('går det galt, kommer det gamle svar tilbage, og det næste valg gemmes stadig', async () => {
  let shown = {};
  const written = [];
  const queue = createChoiceQueue((next) => { shown = next; });
  const first = queue.save({ side: 'venstre' }, async () => { throw new Error('uden net'); });
  const second = queue.save({ stil: 'Offensiv' }, async (all) => { written.push({ ...all }); });
  await assert.rejects(first, /uden net/);
  await second;
  assert.deepEqual(written, [{ stil: 'Offensiv' }]);
  assert.deepEqual(shown, { stil: 'Offensiv' });
});

test('den faste toplinje har hele pixels, så iPhone ikke tegner en sort streg under den', () => {
  const css = read('src/responsive.css');
  const rule = /\.pm-subpage-head-title \{([^}]*)\}/.exec(css)[1];
  assert.match(rule, /line-height: \d+px;/);
});

// Ejeren 25. dec. 2026: "så åbner den et nyt vindue men blinker og opdatere 2 gange". Siden gled ind,
// mens arket kom op, og den hentede siden viste først en forkert overskrift.
test('et svar åbner dér, hvor man står, aldrig ved at skifte side', () => {
  for (const p of ['MakkerSearchFilterPage', 'MatchSearchFilterPage', 'ProfileEditPage', 'ProfilTab', 'MereTab']) {
    assert.doesNotMatch(read(`src/dashboard/${p}.jsx`), /state: \{ edit: true, open|state\?\.open/, p);
  }
  assert.match(read('src/dashboard/ProfileEditPage.jsx'), /<WhenSheet availability=\{form\.availability\}/);
  // "Fortæl om dig som spiller" på Profil (ejeren 27. dec. 2026).
  assert.match(read('src/dashboard/MereTab.jsx'), /onClick=\{\(\) => setAboutOpen\(true\)\}/);
});

test('Rediger profil har sin egen toplinje, også mens siden hentes', () => {
  const dash = read('src/dashboard/DashboardPage.jsx');
  assert.match(dash, /EDIT_PROFILE_SKELETON = \{ title: 'Rediger profil', back: true, showMessages: false, showBell: false \}/);
  assert.match(dash, /tab === 'profil' && location\.state\?\.edit \? EDIT_PROFILE_SKELETON/);
  assert.match(read('src/dashboard/ProfileEditPage.jsx'), /<ScreenHeader title="Rediger profil" back showBell=\{false\} showMessages=\{false\} \/>/);
});
