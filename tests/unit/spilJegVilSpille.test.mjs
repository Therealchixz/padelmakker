/**
 * Ejeren 22. dec. 2026: der er én vej til en 2v2-kamp. Før stod "Jeg vil spille" og
 * "2v2-kamp" over hinanden i Spil-menuen og endte begge i en åben kamp.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fullMatchFormPath } from '../../src/lib/quickMatchOpen.js';

const src = (p) => readFile(new URL(`../../${p}`, import.meta.url), 'utf8');

test('Spil-menuen har ét valg til 2v2, og det åbner "Hvornår vil du spille?"', async () => {
  const s = await src('src/components/SpilChooser.jsx');
  assert.match(s, /ariaLabel="Hvad vil du spille\?"/);
  assert.doesNotMatch(s, /title: 'Jeg vil spille'/);
  assert.equal([...s.matchAll(/^ {4}id: '/gm)].length, 3, '2v2, Americano og Liga');
  assert.match(s, /id: '2v2',[\s\S]*?quick: true/);
  assert.match(s, /quick \? onQuick\(\) : onPick\(/);
  // Liga står der stadig, med teksten for dem der ikke kan oprette ligaer.
  assert.match(s, /Ligaer oprettes af PadelMakker\. Se dem og tilmeld dit hold\./);
  const dash = await src('src/dashboard/DashboardPage.jsx');
  assert.match(dash, /<QuickMatchModal user=\{user\} showToast=\{showToast\} \/>/);
  assert.match(dash, /onQuick=\{pickQuickMatch\}/);
});

test('vinduet åbnes også af ?spil=1, og adressen ryddes', async () => {
  const s = await src('src/components/QuickMatchModal.jsx');
  assert.match(s, /if \(params\.get\('spil'\) !== '1'\) return;\s*openModal\(\);/);
  assert.match(s, /params\.delete\('spil'\);/);
  assert.match(s, /\{ replace: true \}\);/);
});

test('"Har du allerede en bane?" tager dag og tid med til hele formularen', async () => {
  assert.equal(fullMatchFormPath({ day: '2026-12-28', start: '19:00' }), '/dashboard/kampe?create=1&dato=2026-12-28&tid=19%3A00');
  assert.equal(fullMatchFormPath({ day: 'x', start: '' }), '/dashboard/kampe?create=1');
  assert.equal(fullMatchFormPath(), '/dashboard/kampe?create=1');
  const kampe = await src('src/dashboard/KampeTab.jsx');
  assert.match(kampe, /params\.delete\("dato"\);\s*params\.delete\("tid"\);/);
});

test('alle "Opret kamp"-knapper åbner det samme vindue', async () => {
  const kampe = await src('src/dashboard/KampeTab.jsx');
  assert.match(kampe, /onCreate=\{openQuickMatch\}/);
  assert.match(kampe, /primary=\{\{ label: "Opret kamp", onClick: openQuickMatch \}\}/);
  assert.match(kampe, /label="Opret din egen"\s+onClick=\{openQuickMatch\}/);
  assert.match(kampe, /QUICK_MATCH_CREATED_EVENT/);
  const hjem = await src('src/dashboard/HomeTab.jsx');
  assert.doesNotMatch(hjem, /search: "create=1"/);
});

test('at melde sig til hedder "Tilmeld mig" overalt', async () => {
  for (const f of ['src/features/americano/AmericanoListCard.tsx', 'src/features/americano/AmericanoTab.tsx', 'src/dashboard/KampeTab.jsx', 'src/dashboard/HomeTab.jsx']) {
    const s = await src(f);
    assert.match(s, /Tilmeld mig/, f);
    assert.doesNotMatch(s, /'Tag en plads'|label="Tilmeld"/, f);
  }
});
