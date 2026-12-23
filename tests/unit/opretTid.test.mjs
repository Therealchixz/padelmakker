/**
 * Dag, tid og pris i opret-formularerne. Ejeren 23. dec. 2026: tiden skal stå "tættest på det
 * tidspunkt, man prøver at lave en booking på", man skal kunne vælge en dag om en måned, og prisen
 * skrives frit ("det kan jo være, det bliver 19 kr. pr. person").
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addDays, dayText, endClock, hasStarted, monthDays, monthOf, monthTitle, moveToDay, nextStart, shiftMonth, shortDay, spanText, startTimesOn, suggestedName,
} from '../../src/lib/opretTid.js';
import { cleanPrice, priceNumber, priceText, priceWithPayment } from '../../src/lib/opretPris.js';

/** Et dansk klokkeslæt om vinteren (UTC+1). */
const at = (time, day = '2026-12-23') => new Date(`${day}T${time}:00+01:00`);

test('tiden starter på den første halve time, der ikke er begyndt', () => {
  assert.deepEqual(nextStart(at('14:10')), { date: '2026-12-23', time: '14:30' });
  assert.deepEqual(nextStart(at('14:29')), { date: '2026-12-23', time: '14:30' });
  assert.deepEqual(nextStart(at('14:30')), { date: '2026-12-23', time: '15:00' });
  assert.deepEqual(nextStart(at('02:00')), { date: '2026-12-23', time: '06:00' });
});

test('sent om aftenen starter den i morgen tidlig, også nytårsaften', () => {
  assert.deepEqual(nextStart(at('23:10')), { date: '2026-12-23', time: '23:30' });
  assert.deepEqual(nextStart(at('23:30')), { date: '2026-12-24', time: '06:00' });
  assert.deepEqual(nextStart(at('23:45', '2026-12-31')), { date: '2027-01-01', time: '06:00' });
});

test('dansk tid gælder, selv om telefonen står på noget andet, og også om sommeren', () => {
  assert.deepEqual(nextStart(new Date('2026-07-01T22:30:00Z')), { date: '2026-07-02', time: '06:00' });
  assert.deepEqual(nextStart(new Date('2026-07-01T16:05:00Z')), { date: '2026-07-01', time: '18:30' });
});

test('i dag kan man ikke vælge en tid, der er gået; andre dage har alle tider', () => {
  const now = at('21:40');
  assert.deepEqual(startTimesOn('2026-12-23', now), ['22:00', '22:30', '23:00', '23:30']);
  assert.equal(startTimesOn('2027-01-23', now).length, 36);
  assert.deepEqual(startTimesOn('2026-12-22', now), []);
  assert.equal(hasStarted('2026-12-23', '21:30', now), true);
  assert.equal(hasStarted('2027-01-23', '06:00', now), false);
});

test('klokkeslættet følger med, når man skifter dag', () => {
  const now = at('18:10');
  assert.deepEqual(moveToDay('2027-01-23', '19:00', now), { date: '2027-01-23', time: '19:00' });
  assert.deepEqual(moveToDay('2026-12-23', '10:00', now), { date: '2026-12-23', time: '18:30' });
});

test('kalenderen kan bladre til næste måned og næste år', () => {
  const jan = shiftMonth(monthOf('2026-12-23'), 1);
  assert.equal(monthTitle(jan), 'Januar 2027');
  const days = monthDays(jan);
  assert.equal(days.length, 31);
  assert.equal(days[0].column, 5, '1. januar 2027 er en fredag');
  assert.equal(days[14].label, 'fredag den 15. januar 2027');
  assert.equal(monthDays({ year: 2028, month: 1 }).length, 29);
});

test('dage og tider i ord', () => {
  const now = at('12:00');
  assert.equal(dayText('2026-12-23', now), 'I dag');
  assert.equal(dayText('2026-12-24', now), 'I morgen');
  assert.equal(dayText('2027-01-15', now), 'Fre. 15. jan.');
  assert.equal(shortDay('2027-12-15', now), '15. dec. 2027');
  assert.equal(suggestedName('2027-01-15', 'Americano'), 'Fredags-Americano');
  assert.equal(endClock('23:00', 120), '01:00');
  assert.equal(addDays('2027-02-28', 1), '2027-03-01');
  assert.deepEqual([spanText(45), spanText(60), spanText(120), spanText(162)], ['45 min', '1 time', '2 timer', '2 t 42 min']);
});

test('prisen kan være hvad som helst, fx 19 eller 62,50 kr.', () => {
  assert.equal(priceText('19'), '19 kr.');
  assert.equal(priceText('62,5'), '62,50 kr.');
  assert.equal(priceText(''), 'Gratis');
  assert.equal(priceNumber('0'), 0);
  assert.equal(priceWithPayment('19', 'cash'), '19 kr. · På stedet');
  assert.equal(priceWithPayment('', 'cash'), 'Gratis');
});

test('prisfeltet tager kun tal og ét komma', () => {
  assert.deepEqual(['19 kr', '62.5', '62,555', '007', ',5', '1,2,3', '-20', 'abc', '99999'].map(cleanPrice), ['19', '62,5', '62,55', '7', '0,5', '1,23', '20', '', '5000']);
});
