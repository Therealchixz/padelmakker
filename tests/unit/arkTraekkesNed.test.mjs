import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { dragStartsAt, pathDuration, rubberBand, sheetCloses, sheetIntent, springPath } from '../../src/lib/sheetDrag.js';
import { dimColor, THEME_COLOR_DARK, THEME_COLOR_LIGHT } from '../../src/lib/themeColor.js';

const root = new URL('../../', import.meta.url).pathname;
const read = (p) => readFileSync(join(root, p), 'utf8');
const files = (dir) => readdirSync(join(root, dir)).flatMap((name) => {
  const p = `${dir}/${name}`;
  return statSync(join(root, p)).isDirectory() ? files(p) : /\.(jsx|tsx)$/.test(name) ? [p] : [];
});

test('et langsomt træk lukker først, når arket er halvt nede', () => {
  assert.equal(sheetCloses({ dy: 249, height: 500, speed: 0 }), false);
  assert.equal(sheetCloses({ dy: 250, height: 500, speed: 0 }), true);
  assert.equal(sheetCloses({ dy: 40, height: 500, speed: 0.1 }), false);
  // På et højt ark skal man ikke trække tommelfingeren hele vejen ned.
  assert.equal(sheetCloses({ dy: 250, height: 800, speed: 0 }), true);
});

test('et hurtigt svirp lukker, men et kort ryk gør ikke', () => {
  assert.equal(sheetCloses({ dy: 80, height: 500, speed: 1 }), true);
  assert.equal(sheetCloses({ dy: 40, height: 500, speed: 0.5 }), false);
  assert.equal(sheetCloses({ dy: 80, height: 500, speed: 0.3 }), false);
});

test('man kan fortryde ved at trække op igen til sidst', () => {
  assert.equal(sheetCloses({ dy: 300, height: 500, speed: -0.5 }), false);
  assert.equal(sheetCloses({ dy: -10, height: 500, speed: 2 }), false);
});

test('et tryk, der ryster lidt, er stadig et tryk, og et vandret træk er ikke arkets', () => {
  assert.equal(sheetIntent(1, 6), 'wait');
  assert.equal(sheetIntent(2, 12), 'drag');
  assert.equal(sheetIntent(14, 6), 'no');
  assert.equal(sheetIntent(0, 5, true), 'drag', 'øverst på arket er der kun arket at trække i');
  assert.ok(dragStartsAt(true) < dragStartsAt(false));
});

test('fjederen begynder i fingerens fart, lander på plads og hopper ikke', () => {
  const back = springPath(120, 0);
  assert.equal(back[0], 120);
  assert.equal(back.at(-1), 0);
  for (let i = 1; i < back.length; i += 1) assert.ok(back[i] <= back[i - 1] && back[i] >= 0);
  assert.ok(pathDuration(back) < 700);
  const flick = springPath(100, 400, { speed: 1.5, response: 300, near: 6 });
  const first = flick[1] - flick[0];
  assert.ok(first > 20 && first < 36, `første billede flytter sig ${first}px, ca. som fingeren (25px)`);
  assert.ok(pathDuration(flick) < 350);
});

test('der er modstand, når arket ikke kan komme længere', () => {
  assert.ok(rubberBand(-60, 40) > -40 && rubberBand(-60, 40) < 0);
  assert.ok(rubberBand(300, 120) < 120);
});

test('alle ark fra bunden bruger den samme bevægelse', () => {
  const sheets = files('src').filter((p) => /className="pm-(kampe-v2-)?sheet[ "]|'pm-sheet'/.test(read(p)));
  assert.ok(sheets.length >= 4, sheets.join(', '));
  for (const p of sheets) {
    const s = read(p);
    assert.match(s, /useSheet\(open/, p);
    assert.match(s, /ref=\{backdropRef\}/, p);
    assert.match(s, /data-sheet-top/, p);
  }
  // Spil-menuen på telefonen, filteret og valgene i Rediger profil og chatten er det samme ark.
  for (const p of ['src/components/SpilChooser.jsx', 'src/components/ChoiceSheet.jsx', 'src/components/FilterSheet.jsx', 'src/dashboard/ProfileEditPage.jsx', 'src/dashboard/BeskedTab.jsx', 'src/components/RankedinSheet.jsx']) {
    assert.match(read(p), /<BottomSheet\s/, p);
  }
});

test('noget, der ikke er gemt, går ikke tabt ved et træk', () => {
  assert.match(read('src/components/AnswerList.jsx'), /onClose=\{busy \? undefined : close\} asks=\{changed\}/);
});

test('bjælken med klokken bliver mørk sammen med siden', () => {
  assert.equal(dimColor(THEME_COLOR_LIGHT), '#9a9da1');
  assert.equal(dimColor(THEME_COLOR_DARK), '#04080f');
  assert.equal(dimColor('white'), '');
});
