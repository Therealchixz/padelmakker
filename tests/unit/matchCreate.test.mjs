/**
 * Fra opret-formularen til en kamp (forslag B, ejeren 23. dec. 2026). Alt er udfyldt på forhånd,
 * så man kan trykke sig igennem uden at vælge noget.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildMatchRow, newMatchForm, rematchForm, timeError, venueError } from '../../src/lib/matchCreateRow.js';
import { parseMatchLevelRange } from '../../src/lib/matchLevelRange.js';
import { MATCH_VENUE_CUSTOM } from '../../src/lib/matchVenueOptions.js';
import { eloRangeToLevelRange } from '../../src/lib/padelLevelUtils.js';

const NOW = new Date('2026-12-23T12:40:00Z'); // 13:40 i Danmark
const USER = { id: 'u1', level: 3.2, elo_rating: 927 };
const VENUES = [
  { id: 'court-1', label: 'Skansen Padel', courtId: 'court-1' },
  { id: 'pm_venue:x', label: 'Padel Lounge', courtId: null },
];
const form = (patch = {}) => ({ ...newMatchForm(USER, NOW), ...patch });
const rowOf = (patch) => buildMatchRow({ user: USER, form: form(patch), venues: VENUES });

test('uden at vælge noget: en åben, gratis kamp om lidt, uden bane og på dit eget niveau ± 0,5', () => {
  const row = rowOf();
  assert.deepEqual([row.date, row.time, row.time_end], ['2026-12-23', '14:00', '16:00']);
  assert.deepEqual([row.creator_id, row.status, row.match_type, row.max_players], ['u1', 'open', 'open', 4]);
  assert.deepEqual([row.court_id, row.court_name, row.price_per_person, row.payment_method, row.description], [null, '', 0, 'free', null]);
  assert.match(row.level_range, /\|booked:no$/);
  const r = parseMatchLevelRange(row.level_range);
  assert.deepEqual(eloRangeToLevelRange(r.min, r.max), { min: 2.7, max: 3.7 });
});

test('prisen gemmes, som den er skrevet, og betalingen kun, når der er en pris', () => {
  assert.deepEqual([rowOf({ price: '19' }).price_per_person, rowOf({ price: '19' }).payment_method], [19, 'mobilepay']);
  assert.equal(rowOf({ price: '62,5', payment: 'cash' }).price_per_person, 62.5);
  assert.equal(rowOf({ price: '62,5', payment: 'cash' }).payment_method, 'cash');
  assert.equal(rowOf({ price: '', payment: 'cash' }).payment_method, 'free');
});

test('banen: fra listen, skrevet selv, eller slået fra igen', () => {
  const where = { has: true, courtId: 'court-1', customCourt: '', booked: true };
  assert.deepEqual([rowOf({ where }).court_id, rowOf({ where }).court_name], ['court-1', 'Skansen Padel']);
  assert.match(rowOf({ where }).level_range, /\|booked:yes$/);
  assert.match(rowOf({ where: { ...where, booked: false } }).level_range, /\|booked:no$/);
  const own = rowOf({ where: { ...where, courtId: MATCH_VENUE_CUSTOM, customCourt: ' Padelhallen  Køge ' } });
  assert.deepEqual([own.court_id, own.court_name], [null, 'Padelhallen Køge']);
  // Har man valgt en bane og så "Vi aftaler banen bagefter", gælder det sidste.
  const off = rowOf({ where: { ...where, has: false } });
  assert.deepEqual([off.court_id, off.court_name], [null, '']);
  assert.match(off.level_range, /\|booked:no$/);
});

test('kampen må gerne slutte efter midnat', () => {
  assert.equal(rowOf({ date: '2026-12-24', time: '23:00', duration: 90 }).time_end, '00:30');
});

test('en tid, der er gået, og en bane uden navn stopper formularen', () => {
  assert.equal(timeError({ date: '2026-12-23', time: '14:00' }, NOW), '');
  assert.match(timeError({ date: '2026-12-23', time: '13:30' }, NOW), /allerede gået/);
  assert.match(timeError({ date: '2026-12-22', time: '20:00' }, NOW), /allerede gået/);
  assert.equal(venueError({ has: false, courtId: '', customCourt: '' }), '');
  assert.match(venueError({ has: true, courtId: '', customCourt: '' }), /hvor I spiller/);
  assert.match(venueError({ has: true, courtId: MATCH_VENUE_CUSTOM, customCourt: ' ' }), /navnet på banen/);
});

test('revanche: samme bane og niveau, men en ny tid', () => {
  const again = rematchForm({ court_id: 'court-1', court_name: 'Skansen Padel', level_range: rowOf().level_range, date: '2026-12-01', time: '19:00:00' });
  assert.deepEqual(again.where, { has: true, courtId: 'court-1', customCourt: '', booked: true });
  assert.deepEqual(again.level, { way: 'own', min: 2.7, max: 3.7 });
  assert.equal(again.description, 'Revanche · Skansen Padel');
  assert.ok(!('date' in again) && !('time' in again));
  assert.equal(rematchForm({ court_id: null, court_name: 'Padelhallen Køge' }).where.courtId, MATCH_VENUE_CUSTOM);
  assert.equal(rematchForm({ court_id: null, court_name: 'Padel' }).where.has, false);
});

test('en kamp har altid opretteren med, og spillerne på niveauet får besked', () => {
  const lib = readFileSync('src/lib/matchCreate.js', 'utf8');
  assert.match(lib, /rpcJoinOpenMatch\(/);
  assert.match(lib, /from\('matches'\)\.delete\(\)\.eq\('id', match\.id\)/);
  assert.match(lib, /notifyMatchWatchersForMatch\(match\.id\)/);
  assert.match(lib, /if \(row\.match_type === 'closed'\) return \{ match, notified: 0 \};/);
});

test('kampens niveau vises som niveau, ikke som ELO', async () => {
  const { formatMatchLevelRangeLabel } = await import('../../src/lib/padelLevelUtils.js');
  assert.equal(formatMatchLevelRangeLabel(947, 967), 'Niveau 3,2–3,5');
  for (const f of ['src/components/kampe/KampeMatchListCard.jsx', 'src/components/kampe/KampeMatchDetailSheet.jsx', 'src/dashboard/HomeTab.jsx']) {
    const src = readFileSync(f, 'utf8');
    assert.doesNotMatch(src, /ELO \{(matchPrefs|viewMatch)\.(min|eloMin)\}|`ELO \$\{row\.eloMin\}|levelRangeParts\.elo/, f);
  }
});
