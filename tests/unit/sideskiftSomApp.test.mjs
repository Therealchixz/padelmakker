import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import {
  SCREEN_CACHE_MAX_AGE_MS, clearScreenCache, isScreenLoaded, markScreenLoaded,
  readScreenValue, useScreenState, writeScreenValue,
} from '../../src/lib/screenCache.js';
import { clearScrollMemory, rememberScroll, scrollTopFor } from '../../src/lib/scrollMemory.js';
import { isOnlyPreloadingQuietly, loadVisibly, quietly } from '../../src/lib/quietPreload.js';
import { shouldPreloadApp } from '../../src/lib/appStart.js';

// Ejeren 22. dec. 2026: "når jeg skifter side, blinker den 2 gange eller bare står og venter".
const src = (p) => readFile(new URL(`../../${p}`, import.meta.url), 'utf8');

beforeEach(() => { clearScreenCache(); clearScrollMemory(); });

test('en side husker det, den viste sidst, også når svaret kom efter man gik', () => {
  assert.deepEqual(readScreenValue('kampe:a:matches', []), []);
  writeScreenValue('kampe:a:matches', [1], []);
  writeScreenValue('kampe:a:matches', (prev) => [...prev, 2], []);
  assert.deepEqual(readScreenValue('kampe:a:matches', []), [1, 2]);

  const Page = () => createElement('p', null, useScreenState('kampe:a:matches', [])[0].join(','));
  assert.equal(renderToString(createElement(Page)), '<p>1,2</p>');
});

test('den ene bruger ser aldrig den andens tal, og log ud tømmer hukommelsen', async () => {
  writeScreenValue('kampe:a:matches', ['a'], []);
  markScreenLoaded('kampe:a');
  assert.deepEqual(readScreenValue('kampe:b:matches', []), []);
  assert.equal(isScreenLoaded('kampe:b'), false);
  clearScreenCache();
  assert.equal(isScreenLoaded('kampe:a'), false);
  assert.deepEqual(readScreenValue('kampe:a:matches', []), []);

  const auth = await src('src/lib/AuthContext.jsx');
  assert.match(auth, /clearAllChatCaches\(\)\n\s+clearScreenCache\(\)\n\s+clearScrollMemory\(\)/);
});

test('gamle tal vises ikke som færdige efter en halv time', () => {
  markScreenLoaded('makkere:a', 1000);
  assert.equal(isScreenLoaded('makkere:a', 1000 + SCREEN_CACHE_MAX_AGE_MS - 1), true);
  assert.equal(isScreenLoaded('makkere:a', 1000 + SCREEN_CACHE_MAX_AGE_MS), false);
});

test('alle hukommelses-nøgler for egne data indeholder brugeren', async () => {
  const files = [
    'src/dashboard/KampeTab.jsx', 'src/dashboard/MakkereTab.jsx', 'src/dashboard/LigaTab.jsx',
    'src/dashboard/HomeTab.jsx', 'src/dashboard/ProfilTab.jsx', 'src/dashboard/RankingTab.jsx',
    'src/features/americano/AmericanoTab.tsx', 'src/pages/NotifikationerPage.jsx',
    'src/components/NotificationBell.jsx', 'src/components/PlayIntentPanel.jsx', 'src/components/GrowthCampaignBanner.jsx',
  ];
  for (const file of files) {
    const s = await src(file);
    for (const [, key] of s.matchAll(/useScreenState(?:<[^(]*>)?\(\s*([^,]+),/g)) {
      assert.match(key, /cacheKey|mineOtherKey|americanoKey|ligaKey|user\??\.id|userId/, `${file}: ${key}`);
    }
    for (const [, value] of s.matchAll(/const (?:cacheKey|mineOtherKey|americanoKey|ligaKey) = ([^\n]+)/g)) {
      assert.match(value, /cacheKey|user\??\.id|userId|profileId/, `${file}: ${value}`);
    }
  }
});

test('Kampe, Liga, turneringer, Makkere og Notifikationer går ikke tilbage til "Indlæser", når der hentes nyt', async () => {
  for (const file of ['src/dashboard/LigaTab.jsx', 'src/features/americano/AmericanoTab.tsx']) {
    const s = await src(file);
    assert.match(s, /if \(!hasListRef\.current\) setLoading\(true\)/, file);
    assert.equal((s.match(/setLoading\(true\)/g) || []).length, 1, file);
  }
  for (const file of ['src/dashboard/MakkereTab.jsx', 'src/pages/NotifikationerPage.jsx']) {
    const s = await src(file);
    assert.match(s, /if \(!hasList\) setLoading\(true\)/, file);
    assert.equal((s.match(/setLoading\(true\)/g) || []).length, 1, file);
  }
  assert.match(await src('src/dashboard/KampeTab.jsx'), /useState\(\(\) => !isScreenLoaded\(cacheKey\)\)/);
});

test('en kamp, liga eller turnering, der er nyere end listen, blinker ikke "findes ikke"', async () => {
  assert.match(await src('src/dashboard/KampeTab.jsx'), /detailFetchStatus === 'error' \|\| detailFetchStatus === 'idle'\) return;/);
  assert.match(await src('src/dashboard/LigaTab.jsx'), /if \(!league\) \{\n\s+if \(detailFetchStatus === 'idle'\) return;/);
  assert.match(await src('src/features/americano/AmericanoTab.tsx'), /if \(!t\) \{\n\s+if \(detailFetchStatus === 'idle'\) return/);
});

test('fanerne og tilbage lander, hvor man slap; nye sider starter øverst', () => {
  rememberScroll({ key: 'k1', pathname: '/dashboard/kampe' }, 500.4);
  const at = (over) => scrollTopFor({ navigationType: 'PUSH', key: 'k2', pathname: '/dashboard/kampe', keepScroll: false, ...over });
  assert.equal(at({ keepScroll: true }), 500);
  assert.equal(at({ navigationType: 'POP', key: 'k1' }), 500);
  assert.equal(at({}), 0);
  assert.equal(at({ keepScroll: true, pathname: '/dashboard/makkere' }), 0);
  assert.equal(at({ navigationType: 'POP', key: 'ukendt' }), 0);
});

test('bundmenuen beder om at lande, hvor man slap, og lyser op ved selve trykket', async () => {
  assert.match(await src('src/dashboard/DashboardPage.jsx'), /setTab\(tabId, \{ state: \{ keepScroll: true \}, /);
  const nav = await src('src/components/MobileBottomNav.jsx');
  assert.match(nav, /const litId = pressedId \?\? activeId;/);
  assert.match(nav, /setPressedId\(t\.id !== activeId \? t\.id : null\);/);
});

test('Tilbage fra en kamp, turnering eller liga lander samme sted i listen', async () => {
  // De går et skridt tilbage i historikken, og er der intet, husker listen stadig sit sted.
  const goBack = await src('src/lib/useCloseOnBack.js');
  assert.match(goBack, /navigate\(-steps\)/);
  assert.match(goBack, /navigate\(fallback, \{ replace: true, state: \{ keepScroll: true \} \}\)/);
  for (const f of ['src/dashboard/KampeTab.jsx', 'src/dashboard/LigaTab.jsx', 'src/features/americano/AmericanoTab.tsx']) {
    assert.match(await src(f), /goBack\((?:detailBackTo \|\| )?buildKampeListPath\(/, f);
  }
});

test('siderne hentes på forhånd også på telefonen', async () => {
  const s = await src('src/dashboard/DashboardPage.jsx');
  const from = s.indexOf('const queue = effectiveType');
  const effect = s.slice(from, s.indexOf('}, [isAdmin]);', from));
  assert.ok(effect.length > 0);
  assert.doesNotMatch(effect, /isMobileView/);
  assert.match(s, /<Suspense\s+key=\{onNotificationSettings \? 'notifikationer\/indstillinger' : tab\}/);
});

test('en stille hentning, der fejler, får ikke appen til at genindlæse sig selv', async () => {
  let during = null;
  await quietly(async () => { during = isOnlyPreloadingQuietly(); throw new Error('Failed to fetch dynamically imported module'); });
  assert.equal(during, true);
  assert.equal(isOnlyPreloadingQuietly(), false);
  // Står brugeren og venter på siden, må den gerne genindlæse.
  await quietly(() => loadVisibly(async () => { during = isOnlyPreloadingQuietly(); }));
  assert.equal(during, false);
  assert.match(await src('src/main.jsx'), /if \(isOnlyPreloadingQuietly\(\)\) return/);
});

test('appens kode hentes tidligt for dem, der er logget ind, og ikke for nye besøgende', () => {
  assert.equal(shouldPreloadApp('/dashboard/kampe', []), true);
  assert.equal(shouldPreloadApp('/', ['sb-abc-auth-token']), true);
  assert.equal(shouldPreloadApp('/', ['pm-theme', 'sb-abc-auth-token-code-verifier']), false);
  assert.equal(shouldPreloadApp('/om', ['sb-abc-auth-token']), false);
  assert.equal(shouldPreloadApp('/dashboardet', []), false);
});

test('ét startbillede, mens login tjekkes og koden hentes', async () => {
  const s = await src('src/padelmakker-platform.jsx');
  assert.match(s, /return <AppStartScreen \/>;/);
  assert.match(s, /fallback=\{<AppStartScreen \/>\}/);
});
