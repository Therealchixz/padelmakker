/**
 * Ejeren 22. dec. 2026: der er én vej til en 2v2-kamp. Før stod "Jeg vil spille" og
 * "2v2-kamp" over hinanden i Spil-menuen og endte begge i en åben kamp.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const src = (p) => readFile(new URL(`../../${p}`, import.meta.url), 'utf8');

test('Spil-menuen har ét valg til 2v2, og det åbner opret-formularen', async () => {
  const s = await src('src/components/SpilChooser.jsx');
  assert.match(s, /ariaLabel="Hvad vil du spille\?"/);
  assert.doesNotMatch(s, /title: 'Jeg vil spille'/);
  assert.equal([...s.matchAll(/^ {4}id: '/gm)].length, 3, '2v2, Americano og Liga');
  assert.match(s, /id: '2v2',[\s\S]*?search: 'create=1',/);
  // Liga står der stadig, med teksten for dem der ikke kan oprette ligaer.
  assert.match(s, /Ligaer oprettes af PadelMakker\. Se dem og tilmeld dit hold\./);
});

test('?spil=1 fra mailene åbner formularen, og adressen erstattes', async () => {
  const s = await src('src/dashboard/DashboardPage.jsx');
  assert.match(s, /\.get\("spil"\) === "1"\) \{\s*navigate\("\/dashboard\/kampe\?create=1", \{ replace: true \}\);/);
});

test('alle "Opret kamp"-knapper åbner den samme formular', async () => {
  const kampe = await src('src/dashboard/KampeTab.jsx');
  assert.match(kampe, /onCreate=\{openMatchCreate\}/);
  assert.match(kampe, /primary=\{\{ label: "Opret kamp", onClick: openMatchCreate \}\}/);
  assert.match(kampe, /label="Opret din egen"\s+onClick=\{openMatchCreate\}/);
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
