/**
 * Ledige tider på centrene (ejeren 22. dec. 2026, punkt 5): 17 af 152 centre
 * viste en teknisk fejl. 11 på MATCHi var medlemsklubber eller vinterlukkede
 * udebaner, og Playtomic afviser opslag fra servere.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseMatchiScheduleHtml } from '../../padelmakker-server/matchiSchedule.js';
import { BANER_VENUES, memberlinkBookingUrlWithDate } from '../../src/lib/banerVenues.js';
import {
  VENUE_NOTICE_TEXT,
  courtStartTimes,
  normalizeVenueSlots,
  upcomingTimes,
  venueBookingUrl,
  venueDisplayAddress,
  venueDisplayName,
  venueShowsTimes,
  venueTimeSummary,
} from '../../src/lib/venueSlots.js';

const page = (msg) => `<div class="schedule"><ul id="sportTabs"><li>Padel (Outdoors)</li></ul><p>${msg}</p></div>`;

test('MATCHi: medlemsklub og vinterlukket er ikke en fejl', () => {
  const members = parseMatchiScheduleHtml(page('Only members may book sessions. Log in or register'), '2026-12-23');
  assert.equal(members.error, null);
  assert.equal(members.notice, 'members_only');
  const closed = parseMatchiScheduleHtml(page('No available time slots in the selected period.'), '2026-12-23');
  assert.equal(closed.error, null);
  assert.equal(closed.notice, 'no_slots');
  // Serveren spørger på dansk, og så er teksten en anden (fejlen stod stadig live efter første rettelse).
  const lukket = parseMatchiScheduleHtml(page('Ingen tilgængelige tidspunkter i den valgte periode.'), '2026-12-23');
  assert.equal(lukket.error, null);
  assert.equal(lukket.notice, 'no_slots');
  assert.ok(parseMatchiScheduleHtml(page('Noget helt andet'), '2026-12-23').error);
  for (const key of ['members_only', 'no_slots']) assert.ok(VENUE_NOTICE_TEXT[key]);
});

test('MATCHi: kun starten på et ledigt interval er en starttid', () => {
  const td = (range, cls, title) => `<td slotid="x" class="slot ${cls}" title="${title}<br>${range}"></td>`;
  const html = `<table class="table-bordered daily"><tr height="50"><td class="court">Bane 1</td><td><table><tr>${
    td('17:00 - 18:30', 'free', 'Available')}${td('18:30 - 20:00', 'red', 'Booked')}${td('20:00 - 21:30', 'free', 'Available')
  }</tr></table></td></tr></table>`;
  const { courts } = parseMatchiScheduleHtml(html, '2026-12-23');
  assert.deepEqual(courts[0].starts, ['17:00', '20:00']);
  assert.deepEqual(courtStartTimes(courts[0]), ['17:00', '20:00']);
  // Uden "starts" (Halbooking) er hver ledig række en starttid.
  assert.deepEqual(courtStartTimes({ slots: [{ time: '18:00', status: 'free' }, { time: '18:30', status: 'blocked_rule' }] }), ['18:00']);
});

test('passerede tider skjules kun i dag', () => {
  const clock = { today: '2026-12-22', nowMinutes: 18 * 60 + 10 };
  assert.deepEqual(upcomingTimes(['17:00', '18:00', '19:00'], '2026-12-22', clock), ['19:00']);
  assert.deepEqual(upcomingTimes(['17:00', '18:00'], '2026-12-23', clock), ['17:00', '18:00']);
  const n = normalizeVenueSlots({ date: '2026-12-23', courts: [{ name: 'A', starts: ['18:00'] }, { name: 'B', starts: ['17:00', '18:00'] }] }, '2026-12-23', clock);
  assert.deepEqual(venueTimeSummary(n.courts), [{ time: '17:00', courts: 1, court: 'B' }, { time: '18:00', courts: 2, court: 'A' }]);
  // Singlebaner tæller ikke med, når fire skal spille.
  assert.deepEqual(venueTimeSummary([{ name: 'SS1', label: 'SS1 — Singlebane', times: ['18:00'] }]), []);
});

test('navne og adresser vises uden tekniske haler', () => {
  assert.equal(venueDisplayName({ title: 'Padel Nord (MATCHi)' }), 'Padel Nord');
  assert.equal(venueDisplayName({ title: 'PadelPadel Aalborg (AL Bank Arena)' }), 'PadelPadel Aalborg (AL Bank Arena)');
  assert.equal(venueDisplayAddress({ address: 'Frederikshavn — matchi.se' }), 'Frederikshavn');
  assert.equal(venueDisplayAddress({ address: 'HimmerLand, Gatten (se himmerland.dk)' }), 'HimmerLand, Gatten');
  for (const v of BANER_VENUES) {
    assert.ok(venueDisplayName(v), v.id);
    assert.doesNotMatch(String(v.note || ''), /inline|Padellife|PadelMakker henter/, v.id);
  }
});

test('Playtomic-centre har kun link, og linket får datoen med', () => {
  const list = BANER_VENUES.filter((v) => v.id.startsWith('playtomic_'));
  assert.equal(list.length, 6);
  for (const v of list) {
    assert.equal(venueShowsTimes(v), false);
    assert.equal(venueBookingUrl(v, '2026-12-23'), `${v.bookingUrl}?date=2026-12-23`);
  }
  assert.equal(memberlinkBookingUrlWithDate('https://eksempel.dk/book', '2026-12-23'), 'https://eksempel.dk/book');
});

test('første besøg genindlæser ikke siden, når service workeren tager over', async () => {
  const { readFile } = await import('node:fs/promises');
  const sw = await readFile(new URL('../../public/sw-register.js', import.meta.url), 'utf8');
  assert.match(sw, /const hadController = Boolean\(navigator\.serviceWorker\.controller\);/);
  assert.match(sw, /if \(!hadController \|\| refreshing\) return;/);
});
