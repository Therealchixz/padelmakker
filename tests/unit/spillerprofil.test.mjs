// Spillerprofilen (ejeren 26. dec. 2026, forslag "A").
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  commonDays, matchReasons, memberSince, openQuestions, profileAvailability, profileFacts, profileMetaParts,
  questionText, recordLine, tournamentCount,
} from '../../src/lib/playerProfileView.js';
import { ABOUT_TAGS, aboutTagLabels } from '../../src/lib/aboutTags.js';
import { chatDraftsKey, prepareChatMessage } from '../../src/lib/playerChat.js';
import { readScreenValue, writeScreenValue } from '../../src/lib/screenCache.js';
import { venuesNearBoth } from '../../src/lib/venuesNearBoth.js';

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
  assert.equal(memberSince('2026-12-01T10:00:00Z', now), 'Ny på PadelMakker');
  assert.equal(memberSince('2026-03-10T10:00:00Z', now), 'Med på PadelMakker siden marts 2026');
  assert.equal(memberSince(null, now), '');
  assert.equal(memberSince('vrøvl', now), '');
});

// Ejeren 27. dec. 2026: "mange af dem er lidt tomme når man går ind på dem".

const ME = { level: 3, court_side: 'Højre side', available_days: ['sat', 'sun'], availability: ['Weekender'], intent_now: 'hygge' };
const SOFIE = { full_name: 'Sofie Krogh', level: 3, court_side: 'Venstre side', available_days: ['sat', 'sun'], availability: [] };

test('"I passer godt sammen" siger kun det, begge har svaret på', () => {
  assert.deepEqual(matchReasons(ME, SOFIE), [
    'I er på samme niveau', 'Du spiller højre, Sofie spiller venstre', 'I kan begge lørdag og søndag',
  ]);
  assert.equal(matchReasons(ME, { ...SOFIE, level: 3.8 })[0], 'I er næsten på samme niveau');
  assert.deepEqual(matchReasons(ME, { ...SOFIE, available_days: [], intent_now: 'hygge' }).at(-1), 'I vil begge helst spille hyggekampe');
  assert.ok(matchReasons({ ...ME, level: null }, SOFIE).every((r) => !r.includes('niveau')));
});

test('"I passer godt sammen" kommer ikke ved én ting eller ved stor forskel i niveau', () => {
  assert.deepEqual(matchReasons(ME, { level: 3 }), []);
  assert.deepEqual(matchReasons(ME, { ...SOFIE, level: 4.5 }), []);
  assert.deepEqual(matchReasons(ME, {}), []);
  assert.deepEqual(matchReasons(null, SOFIE), []);
});

test('siderne på banen: samme side passer ikke, og "begge sider" gør', () => {
  const side = (mine, theirs) => matchReasons({ ...ME, court_side: mine }, { ...SOFIE, court_side: theirs }).filter((r) => /side|spiller/.test(r));
  assert.deepEqual(side('Venstre side', 'Venstre side'), []);
  assert.deepEqual(side('Begge sider', 'Venstre side'), ['Du spiller begge sider, Sofie spiller venstre']);
  assert.deepEqual(side('Begge sider', 'Begge sider'), ['I kan frit vælge side']);
  assert.deepEqual(side(null, 'Venstre side'), []);
});

test('"Spørg Sofie" spørger kun om det, der mangler', () => {
  assert.deepEqual(openQuestions({ full_name: 'Sofie Krogh' }), ['Hvornår kan du spille?', 'Hvilken side spiller du?', 'Skal vi tage en kamp?']);
  assert.deepEqual(openQuestions({ court_side: 'Venstre side' }), ['Hvornår kan du spille?', 'Skal vi tage en kamp?']);
  assert.deepEqual(openQuestions(SOFIE), []);
  assert.equal(questionText(SOFIE, 'Hvilken side spiller du?'), 'Hej Sofie! Hvilken side spiller du?');
});

test('spørgsmålet skrives klar i chatten uden at slette det, man selv har skrevet', () => {
  const key = chatDraftsKey('mig');
  const ready = ['Hej Sofie! A?', 'Hej Sofie! B?'];
  const draft = () => readScreenValue(key, {})['mig:sofie'];
  prepareChatMessage('mig', 'sofie', ready[0], ready);
  assert.equal(draft(), ready[0]);
  prepareChatMessage('mig', 'sofie', ready[1], ready);
  assert.equal(draft(), ready[1], 'et færdigt spørgsmål erstatter det forrige');
  writeScreenValue(key, (d) => ({ ...d, 'mig:sofie': 'Min egen tekst' }), {});
  prepareChatMessage('mig', 'sofie', ready[0], ready);
  assert.equal(draft(), `Min egen tekst\n${ready[0]}`);
  assert.match(read('src/dashboard/BeskedTab.jsx'), /useScreenState\(chatDraftsKey\(user\?\.id\), NO_DRAFTS\)/);
});

test('"Baner tæt på jer begge" er rigtige baner i nærheden af begge', () => {
  const [first, second, ...rest] = venuesNearBoth(NOERRESUNDBY, AALBORG, 'Sofie');
  assert.equal(rest.length, 0);
  for (const v of [first, second]) {
    assert.ok(v.id && v.name);
    assert.match(v.away, /^(\d+ km fra|Tæt på) dig · (\d+ km fra|tæt på) Sofie$|jer begge$/);
  }
  assert.match(venuesNearBoth(AALBORG, AALBORG, 'Sofie')[0].away, /jer begge$/);
  // Ingen by, eller for langt fra hinanden: så er ingen bane tæt på begge.
  assert.deepEqual(venuesNearBoth({}, AALBORG, 'Sofie'), []);
  assert.deepEqual(venuesNearBoth({ latitude: 55.1, longitude: 14.7 }, AALBORG, 'Sofie'), []);
});

test('korte svar: kun kendte navne vises, og de står altid i samme rækkefølge', () => {
  assert.deepEqual(aboutTagLabels(['kaffe', 'findes_ikke', 'kort_varsel']), ['Kan med kort varsel', 'Kaffe bagefter']);
  assert.deepEqual(aboutTagLabels(null), []);
  assert.equal(new Set(ABOUT_TAGS.map((t) => t.value)).size, ABOUT_TAGS.length);
  // Grænsen i databasen: højst 12 svar og 300 tegn i alt.
  assert.ok(ABOUT_TAGS.length <= 12);
  assert.ok(ABOUT_TAGS.map((t) => t.value).join(',').length <= 300);
  assert.match(read('src/lib/profileQueries.js'), /'about_tags'/);
});

test('ens egen profil og en blokeret spiller får ingen spørgsmål, og ens egen intet om "jer begge"', () => {
  const modal = read('src/dashboard/PlayerProfileModal.jsx');
  assert.match(modal, /reasons = isMe \? \[\]/);
  assert.match(modal, /courts = isMe \? \[\]/);
  assert.match(modal, /questions = canContact && !blocked && !reasons\.length \?/);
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
