import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

// Ejeren 16. dec. 2026: på Kampe skal hver kamp kun stå én gang, og der skal være færre rækker knapper.
test('2v2 "Alle kampe" viser enten kortet eller hele listen, ikke begge', () => {
  const src = read('src/dashboard/KampeTab.jsx');
  assert.match(src, /const showPadelList = !isMine && \(padelListMode \|\| !padelMapAvailable\);/);
  assert.match(src, /\{kampeFormat === 'padel' && !isMine && !showPadelList && \(/);
  assert.match(src, /\) : showPadelList \? \(/);
  // "Vis liste" skifter til listen i stedet for at rulle ned til en liste under kortet.
  assert.doesNotMatch(src, /querySelector\('\.pm-kampe-v2-list'\)\?\.scrollIntoView/);
  assert.match(src, /setPadelListMode\(true\)/);
  assert.match(src, /<span>Vis kort<\/span>/);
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

test('"Alle kampe | Mine kampe" står i samme række som Filter', () => {
  const bar = read('src/components/kampe/KampeRedesignToolbar.jsx');
  assert.match(bar, /scopeSwitch = null/);
  assert.ok(bar.indexOf('{scopeSwitch}') < bar.indexOf('<KampeActiveFilterChips'));
  const src = read('src/dashboard/KampeTab.jsx');
  // Knappen står på alle tre formater (ejeren 16. dec. 2026), ikke kun 2v2.
  assert.match(src, /scopeSwitch=\{\(/);
  assert.doesNotMatch(src, /scopeSwitch=\{kampeFormat === 'padel'/);
});
