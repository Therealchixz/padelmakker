import test from 'node:test';
import assert from 'node:assert/strict';
import { dayDistance, dayHeading, groupByDay, whenKey } from '../../src/lib/kampeDayGroups.js';

const TODAY = '2026-12-22';

test('dagens overskrift: i dag, i morgen, i går og ellers ugedag og dato', () => {
  assert.equal(dayHeading('2026-12-22', TODAY), 'I dag');
  assert.equal(dayHeading('2026-12-23', TODAY), 'I morgen');
  assert.equal(dayHeading('2026-12-21', TODAY), 'I går');
  assert.equal(dayHeading('2026-12-26', TODAY), 'Lørdag 26. december');
  // Lige efter nytår er året tydeligt nok; langt væk skrives det.
  assert.equal(dayHeading('2027-01-02', TODAY), 'Lørdag 2. januar');
  assert.equal(dayHeading('2027-06-05', TODAY), 'Lørdag 5. juni 2027');
});

test('manglende eller forkert dato vises ikke som "Invalid DateTime"', () => {
  for (const bad of [null, undefined, '', 'snart', '2026-13-45']) {
    assert.equal(dayHeading(bad, TODAY), 'Dato ikke valgt');
    assert.equal(dayDistance(bad, TODAY), '');
  }
});

test('"om 3 dage" kun når dagen ikke siger det selv', () => {
  assert.equal(dayDistance('2026-12-25', TODAY), 'om 3 dage');
  assert.equal(dayDistance('2026-12-23', TODAY), '');
  assert.equal(dayDistance('2026-12-20', TODAY), '');
});

test('listen deles op efter dag i den rækkefølge, den kommer', () => {
  const groups = groupByDay([
    { id: 1, d: '2026-12-22' }, { id: 2, d: '2026-12-22T18:00:00' }, { id: 3, d: '2026-12-24' }, { id: 4, d: null },
  ], (x) => x.d, TODAY);
  assert.deepEqual(groups.map((g) => [g.label, g.items.map((x) => x.id)]), [
    ['I dag', [1, 2]], ['Torsdag 24. december', [3]], ['Dato ikke valgt', [4]],
  ]);
  assert.deepEqual(groupByDay(undefined, (x) => x.d, TODAY), []);
});

test('sortering på tværs af kampe og turneringer ("18:00-21:00", "9:30", "19:00:00")', () => {
  const rows = [
    ['2026-12-24', '19:00:00'], ['2026-12-24', '9:30'], [null, '10:00'], ['2026-12-23', '18:00-21:00'], ['2026-12-24', null],
  ];
  const sorted = rows.map(([d, t]) => whenKey(d, t)).sort();
  assert.deepEqual(sorted, ['2026-12-23 18:00', '2026-12-24 09:30', '2026-12-24 19:00', '2026-12-24 99:99', '9999-99-99']);
});
