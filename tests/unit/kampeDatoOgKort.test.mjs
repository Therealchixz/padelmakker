import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const src = (rel) => readFile(new URL(`../../${rel}`, import.meta.url), 'utf8');

test('kortet på Kampe viser den nærmeste kamp, man kan melde sig til, øverst', async () => {
  const s = await src('src/components/kampe/KortOverview.jsx');
  assert.match(s, /const firstJoinable = items\.find\(\(m\) => !m\.joined && m\.left > 0\) \|\| items\[0\] \|\| null;/);
  assert.match(s, /\|\| firstJoinable;/);
});

test('"Søger kamp ×" står ikke længere øverst på Kampe', async () => {
  const s = await src('src/dashboard/KampeTab.jsx');
  assert.doesNotMatch(s, /label: "Søger kamp ×"/);
});
