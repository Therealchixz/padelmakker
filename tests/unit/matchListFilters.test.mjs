import test from 'node:test';
import assert from 'node:assert/strict';

import { buildKampeMatchLists } from '../../src/lib/matchListFilters.js';

const matches = [
  { id: 'old-open', status: 'open', creator_id: 'other', created_at: '2026-01-01T10:00:00Z', date: '2026-01-20', time: '09:00', court_name: 'Skansen Padel', description: 'Morgenkamp', level_range: '800-1200' },
  { id: 'joined-open', status: 'open', creator_id: 'other', created_at: '2026-01-01T09:00:00Z', date: '2026-01-22', time: '18:00', court_name: 'Racket Club', description: 'Svedig kamp', level_range: '1000-1400' },
  { id: 'new-open', status: 'full', creator_id: 'me', created_at: '2026-01-02T10:00:00Z', date: '2026-01-20', time: '19:30', court_name: 'Skansen Padel', description: 'Aftenkamp', level_range: '900-1300' },
  { id: 'empty-open', status: 'open', creator_id: 'me', created_at: '2026-01-03T10:00:00Z', court_name: 'Tom bane', description: '', level_range: '' },
  { id: 'active-mine', status: 'in_progress', creator_id: 'other', created_at: '2026-01-04T10:00:00Z', court_name: 'Skansen Padel', description: '', level_range: '' },
  { id: 'active-other', status: 'in_progress', creator_id: 'other', created_at: '2026-01-05T10:00:00Z', court_name: 'Skansen Padel', description: '', level_range: '' },
  { id: 'completed-old', status: 'completed', creator_id: 'other', created_at: '2026-01-06T10:00:00Z', court_name: 'Skansen Padel', description: '', level_range: '' },
  { id: 'completed-new', status: 'completed', creator_id: 'other', created_at: '2026-01-07T10:00:00Z', court_name: 'Skansen Padel', description: '', level_range: '' },
];

const matchPlayers = {
  'old-open': [{ user_id: 'p1', user_name: 'Karl' }],
  'joined-open': [{ user_id: 'me', user_name: 'Mig' }],
  'new-open': [{ user_id: 'me', user_name: 'Mig' }, { user_id: 'p2', user_name: 'Nina' }],
  'empty-open': [],
  'active-mine': [{ user_id: 'me', user_name: 'Mig' }],
  'active-other': [{ user_id: 'other', user_name: 'Ole' }],
  'completed-old': [{ user_id: 'me', user_name: 'Mig' }],
  'completed-new': [{ user_id: 'me', user_name: 'Mig' }],
};

// Dagen før de første kampe, så testen ikke afhænger af, hvornår den køres.
const NOW = Date.parse('2026-01-19T12:00:00Z');

// Ejeren 16. dec. 2026: åbne kampe står med den tidligste først (dato og tid), ikke
// efter hvornår de blev oprettet, og ikke med ens egne kampe først.
test('buildKampeMatchLists keeps open matches with players and sorts them by date and time', () => {
  const lists = buildKampeMatchLists({
    matches,
    now: NOW,
    matchPlayers,
    joinedMatchIds: new Set(['joined-open', 'active-mine', 'completed-old', 'completed-new']),
    currentUserId: 'me',
    completedSortMs: (match) => match.id === 'completed-new' ? 200 : 100,
  });

  assert.deepEqual(lists.openMatches.map((match) => match.id), ['old-open', 'new-open', 'joined-open']);
  assert.deepEqual(lists.activeMatches.map((match) => match.id), ['active-mine', 'active-other']);
  assert.deepEqual(lists.completedMatches.map((match) => match.id), ['completed-new', 'completed-old']);
});

// Mine kampe viser både kampe, du har oprettet, og kampe du har meldt dig til (ejeren 16. dec. 2026).
test('buildKampeMatchLists: Mine kampe tager både oprettede og tilmeldte kampe', () => {
  const lists = buildKampeMatchLists({
    matches,
    now: NOW,
    matchPlayers,
    joinedMatchIds: new Set(['joined-open', 'active-mine', 'completed-old', 'completed-new']),
    isMine: true,
    currentUserId: 'me',
    completedSortMs: (match) => match.id === 'completed-new' ? 200 : 100,
  });

  assert.deepEqual(lists.openMatches.map((match) => match.id), ['new-open', 'joined-open']);
  assert.deepEqual(lists.activeMatches.map((match) => match.id), ['active-mine']);
  assert.deepEqual(lists.completedMatches.map((match) => match.id), ['completed-new', 'completed-old']);
});

test('buildKampeMatchLists searches players, court name, description and level range', () => {
  const byPlayer = buildKampeMatchLists({
    matches,
    now: NOW,
    matchPlayers,
    joinedMatchIds: new Set(),
    currentUserId: 'me',
    searchQuery: 'nina',
  });
  const byCourt = buildKampeMatchLists({
    matches,
    now: NOW,
    matchPlayers,
    joinedMatchIds: new Set(),
    currentUserId: 'me',
    searchQuery: 'racket',
  });
  const byLevel = buildKampeMatchLists({
    matches,
    now: NOW,
    matchPlayers,
    joinedMatchIds: new Set(),
    currentUserId: 'me',
    searchQuery: '800-1200',
  });

  assert.deepEqual(byPlayer.openMatches.map((match) => match.id), ['new-open']);
  assert.deepEqual(byCourt.openMatches.map((match) => match.id), ['joined-open']);
  assert.deepEqual(byLevel.openMatches.map((match) => match.id), ['old-open']);
});

test('compareMatchWhen: kampe uden dato står sidst, ellers dato og tid', async () => {
  const { compareMatchWhen } = await import('../../src/lib/matchListFilters.js');
  const list = [
    { id: 'c', date: null },
    { id: 'b', date: '2026-12-18', time: '10:00' },
    { id: 'a', date: '2026-12-17', time: '19:00:00' },
    { id: 'd', date: '2026-12-18', time: '08:30' },
  ];
  assert.deepEqual([...list].sort(compareMatchWhen).map((m) => m.id), ['a', 'd', 'b', 'c']);
});

// Ejeren 22. dec. 2026: man skal ikke kunne se (og trykke på) en kamp, der er spillet.
test('en kamp, hvor tiden er gået, står ikke under Find kamp, men stadig under Mine kampe', () => {
  const afterFirstDay = Date.parse('2026-01-21T12:00:00Z');
  const args = { matches, matchPlayers, now: afterFirstDay, joinedMatchIds: new Set(['joined-open']), currentUserId: 'me' };
  assert.deepEqual(buildKampeMatchLists(args).openMatches.map((m) => m.id), ['joined-open']);
  assert.deepEqual(buildKampeMatchLists({ ...args, isMine: true }).openMatches.map((m) => m.id), ['new-open', 'joined-open']);
});
