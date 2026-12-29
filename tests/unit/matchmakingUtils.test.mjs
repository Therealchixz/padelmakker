import test from 'node:test';
import assert from 'node:assert/strict';

import {
  scoreCandidate,
  getMatchSuggestions,
  getMatchSuggestionsWithMeta,
  matchReason,
  rankMakkerSearchResults,
  distanceKmBetweenProfiles,
} from '../../src/lib/matchmakingUtils.js';

const ACTIVE = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

function profile(overrides = {}) {
  return {
    id: 'me',
    elo_rating: 1000,
    games_played: 30,
    games_won: 15,
    last_active_at: ACTIVE,
    available_days: ['mandag', 'onsdag'],
    intent_now: 'traening',
    court_side: 'venstre',
    area: 'Hovedstaden',
    level: 5,
    ...overrides,
  };
}

test('past-matches boost lifts a familiar partner above an equally skilled stranger', () => {
  const me = profile({ id: 'me' });
  const stranger = profile({ id: 'stranger' });
  const familiar = profile({ id: 'familiar' });

  const strangerScore = scoreCandidate(me, stranger).total;
  const familiarScore = scoreCandidate(me, familiar, {
    pastMatchesByUserId: {
      familiar: { asTeammate: 4, winsAsTeammate: 3, asOpponent: 4, winsAgainst: 2 },
    },
  }).total;

  assert.ok(familiarScore > strangerScore, `familiar (${familiarScore}) should beat stranger (${strangerScore})`);
});

test('past-matches boost requires at least 2 shared matches to count chemistry', () => {
  const me = profile({ id: 'me' });
  const single = profile({ id: 'single' });
  const result = scoreCandidate(me, single, {
    pastMatchesByUserId: { single: { asTeammate: 1, winsAsTeammate: 1, asOpponent: 0, winsAgainst: 0 } },
  });
  assert.ok((result.breakdown.pastMatchesBoost || 0) <= 0.04, 'tiny boost only from familiarity factor');
});

test('favorite gets a clear boost over equally rated non-favorite', () => {
  /* Tighter baseline profile so the boost has room before hitting the 100 cap. */
  const meSmall = profile({ id: 'me', area: 'Sjælland', intent_now: 'hygge' });
  const favSmall = profile({ id: 'fav', area: 'Fyn', intent_now: 'konkurrence' });
  const otherSmall = profile({ id: 'other', area: 'Fyn', intent_now: 'konkurrence' });

  const baseline = scoreCandidate(meSmall, otherSmall).total;
  const boosted = scoreCandidate(meSmall, favSmall, { favoriteIds: new Set(['fav']) }).total;

  assert.ok(boosted - baseline >= 10, `favorite should outrank non-favorite (got ${boosted} vs ${baseline})`);
});

test('win-rate context lifts an underrated player and lowers an overrated one', () => {
  const me = profile({ id: 'me', elo_rating: 1000, games_played: 30, games_won: 15 });
  const underrated = profile({ id: 'u', elo_rating: 950, games_played: 30, games_won: 22 });
  const overrated = profile({ id: 'o', elo_rating: 1050, games_played: 30, games_won: 8 });

  const u = scoreCandidate(me, underrated);
  const o = scoreCandidate(me, overrated);
  /* En underrated 950-spiller (73% sejre) skal læse som ca. 1000-spiller — bedre skill-match end raw ELO antyder */
  assert.ok(u.breakdown.skill > o.breakdown.skill, `underrated skill ${u.breakdown.skill.toFixed(2)} > overrated ${o.breakdown.skill.toFixed(2)}`);
});

test('cold-start uses signup level when player has fewer than 5 games', () => {
  const me = profile({ id: 'me', games_played: 30, level: 5, elo_rating: 1000 });
  /* En ny spiller (0 kampe, level 9) skal læse som ca. 1156 ELO, ikke 1000 */
  const newbie = profile({ id: 'n', games_played: 0, games_won: 0, level: 9, elo_rating: 1000 });
  const veteran = profile({ id: 'v', games_played: 30, games_won: 15, level: 9, elo_rating: 1000 });

  const newbieResult = scoreCandidate(me, newbie);
  const veteranResult = scoreCandidate(me, veteran);
  /* For me (ELO 1000) skal newbie (efter cold-start) virke længere væk end veteran (rå ELO 1000) */
  assert.ok(newbieResult.breakdown.skill < veteranResult.breakdown.skill, 'cold-start newbie level=9 gets distance from me=1000');
});

test('fallback scores for empty profiles do not exceed the new floor', () => {
  const me = profile({ id: 'me', available_days: [], intent_now: null, court_side: null, area: null });
  const them = profile({ id: 'them', available_days: [], intent_now: null, court_side: null, area: null });
  const result = scoreCandidate(me, them);
  /* Empty profiles should not rank as high as fully-filled ones */
  assert.ok(result.breakdown.time <= 0.4, `time fallback tightened: ${result.breakdown.time}`);
  assert.ok(result.breakdown.intent <= 0.45, `intent fallback tightened: ${result.breakdown.intent}`);
  assert.ok(result.breakdown.geo <= 0.3, `geo fallback tightened: ${result.breakdown.geo}`);
});

test('matchReason mentions favoriter and past-history when relevant', () => {
  const me = profile({ id: 'me' });
  const fav = profile({ id: 'fav' });
  const result = scoreCandidate(me, fav, {
    favoriteIds: new Set(['fav']),
    pastMatchesByUserId: { fav: { asTeammate: 5, winsAsTeammate: 4, asOpponent: 5, winsAgainst: 2 } },
  });
  const reason = matchReason(result.breakdown, fav);
  assert.ok(reason.includes('Favorit'), `expected "Favorit" in ${reason}`);
  assert.ok(reason.includes('Spillet sammen'), `expected past-matches mention in ${reason}`);
});

test('preferred_partner_level "stronger" boosts total score for higher-rated partners', () => {
  const me = profile({ id: 'me', elo_rating: 1000, preferred_partner_level: 'stronger' });
  const sameLevel = profile({ id: 'same', elo_rating: 1000 });
  const stronger  = profile({ id: 'stronger', elo_rating: 1100 });

  const sameResult = scoreCandidate(me, sameLevel);
  const strongerResult = scoreCandidate(me, stronger);

  assert.ok(strongerResult.total > sameResult.total,
    `stronger (${strongerResult.total}) > same (${sameResult.total})`);
  assert.ok(strongerResult.breakdown.partnerPreferenceBoost > 0,
    'preference boost should activate');
});

test('preferred_partner_level "weaker" boosts total score for lower-rated partners', () => {
  const me = profile({ id: 'me', elo_rating: 1000, preferred_partner_level: 'weaker' });
  const sameLevel = profile({ id: 'same', elo_rating: 1000 });
  const weaker = profile({ id: 'weaker', elo_rating: 900 });

  const sameResult = scoreCandidate(me, sameLevel);
  const weakerResult = scoreCandidate(me, weaker);

  assert.ok(weakerResult.total > sameResult.total,
    `weaker (${weakerResult.total}) > same (${sameResult.total})`);
});

test('preferred_partner_level "wide" gives high skill score across a wider band', () => {
  const meDefault = profile({ id: 'me', elo_rating: 1000 });
  const meWide = profile({ id: 'me', elo_rating: 1000, preferred_partner_level: 'wide' });
  const farPlayer = profile({ id: 'far', elo_rating: 1250 });

  const defaultResult = scoreCandidate(meDefault, farPlayer);
  const wideResult = scoreCandidate(meWide, farPlayer);

  assert.ok(wideResult.breakdown.skill > defaultResult.breakdown.skill,
    `wide (${wideResult.breakdown.skill.toFixed(2)}) > default (${defaultResult.breakdown.skill.toFixed(2)})`);
});

test('getMatchSuggestions ranks favorites and familiar partners above strangers', () => {
  const me = profile({ id: 'me' });
  const candidates = [
    profile({ id: 'stranger', elo_rating: 1010 }),
    profile({ id: 'fav', elo_rating: 1000 }),
    profile({ id: 'familiar', elo_rating: 1020 }),
  ];
  const result = getMatchSuggestions(me, candidates, {
    favoriteIds: new Set(['fav']),
    pastMatchesByUserId: {
      familiar: { asTeammate: 5, winsAsTeammate: 3, asOpponent: 4, winsAgainst: 2 },
    },
  });
  const ids = result.map((r) => r.profile.id);
  assert.ok(ids.indexOf('fav') < ids.indexOf('stranger'), `fav (${ids.indexOf('fav')}) should rank before stranger (${ids.indexOf('stranger')})`);
  assert.ok(ids.indexOf('familiar') < ids.indexOf('stranger'), 'familiar should rank before stranger');
});

test('getMatchSuggestions prioritizes same region first, then fills with others', () => {
  const me = profile({ id: 'me', area: 'Nordjylland', elo_rating: 1000 });
  // Better ELO/time match on Sjælland should still rank *after* a weaker Nordjylland match.
  const localWeaker = profile({
    id: 'local',
    area: 'Region Nordjylland', // legacy → canonical Nordjylland
    elo_rating: 1120,
    available_days: ['mandag'], // overlap so hard filter passes
    intent_now: 'hygge',
    court_side: 'begge',
  });
  const remoteBetter = profile({
    id: 'remote',
    area: 'Sjælland',
    elo_rating: 1000,
    available_days: ['mandag', 'onsdag'],
    intent_now: 'traening',
    court_side: 'hojre',
  });
  const otherLocal = profile({
    id: 'local2',
    area: 'Nordjylland',
    elo_rating: 1010,
    available_days: ['mandag', 'onsdag'],
    intent_now: 'traening',
    court_side: 'hojre',
  });

  const result = getMatchSuggestions(me, [remoteBetter, localWeaker, otherLocal], { limit: 10 });
  const ids = result.map((r) => r.profile.id);

  assert.equal(result.length, 3, 'list is not emptied when locals exist');
  assert.ok(ids.indexOf('local') < ids.indexOf('remote'), 'local before remote');
  assert.ok(ids.indexOf('local2') < ids.indexOf('remote'), 'other local before remote');
  assert.ok(result.find((r) => r.profile.id === 'local')?.sameRegion);
  assert.equal(result.find((r) => r.profile.id === 'remote')?.sameRegion, false);
});

test('getMatchSuggestions still shows remote players when no locals match', () => {
  const me = profile({ id: 'me', area: 'Nordjylland' });
  const remote = profile({ id: 'remote', area: 'Sjælland', elo_rating: 1000 });
  const result = getMatchSuggestions(me, [remote], { limit: 5 });
  assert.equal(result.length, 1);
  assert.equal(result[0].profile.id, 'remote');
});

test('getMatchSuggestions excludes far players when both have coordinates', () => {
  // Nørresundby ≈ 57.08, 9.93 — Aarhus ≈ 56.16, 10.17 (~110+ km)
  const me = profile({
    id: 'me',
    area: 'Nordjylland',
    latitude: 57.081,
    longitude: 9.928,
  });
  const local = profile({
    id: 'local',
    area: 'Nordjylland',
    latitude: 57.049,
    longitude: 9.919,
    elo_rating: 1020,
  });
  const aarhus = profile({
    id: 'aarhus',
    area: 'Østjylland',
    latitude: 56.157,
    longitude: 10.173,
    elo_rating: 1000,
    available_days: ['mandag', 'onsdag'],
    intent_now: 'traening',
    court_side: 'hojre',
  });
  const holstebro = profile({
    id: 'holstebro',
    area: 'Vestjylland',
    latitude: 56.348,
    longitude: 8.585,
    elo_rating: 1000,
    available_days: ['mandag', 'onsdag'],
    intent_now: 'traening',
    court_side: 'hojre',
  });

  const local2 = profile({ id: 'local2', area: 'Nordjylland', latitude: 57.02, longitude: 9.9, elo_rating: 1010 });
  const local3 = profile({ id: 'local3', area: 'Nordjylland', latitude: 57.11, longitude: 10.02, elo_rating: 990 });

  const result = getMatchSuggestions(me, [aarhus, holstebro, local, local2, local3], { limit: 10 });
  const ids = result.map((r) => r.profile.id);
  assert.ok(ids.includes('local'), 'local nearby should remain');
  assert.ok(!ids.includes('aarhus'), 'Aarhus should be filtered by distance');
  assert.ok(!ids.includes('holstebro'), 'Holstebro should be filtered by distance');
});

test('radius udvides frem for tom liste, men lokale ligger stadig først', () => {
  const me = profile({ id: 'me', area: 'Nordjylland', latitude: 57.081, longitude: 9.928 });
  const local = profile({ id: 'local', area: 'Nordjylland', latitude: 57.049, longitude: 9.919, elo_rating: 1020 });
  const aarhus = profile({
    id: 'aarhus',
    area: 'Østjylland',
    latitude: 56.157,
    longitude: 10.173,
    elo_rating: 1000,
  });

  const { suggestions, relaxed, preferredRadiusKm, appliedRadiusKm } =
    getMatchSuggestionsWithMeta(me, [aarhus, local], { limit: 10 });
  const ids = suggestions.map((s) => s.profile.id);

  assert.ok(relaxed, 'kun én lokal → radius skal udvides');
  assert.ok(appliedRadiusKm > preferredRadiusKm);
  assert.deepEqual(ids, ['local', 'aarhus'], 'lokal først, fjern kandidat bagefter');
  assert.equal(suggestions[0].beyondPreferredRadius, false);
  assert.equal(suggestions[1].beyondPreferredRadius, true);
});

test('tom lokal radius giver stadig forslag i stedet for ingenting', () => {
  const me = profile({ id: 'me', area: 'Nordjylland', latitude: 57.081, longitude: 9.928 });
  const holstebro = profile({
    id: 'holstebro',
    area: 'Vestjylland',
    latitude: 56.348,
    longitude: 8.585,
    elo_rating: 1000,
  });

  const result = getMatchSuggestions(me, [holstebro], { limit: 5 });
  assert.equal(result.length, 1, 'hellere ét fjernt forslag end en tom skærm');
  assert.equal(result[0].profile.id, 'holstebro');
  assert.ok(result[0].beyondPreferredRadius);
  // Afstanden står på linjen i forvejen og nævnes ikke igen.
  assert.doesNotMatch(matchReason(result[0].breakdown, holstebro), /km|Tæt på/);
});

test('eksplicit maxDistanceKm blødes ikke op', () => {
  const me = profile({ id: 'me', area: 'Nordjylland', latitude: 57.081, longitude: 9.928 });
  const holstebro = profile({
    id: 'holstebro',
    area: 'Vestjylland',
    latitude: 56.348,
    longitude: 8.585,
    elo_rating: 1000,
  });

  const result = getMatchSuggestions(me, [holstebro], { limit: 5, maxDistanceKm: 60 });
  assert.equal(result.length, 0, 'kalderens egen radius skal respekteres');
});

test('nearby candidate ranks above same-region but farther candidate', () => {
  const me = profile({
    id: 'me',
    area: 'Nordjylland',
    latitude: 57.081,
    longitude: 9.928,
    elo_rating: 1000,
  });
  const nearby = profile({
    id: 'nearby',
    area: 'Nordjylland',
    latitude: 57.05,
    longitude: 9.92,
    elo_rating: 1050,
  });
  const farther = profile({
    id: 'farther',
    area: 'Nordjylland',
    latitude: 57.45,
    longitude: 10.05, // ~45 km nordpå
    elo_rating: 1000,
    available_days: ['mandag', 'onsdag'],
    intent_now: 'traening',
    court_side: 'hojre',
  });

  const result = getMatchSuggestions(me, [farther, nearby], { limit: 5 });
  assert.equal(result[0].profile.id, 'nearby');
  assert.ok((result[0].distanceBand ?? 9) < (result[1].distanceBand ?? 9));
});

test('rankMakkerSearchResults keeps far players and still ranks locals first', () => {
  const me = profile({
    id: 'me',
    area: 'Nordjylland',
    latitude: 57.081,
    longitude: 9.928,
  });
  const local = profile({
    id: 'local',
    area: 'Nordjylland',
    latitude: 57.049,
    longitude: 9.919,
    elo_rating: 1020,
  });
  const local2 = profile({ id: 'local2', area: 'Nordjylland', latitude: 57.02, longitude: 9.9, elo_rating: 1010 });
  const local3 = profile({ id: 'local3', area: 'Nordjylland', latitude: 57.11, longitude: 10.02, elo_rating: 990 });
  const aarhus = profile({
    id: 'aarhus',
    area: 'Østjylland',
    latitude: 56.157,
    longitude: 10.173,
    elo_rating: 1000,
    available_days: ['mandag', 'onsdag'],
    intent_now: 'traening',
    court_side: 'hojre',
  });
  const banned = profile({ id: 'banned', is_banned: true, latitude: 57.05, longitude: 9.92 });

  const suggestions = getMatchSuggestions(me, [aarhus, local, local2, local3], { limit: 10 });
  assert.ok(!suggestions.some((s) => s.profile.id === 'aarhus'), 'forslag skjuler Aarhus når der er nok lokale');

  const ranked = rankMakkerSearchResults(me, [aarhus, local, local2, local3, banned, me]);
  const ids = ranked.map((r) => r.profile.id);
  assert.ok(ids.includes('aarhus'), 'søgning vises Aarhus længere nede i stedet for at skjule');
  assert.ok(!ids.includes('banned'), 'banned spillere vises ikke');
  assert.ok(!ids.includes('me'), 'egen profil vises ikke');
  assert.ok(ids.indexOf('local') < ids.indexOf('aarhus'), 'lokal før Aarhus');
  assert.ok(ids.indexOf('local2') < ids.indexOf('aarhus'));
  assert.equal(ranked.find((r) => r.profile.id === 'aarhus')?.distanceBand > 0, true);
});

test('matchReason: højst to korte grunde, der kan være på linjen', () => {
  const alt = { favoriteBoost: 1, pastMatchesBoost: 1, time: 1, courtSide: 1, intent: 1, inviteAcceptanceAdjustment: 1, activity: 1 };
  assert.equal(matchReason(alt, {}), 'Favorit · Spillet sammen');
  assert.equal(matchReason({ favoriteBoost: 1, time: 1 }, {}), 'Favorit · Samme spilledage');
  assert.equal(matchReason({ time: 1, courtSide: 1 }, {}), 'Samme spilledage');
  assert.equal(matchReason({ skill: 1, geo: 1 }, { level: 3 }), '');
  assert.equal(matchReason(null, null), '');
});

test('missing profile coords are not treated as 6400 km away', () => {
  const me = profile({
    id: 'me',
    area: 'Nordjylland',
    latitude: 57.065,
    longitude: 9.934,
  });
  const lone = profile({
    id: 'lone',
    area: 'Region Nordjylland',
    city: null,
    latitude: null,
    longitude: null,
  });

  assert.equal(distanceKmBetweenProfiles(me, lone), null);

  const scored = scoreCandidate(me, lone);
  assert.ok(scored.breakdown.geo > 0, 'samme region tæller stadig med');
});
