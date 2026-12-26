// Spillerprofilen (ejeren 26. dec. 2026, forslag "A").
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  commonDays, noMatchesYet, profileAvailability, profileFacts, profileMetaParts, recordLine, tournamentCount,
} from '../../src/lib/playerProfileView.js';

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
const plain = (value) => JSON.parse(JSON.stringify(value).replace(/\u00a0/g, ' '));
const AALBORG = { city: 'Aalborg', latitude: 57.0488, longitude: 9.9217 };
const NOERRESUNDBY = { city: 'Nørresundby', latitude: 57.0857, longitude: 9.9217 };

test('linjen under navnet viser byen, afstanden og alderen', () => {
  const player = { ...AALBORG, birth_year: 1990, birth_month: 1, birth_day: 1 };
  const [city, away, age] = plain(profileMetaParts(NOERRESUNDBY, player));
  assert.equal(city, 'Aalborg');
  assert.equal(away, '4 km væk');
  assert.match(age, /^\d+ år$/);
});

test('to fra samme by er tæt på hinanden, ikke "100 m væk"', () => {
  assert.deepEqual(plain(profileMetaParts(AALBORG, AALBORG)), ['Aalborg', 'tæt på dig']);
});

test('mangler byen, står landsdelen der, og mangler alt, er linjen tom', () => {
  assert.equal(plain(profileMetaParts(AALBORG, { area: 'Nordjylland' }))[0], 'Nordjylland');
  assert.deepEqual(profileMetaParts(null, {}), []);
});

test('kun de svar, spilleren har givet, vises', () => {
  assert.deepEqual(plain(profileFacts({ level: 3, court_side: 'Venstre side', play_style: 'Allround' })), [
    { label: 'Niveau', value: '3,0' }, { label: 'Side', value: 'Venstre' }, { label: 'Spillestil', value: 'Allround' },
  ]);
  assert.equal(profileFacts({ court_side: 'Begge sider' })[0].value, 'Begge');
  assert.deepEqual(profileFacts({ level: 3, court_side: null, play_style: 'Ved ikke endnu' }).map((f) => f.label), ['Niveau']);
  assert.deepEqual(profileFacts({}), []);
});

test('"I kan begge" kræver både samme dag og samme tidspunkt', () => {
  const me = { available_days: ['mon', 'sat'], availability: ['Aftener', 'Weekender'] };
  assert.deepEqual(commonDays(me, { available_days: ['mon', 'sat'], availability: ['Aftener'] }), ['mon', 'sat']);
  assert.deepEqual(commonDays(me, { available_days: ['mon', 'sat'], availability: ['Morgener'] }), ['sat']);
  assert.deepEqual(commonDays(me, { available_days: ['tue'], availability: ['Aftener'] }), []);
  // Uden tidspunkter kan man hele dagen.
  assert.deepEqual(commonDays(me, { available_days: ['mon'], availability: [] }), ['mon']);
});

test('dagene skrives på dansk, og ens egen profil siger ikke "I kan begge"', () => {
  const other = { available_days: ['thu', 'sat', 'sun'], availability: ['Aftener', 'Weekender'] };
  const weekend = { available_days: ['sat', 'sun'], availability: ['Weekender'] };
  assert.equal(profileAvailability(weekend, other).common, 'I kan begge lørdag og søndag');
  assert.equal(profileAvailability(other, other).common, 'I kan begge tor, lør og søn');
  assert.equal(profileAvailability(other, other).times, 'Aftener og weekender');
  assert.equal(profileAvailability(other, other, { isMe: true }).common, '');
  assert.equal(profileAvailability(weekend, { available_days: [], availability: [] }), null);
});

test('procenten kommer først fra fem kampe, og ingen får "0 % vundet"', () => {
  assert.deepEqual([recordLine(12, 7), recordLine(5, 5), recordLine(3, 2), recordLine(1, 0), recordLine(5, 0)].map(plain), [
    '12 kampe · 58 % vundet', '5 kampe · 100 % vundet', '3 kampe · 2 vundet', '1 kamp', '5 kampe',
  ]);
  assert.equal(tournamentCount(1), '1 turnering');
  assert.equal(tournamentCount(3), '3 turneringer');
});

test('"Ny på PadelMakker" gælder kun de første 60 dage', () => {
  const now = new Date('2026-12-26T12:00:00Z').getTime();
  assert.deepEqual(noMatchesYet('2026-12-01T10:00:00Z', now), { title: 'Ny på PadelMakker', since: 'Med siden december 2026' });
  assert.deepEqual(noMatchesYet('2026-03-10T10:00:00Z', now), { title: 'Ingen kampe i appen endnu', since: 'Med siden marts 2026' });
  assert.deepEqual(noMatchesYet(null, now), { title: 'Ingen kampe i appen endnu', since: '' });
  assert.equal(noMatchesYet('vrøvl', now).since, '');
});

test('"Invitér til kamp" og "Skriv" er på profilen, uanset hvor den åbnes fra', () => {
  const callers = [
    'src/dashboard/HomeTab.jsx', 'src/dashboard/KampeTab.jsx', 'src/dashboard/LigaTab.jsx', 'src/dashboard/MakkereTab.jsx',
    'src/dashboard/RankingTab.jsx', 'src/dashboard/ProfilTab.jsx', 'src/components/PlayIntentPanel.jsx', 'src/components/PlayerStatsModal.tsx',
  ];
  for (const path of callers) {
    const tag = read(path).match(/<PlayerProfileModal[\s\S]*?\/>/)?.[0] || '';
    assert.match(tag, /showToast=\{/, `${path}: uden showToast får man ikke at vide, om invitationen blev sendt`);
    assert.doesNotMatch(tag, /onMessage|onInviteMatch/, `${path}: profilen viser selv knapperne`);
  }
  assert.match(read('src/features/americano/AmericanoTab.tsx'), /<PlayerStatsModal[\s\S]*?showToast=\{showToast\}/);
  assert.match(read('src/dashboard/DashboardPage.jsx'), /<RankingTab[\s\S]*?showToast=\{/);
});

test('man kan ikke invitere eller blokere sig selv eller en slettet profil', () => {
  const modal = read('src/dashboard/PlayerProfileModal.jsx');
  assert.match(modal, /canContact = Boolean\(viewerId\) && !isMe && !missing/);
  assert.match(modal, /\{canContact \? \(\s*<BeskedChatActions/);
  assert.match(modal, /\{!canContact \? null : blocked \? \(/);
  assert.match(modal, /tags = missing \? \[\]/);
});

test('profilen hentes kun igen, når det er en anden spiller', () => {
  const modal = read('src/dashboard/PlayerProfileModal.jsx');
  assert.match(modal, /\}, \[playerId, viewerId, attempt\]\);/);
});
