import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  dayChoices, defaultChoice, foundTitle, hasPlayed, isMatchForMe, isMatchNear, nothingFoundIntro, pickedDay, playersOnMyLevel, spotsLeft, startFor,
} from '../../src/lib/foersteKamp.js';

const read = (rel) => readFileSync(new URL(`../../${rel}`, import.meta.url), 'utf8');
/** Dansk vintertid er én time foran UTC. */
const at = (day, clock) => new Date(`${day}T${clock}:00+01:00`);
const WEDNESDAY = '2026-12-23';
const labels = (now) => dayChoices(now).map((c) => c.label);

test('dagene følger ugen og klokken', () => {
  assert.deepEqual(labels(at(WEDNESDAY, '10:00')), ['I dag', 'I morgen', 'I weekenden']);
  assert.deepEqual(labels(at(WEDNESDAY, '17:00')), ['I aften', 'I morgen', 'I weekenden']);
  // Så sent når man ikke at samle fire i dag.
  assert.deepEqual(labels(at(WEDNESDAY, '21:30')), ['I morgen', 'I weekenden']);
  // Fredag er lørdag "i morgen", og lørdag er weekenden i gang.
  assert.deepEqual(labels(at('2026-12-25', '10:00')), ['I dag', 'I morgen', 'Søndag']);
  assert.deepEqual(labels(at('2026-12-26', '10:00')), ['I dag', 'I morgen', 'Næste weekend']);
  assert.deepEqual(labels(at('2026-12-27', '10:00')), ['I dag', 'I morgen', 'Næste weekend']);

  const [, , weekend] = dayChoices(at(WEDNESDAY, '10:00'));
  assert.deepEqual(weekend.dates, ['2026-12-26', '2026-12-27']);
  assert.equal(weekend.sub, 'lørdag og søndag');
  assert.equal(dayChoices(at(WEDNESDAY, '10:00'))[0].sub, 'onsdag 23. dec.');
});

test('den samme dag står aldrig to gange, og næste weekenddag er valgt fra start', () => {
  const chosen = {};
  for (let d = 21; d <= 27; d += 1) {
    const now = at(`2026-12-${d}`, '10:00');
    const choices = dayChoices(now);
    const dates = choices.flatMap((c) => c.dates);
    assert.equal(new Set(dates).size, dates.length, `${d}. dec.`);
    chosen[d] = defaultChoice(choices).dates[0];
  }
  assert.deepEqual(chosen, {
    21: '2026-12-26', 22: '2026-12-26', 23: '2026-12-26', 24: '2026-12-26', 25: '2026-12-26', 26: '2026-12-27', 27: '2027-01-02',
  });
});

test('Opret kamp åbner med en tid, der ikke er gået', () => {
  const now = at(WEDNESDAY, '16:10');
  assert.deepEqual(startFor(['2026-12-23'], now), { date: '2026-12-23', time: '16:30' });
  assert.deepEqual(startFor(['2026-12-24'], now), { date: '2026-12-24', time: '19:00' });
  assert.deepEqual(startFor(['2026-12-26', '2026-12-27'], now), { date: '2026-12-26', time: '14:00' });
});

const aarhus = { id: 'me', level: 3, latitude: 56.15, longitude: 10.2, area: 'Østjylland' };
const creator = { id: 'c', level: 3.2, latitude: 56.2, longitude: 10.15, area: 'Østjylland' };
const farAway = { ...creator, latitude: 55.67, longitude: 12.56, area: 'Hovedstaden' };
const now = at(WEDNESDAY, '10:00');
const match = { id: 'm', creator_id: 'c', date: '2026-12-26', time: '14:00:00', max_players: 4, current_players: 2, level_range: '', court_name: '' };
const fits = (m, by = creator, players = []) => isMatchForMe(aarhus, { ...match, ...m }, by, players, now);

test('kun kampe, man kan og vil med i', () => {
  assert.equal(fits({}), true);
  assert.equal(fits({ creator_id: 'me' }), false);
  assert.equal(fits({}, creator, [{ user_id: 'me' }]), false);
  assert.equal(fits({ current_players: 4 }), false);
  // Tallet på kampen kan være bagud i forhold til dem, der er meldt til.
  assert.equal(fits({ current_players: 1 }, creator, [1, 2, 3, 4].map((n) => ({ user_id: `p${n}` }))), false);
  assert.equal(fits({ date: '2026-12-23', time: '09:30:00' }), false);
  assert.equal(fits({ date: '2026-12-23', time: '12:00:00' }), true);
  assert.equal(fits({}, { ...creator, level: 5 }), false);
  assert.equal(fits({ level_range: 'elo:1700-1900|booked:no' }), false);
  assert.equal(fits({}, farAway), false);
});

test('afstanden regnes til banen, når vi kender den, ellers til opretteren', () => {
  const court = 'Skansen Padel';
  assert.equal(isMatchNear(aarhus, { court_name: court }, farAway), isMatchNear(aarhus, { court_name: court }, creator));
  assert.equal(isMatchNear(aarhus, { court_name: 'Mads’ egen bane' }, creator), true);
  // Uden adresser er det nok at bo i den samme landsdel.
  const noPlace = { latitude: null, longitude: null };
  assert.equal(isMatchNear({ ...aarhus, ...noPlace }, {}, { ...creator, ...noPlace }), true);
  assert.equal(isMatchNear({ ...aarhus, ...noPlace }, {}, { ...farAway, ...noPlace }), false);
  assert.equal(isMatchNear({ id: 'me' }, {}, {}), false);
});

test('overskrifterne passer til det, der blev fundet', () => {
  assert.equal(spotsLeft({ max_players: 4, current_players: 3 }), 1);
  assert.equal(foundTitle([{ left: 1 }], 'i morgen'), 'Der mangler én spiller');
  assert.equal(foundTitle([{ left: 3 }], 'i morgen'), 'Der mangler tre spillere');
  assert.equal(foundTitle([{ left: 1 }, { left: 2 }], 'i weekenden'), 'Der er 2 kampe i weekenden');

  const weekend = dayChoices(now)[2];
  assert.equal(nothingFoundIntro(weekend, true).title, 'Ingen kamp i weekenden endnu. Skal vi lave en?');
  assert.equal(nothingFoundIntro(pickedDay('2027-01-15', now), true).title, 'Ingen kamp den 15. jan. endnu. Skal vi lave en?');
  // Vi lover ikke, at nogen får besked, når der ingen er i nærheden.
  assert.match(nothingFoundIntro(weekend, true).sub, /får besked/);
  assert.doesNotMatch(nothingFoundIntro(weekend, false).sub, /besked/);
});

test('tallet på spillere i nærheden er rigtigt', () => {
  // 0,1 breddegrad er cirka 11 km.
  const player = (km, level = 3) => ({ id: `${km}-${level}`, level, latitude: 56.15 + km / 111, longitude: 10.2 });
  assert.equal(playersOnMyLevel(aarhus, []), null);
  assert.equal(playersOnMyLevel(aarhus, [player(5, 6), player(200)]), null);
  assert.equal(playersOnMyLevel(aarhus, [player(5)]).text, '1 spiller på dit niveau bor inden for 25 km');

  const many = playersOnMyLevel(aarhus, [player(40), player(20), player(3), player(10), player(12)]);
  assert.equal(many.text, '4 spillere på dit niveau bor inden for 25 km');
  assert.deepEqual(many.faces.map((p) => p.id), ['3-3', '10-3', '12-3']);
  // Er der få tæt på, ser vi lidt længere væk, og så siger teksten det også.
  assert.equal(playersOnMyLevel(aarhus, [player(5), player(40), player(45)]).text, '3 spillere på dit niveau bor inden for 50 km');
});

test('Velkommen har ét spørgsmål og siger aldrig "ingen kamp", når kampene ikke kunne hentes', () => {
  const welcome = read('src/components/WelcomeScreen.jsx');
  assert.match(welcome, /Hvornår vil du spille din første kamp\?/);
  assert.match(welcome, /type="radio"/);
  assert.match(welcome, /setState\('failed'\)/);
  assert.match(welcome, /useCloseOnBack\(Boolean\(found\)/);
  assert.match(read('src/lib/matchCreate.js'), /if \(error\) throw error;[\s\S]*if \(joinedError\) throw joinedError;/);
});

test('en øvet spiller på en ny telefon bliver ikke spurgt om sin første kamp', () => {
  assert.equal(hasPlayed({ games_played: 0, americano_played: null }), false);
  assert.equal(hasPlayed({}), false);
  assert.equal(hasPlayed({ games_played: 12 }), true);
  assert.equal(hasPlayed({ games_played: 0, americano_played: 1 }), true);
  assert.match(read('src/dashboard/DashboardPage.jsx'), /if \(playedBefore\) \{\s*dismissWelcome\(\);/);
});

test('"Tilmeld mig" på Velkommen spørger om holdet på kampens side', () => {
  assert.match(read('src/dashboard/DashboardPage.jsx'), /buildKampe2v2DetailPath\(matchId\), \{ tilmeld: true \}/);
  const kampe = read('src/dashboard/KampeTab.jsx');
  assert.match(kampe, /location\.state\?\.tilmeld/);
  assert.match(kampe, /intro=\{location\.state\?\.intro\}/);
});

test('cookie-linjen dækker hverken "Næste" eller menuen for en ny spiller', () => {
  assert.equal(read('src/styles/opret-trin.css').match(/\.pm-trin-foot \{[^}]*--pm-cookie-bar-h/g)?.length, 2);
  assert.match(read('src/responsive.css'), /\.pm-mobile-bottom-nav \{[^}]*bottom: var\(--pm-cookie-bar-h, 0px\)/);
  assert.match(read('src/styles/kampdetalje.css'), /\.pm-kd-primary,\s*\.pm-kampe-v2-detail-page \.pm-kd-answer \{[^}]*--pm-cookie-bar-h/);
});

// "Tilmeld mig" på Hjem og i Velkommen skifter til kampen og spørger så om holdet (25. dec. 2026):
// vinduet kom op, mens siden gled ind, og viste "Ingen endnu", før spillerne var hentet.
test('"Tilmeld mig" spørger først om holdet, når kampen er på plads og spillerne er hentet', () => {
  const kampe = read('src/dashboard/KampeTab.jsx');
  assert.match(kampe, /afterSlide\(\)\.then\(\(inPlace\) => \{\s*if \(left \|\| !inPlace\) return;[\s\S]{0,120}startJoin\(askTeamFor, askTeamLevel\)/);
  const hydrate = kampe.slice(kampe.indexOf('const hydrateDetailMatch'), kampe.indexOf('void hydrateDetailMatch()'));
  const shown = hydrate.indexOf('setMatches(');
  assert.ok(shown > hydrate.indexOf(".from('match_players')"), 'spillerne hentes, før kampen vises');
  assert.doesNotMatch(hydrate.slice(shown, hydrate.indexOf('setMatchPlayers(')), /await/);
});
