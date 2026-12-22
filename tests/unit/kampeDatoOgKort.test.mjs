import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const src = (rel) => readFile(new URL(`../../${rel}`, import.meta.url), 'utf8');

test('de åbne kampe står med den tidligste først, delt op efter dag', async () => {
  const s = await src('src/dashboard/KampeTab.jsx');
  assert.match(s, /when: whenKey\(m\.date, m\.time\)/);
  assert.match(s, /<KampeDayList items=\{openItems\} getDate=\{\(x\) => x\.date\}/);
});

test('"Søger kamp ×" står ikke længere øverst på Kampe', async () => {
  const s = await src('src/dashboard/KampeTab.jsx');
  assert.doesNotMatch(s, /label: "Søger kamp ×"/);
});
