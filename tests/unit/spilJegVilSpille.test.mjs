/**
 * Ejeren 16. dec. 2026: Spil-menuen hedder "Hvad vil du spille?", og "Jeg vil spille"
 * står først og åbner valget af tid direkte.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const src = (p) => readFile(new URL(`../../${p}`, import.meta.url), 'utf8');

test('Spil-menuen: "Jeg vil spille" står først og går til Hjem med ?spil=1', async () => {
  const s = await src('src/components/SpilChooser.jsx');
  assert.match(s, /ariaLabel="Hvad vil du spille\?"/);
  assert.match(s, />Hvad vil du spille\?</);
  assert.doesNotMatch(s, /Hvad vil du oprette/);
  const first = s.indexOf("id: 'spil'");
  assert.ok(first > 0 && first < s.indexOf("id: '2v2'"), '"Jeg vil spille" skal stå før 2v2-kamp');
  assert.match(s, /title: 'Jeg vil spille',[\s\S]*?tab: 'hjem',\s*search: 'spil=1'/);
  assert.match(s, /onPick\(limited \? searchNoAdmin : search, tab\)/);
  // Liga står der stadig, med teksten for dem der ikke kan oprette ligaer.
  assert.match(s, /Ligaer oprettes af PadelMakker\. Se dem og tilmeld dit hold\./);
  const dash = await src('src/dashboard/DashboardPage.jsx');
  assert.match(dash, /const pickSpil = \(search, tabId = "kampe"\) => \{/);
  assert.match(dash, /setTab\(tabId, \{ search \}\);/);
});

test('"Jeg vil spille" åbner også på Hjem med åbne kampe, og adressen ryddes', async () => {
  const s = await src('src/components/PlayIntentPanel.jsx');
  assert.match(s, /if \(params\.get\('spil'\) !== '1'\) return;\s*setOpen\(true\);/);
  assert.match(s, /params\.delete\('spil'\);/);
  assert.match(s, /navigate\(`\$\{location\.pathname\}\$\{rest \? `\?\$\{rest\}` : ''\}`, \{ replace: true \}\);/);
  // Panelet skjuler sig ikke, mens valget af tid er åbent.
  assert.match(s, /!focusId && !viewPlayer && !open\) return null;/);
});
