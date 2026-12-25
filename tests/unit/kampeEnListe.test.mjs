import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

// Ejeren 22. dec. 2026: "jeg synes ikke helt om det med kortet. Synes kampe siden virker lidt
// forvirrende." Kampene står først, dag for dag, og hver kamp står kun ét sted.
test('Kampe har ikke noget kort længere, kun én liste', () => {
  const src = read('src/dashboard/KampeTab.jsx');
  assert.doesNotMatch(src, /KortOverview|KortNearbyMap|HomeNearbyMap|padelListMode|Vis kort/);
  assert.equal((src.match(/<KampeDayList items=\{openItems\}/g) || []).length, 1);
  // Baner (med kortet over centre) er stadig ét tryk væk.
  assert.match(src, /onCourts=\{\(\) => navigate\("\/dashboard\/baner"\)\}/);
});

test('toppen: først Find kamp eller Mine kampe, så slags spil; Filter står ved listen', () => {
  const bar = read('src/components/kampe/KampeRedesignToolbar.jsx');
  const seg = bar.indexOf('className="pm-kampe-seg"');
  const pills = bar.indexOf('className="pm-kampe-pills"');
  assert.ok(seg > 0 && pills > seg);
  assert.match(bar, />Find kamp</);
  assert.match(bar, /Mine kampe/);
  assert.doesNotMatch(bar, /Filter</);
  assert.match(read('src/components/kampe/KampeListParts.jsx'), /<span>Filter<\/span>/);
});

test('"Alle" er valgt fra start og samler 2v2, turneringer og ligaer i samme liste', () => {
  const src = read('src/dashboard/KampeTab.jsx');
  assert.match(src, /\.\.\.openMatches\.map\(/);
  assert.match(src, /\.\.\.shownEvents\.tournaments\.map\(/);
  assert.match(src, /sort\(\(a, b\) => a\.when\.localeCompare\(b\.when\)\)/);
  assert.match(src, /<KampeSection title="Ligaer med åben tilmelding">/);
});

test('filteret, der skjuler alt, siger det samme på alle tre slags spil', () => {
  for (const f of ['src/dashboard/KampeTab.jsx', 'src/features/americano/AmericanoTab.tsx', 'src/dashboard/LigaOverview.jsx']) {
    assert.match(read(f), /<KampeFilterEmpty onReset=/, f);
  }
  const src = read('src/dashboard/KampeTab.jsx');
  // Antallet i filterarket er det samme som i overskriften over listen.
  assert.match(src, /listLoading \|\| listFailed \? null : openSeatCount \|\| openItems\.length/);
});

test('"Mine kampe" viser kun Mine kampe-visningen, med resultater, der skal bekræftes', () => {
  const src = read('src/dashboard/KampeTab.jsx');
  assert.match(src, /initialView=\{viewTab === 'completed' \? 'spillede' : 'kommende'\}/);
  assert.match(src, /`Bekræft resultatet fra \$\{when\}`/);
  assert.match(src, /'Resultatet venter på modstanderne'/);
  const mine = read('src/components/kampe/MineKampe.jsx');
  assert.match(mine, /pm-mine-banner--wait/);
  assert.match(mine, /className="pm-sr-only">Mine kampe</);
});

// Ejeren 23. dec. 2026: Americano/Mexicano åbnede på "Spillede turneringer", fordi appen huskede,
// at man engang havde set dem. Overskriften om de åbne skal altid stå øverst, som på 2v2 og Liga.
test('Americano/Mexicano starter altid med de åbne; de spillede står nedenunder', () => {
  const src = read('src/features/americano/AmericanoTab.tsx');
  assert.match(src, /TOURNAMENT_EMPTY\.noneOpen/);
  assert.match(read('src/lib/tournamentCopy.js'), /noneOpen: 'Ingen åbne turneringer'/);
  assert.ok(src.indexOf('<KampeSection title="Spillede turneringer">') > src.indexOf('TOURNAMENT_EMPTY.noneOpen'));
  for (const f of ['src/features/americano/AmericanoTab.tsx', 'src/dashboard/KampeTab.jsx', 'src/dashboard/HomeTab.jsx']) {
    assert.doesNotMatch(read(f), /americanoView\b|initialSubTab=|onAmericanoSubTabChange/, f);
  }
});
