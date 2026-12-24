import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { leagueRegionLabel } from '../../src/lib/appRegions.js';
import { buildOpenEvents, filterOpenEvents } from '../../src/lib/openEvents.js';

const raw = {
  tournaments: [
    { id: 't1', creator_id: 'a', name: 'Fredags-Americano', player_slots: 4, court_id: 'c1', is_public: true },
    { id: 't2', creator_id: 'b', name: 'Privat', player_slots: 8, court_name: 'Hal 2', is_public: false },
    { id: 't3', creator_id: 'b', name: 'Privat med mig', player_slots: 8, is_public: false, level_min: 5, level_max: 6 },
    { id: 't4', creator_id: 'me', name: 'Min private', player_slots: 8, is_public: false },
  ],
  participants: [
    { tournament_id: 't1', user_id: 'b', display_name: 'B', joined_at: '2' },
    { tournament_id: 't1', user_id: 'a', display_name: 'gammelt navn', joined_at: '1' },
    { tournament_id: 't3', user_id: 'me', display_name: 'Mig', joined_at: '1' },
  ],
  leagues: [{ id: 'l1', created_by: 'a', name: 'Vinterliga', max_teams: 8 }],
  teams: [
    { league_id: 'l1', player1_id: 'a', player2_id: 'me', status: 'pending' },
    { league_id: 'l1', player1_id: 'b', player2_id: 'c', status: 'ready' },
  ],
  profilesById: { a: { name: 'Anders', area: 'Nordjylland' }, b: { name: 'Bo', area: 'Fyn' } },
  courts: [{ id: 'c1', name: 'Skansen Padel' }],
};

test('private turneringer vises kun for den, der har oprettet dem, og dem der er med', () => {
  const mine = buildOpenEvents(raw, 'me');
  assert.deepEqual(mine.tournaments.map((x) => x.tournament.id), ['t1', 't3', 't4']);
  assert.deepEqual(buildOpenEvents(raw, 'fremmed').tournaments.map((x) => x.tournament.id), ['t1']);
});

test('pladser, bane og navne kommer fra de rigtige data', () => {
  const { tournaments: [t1], leagues: [l1] } = buildOpenEvents(raw, 'me');
  assert.equal(t1.left, 2);
  assert.equal(t1.joined, false);
  assert.equal(t1.courtName, 'Skansen Padel');
  // Tidligst tilmeldte først, og navnet fra profilen vinder over det gamle.
  assert.deepEqual(t1.participants.map((p) => p.display_name), ['Anders', 'Bo']);
  assert.equal(l1.regCount, 2);
  assert.equal(l1.left, 6);
});

test('er man kun spurgt som makker, er man ikke med i ligaen endnu', () => {
  assert.equal(buildOpenEvents(raw, 'me').leagues[0].joined, false);
  const ready = { ...raw, teams: raw.teams.map((t) => ({ ...t, status: 'ready' })) };
  assert.equal(buildOpenEvents(ready, 'me').leagues[0].joined, true);
  assert.equal(buildOpenEvents(raw, 'a').leagues[0].joined, true);
});

test('venner uden appen tæller med på pladserne, og den, opretteren har sat på, bliver spurgt', () => {
  const events = buildOpenEvents({
    ...raw,
    participants: [
      { tournament_id: 't1', user_id: 'a', display_name: 'Anders', joined_at: '1', is_guest: false, accepted: true },
      { tournament_id: 't1', user_id: null, display_name: 'Morten', joined_at: '2', is_guest: true, accepted: true },
      { tournament_id: 't1', user_id: 'me', display_name: 'Mig', joined_at: '3', is_guest: false, accepted: false },
    ],
  }, 'me');
  const [t1] = events.tournaments;
  assert.equal(t1.left, 1);
  assert.equal(t1.asked, true);
  assert.deepEqual(t1.participants.map((p) => [p.display_name, p.is_guest]), [['Anders', false], ['Morten', true], ['Mig', false]]);
  assert.equal(buildOpenEvents(raw, 'a').tournaments[0].asked, false);
});

test('søgning og filtre gælder også turneringer og ligaer', () => {
  const events = buildOpenEvents(raw, 'me');
  const ids = (opts) => {
    const r = filterOpenEvents(events, opts);
    return [...r.tournaments.map((x) => x.tournament.id), ...r.leagues.map((x) => x.league.id)];
  };
  assert.deepEqual(ids({}), ['t1', 't3', 't4', 'l1']);
  assert.deepEqual(ids({ searchQuery: 'skansen' }), ['t1']);
  assert.deepEqual(ids({ searchQuery: 'BO' }), ['t1']);
  assert.deepEqual(ids({ searchQuery: 'vinter' }), ['l1']);
  // Booket bane: turneringen med en bane, og ingen ligaer (de har ikke en bane).
  assert.deepEqual(ids({ listFilter: { onlyBooked: true } }), ['t1']);
  assert.deepEqual(ids({ listFilter: { facilities: ['parking'] }, courtFacilitiesById: { c1: ['parking'] } }), ['t1']);
  assert.deepEqual(ids({ listFilter: { facilities: ['parking'] }, courtFacilitiesById: {} }), []);
});

test('listen henter kun åbne turneringer fra i dag og frem', () => {
  const src = readFileSync(new URL('../../src/lib/openEventsFetch.js', import.meta.url), 'utf8');
  assert.match(src, /\.eq\('status', 'registration'\)\s*\.gte\('tournament_date', copenhagenTodayYmd\(\)\)/);
});

test('en liga viser sit eget område, og kun opretterens, når den ikke har et', () => {
  assert.equal(leagueRegionLabel({ region: 'Fyn' }, 'Nordjylland'), 'Fyn');
  assert.equal(leagueRegionLabel({ region: null }, 'Nordjylland'), 'Nordjylland');
  assert.equal(buildOpenEvents(raw, 'me').leagues[0].regionLabel, 'Nordjylland');
  const own = { ...raw, leagues: [{ ...raw.leagues[0], region: 'Fyn' }] };
  assert.equal(buildOpenEvents(own, 'me').leagues[0].regionLabel, 'Fyn');
});
