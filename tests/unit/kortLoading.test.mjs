import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

// Første gang vises rolige pladsholdere, til både kampe og turneringer er hentet, så intet
// popper ind mellem kampene bagefter.
test('Kampe viser pladsholdere, mens listen hentes, og ikke "ingen kampe"', () => {
  const src = read('src/dashboard/KampeTab.jsx');
  assert.match(src, /const listLoading = \(loadingMatches && matches\.length === 0\) \|\| \(listFormat === "alle" && !eventsSettled\);/);
  const list = src.slice(src.indexOf('<KampeListHead title={listTitle}'));
  const loadingAt = list.indexOf('{listLoading ? (');
  const daysAt = list.indexOf('<KampeDayList items={openItems}');
  const emptyAt = list.indexOf('<EmptyState');
  assert.ok(loadingAt > 0 && loadingAt < daysAt && daysAt < emptyAt);
  // Kan turneringerne ikke hentes, vises kampene alligevel.
  assert.match(src, /\.finally\(\(\) => \{ if \(!cancelled\) setEventsSettled\(true\); \}\)/);
});

// level_range gemmes som "elo:833-900|booked:no" og maa aldrig vises raat.
test('Kort viser kampens niveau som tal, ikke den gemte kode', () => {
  const src = read('src/dashboard/KampeTab.jsx');
  assert.doesNotMatch(src, /String\(m\.level_range\)\.replace/);
  assert.match(src, /parseMatchLevelRange\(m\.level_range\)/);
});
