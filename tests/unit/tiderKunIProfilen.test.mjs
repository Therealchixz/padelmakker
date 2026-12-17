/**
 * Ejeren 16. dec. 2026: "Hvornår kan du spille?" spørges kun i profilen. Makker- og
 * kampfiltret bruger profilens svar, og databasen får de samme tider og dage.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  resolveSharedAvailability,
  buildSharedAvailabilityPatch,
  sharedAvailabilityLabel,
  slotsForFilter,
} from '../../src/lib/sharedAvailability.js';

const src = (p) => readFile(new URL(`../../${p}`, import.meta.url), 'utf8');

test('profilens svar vinder; uden svar bruges et tidligere filtervalg', () => {
  assert.deepEqual(
    resolveSharedAvailability({
      availability: ['Aftener'], available_days: ['sat'],
      makker_search_prefs: { availability: ['Morgener'], days: ['mon'] },
    }),
    { availability: ['Aftener'], days: ['sat'] },
  );
  assert.deepEqual(
    resolveSharedAvailability({
      availability: [], available_days: [],
      makker_search_prefs: { availability: ['Weekender'], days: ['sat', 'sun'] },
      match_search_prefs: { availability: ['Morgener'], days: ['mon'] },
    }),
    { availability: ['Weekender'], days: ['sat', 'sun'] },
  );
  assert.deepEqual(
    resolveSharedAvailability({ match_search_prefs: '{"availability":["Aftener"],"days":["fri"]}' }),
    { availability: ['Aftener'], days: ['fri'] },
  );
});

test('patchen gør profil og begge filtre ens, og opretter ikke filtre', () => {
  const user = {
    availability: ['Aftener', 'Weekender'],
    available_days: ['fri', 'sat'],
    makker_search_prefs: { region: 'Region Nordjylland', availability: ['Morgener'], days: ['mon'], notify: true },
    match_search_prefs: null,
  };
  const patch = buildSharedAvailabilityPatch(user);
  assert.deepEqual(Object.keys(patch), ['makker_search_prefs']);
  assert.deepEqual(patch.makker_search_prefs, {
    region: 'Region Nordjylland', notify: true, availability: ['Aftener', 'Weekender'], days: ['fri', 'sat'],
  });
  // Allerede ens: ingen ændring.
  assert.equal(buildSharedAvailabilityPatch({ ...user, ...patch }), null);
});

test('"Fleksibel" betyder alle tider i filtrene', () => {
  assert.deepEqual(slotsForFilter(['Flexibel']), []);
  assert.deepEqual(slotsForFilter(['Aftener', 'Flexibel']), []);
  const patch = buildSharedAvailabilityPatch({
    availability: ['Flexibel'], available_days: [],
    makker_search_prefs: { availability: ['Aftener'], days: [] },
  });
  assert.deepEqual(patch.makker_search_prefs.availability, []);
  // Allerede "alle tider": ingen ændring.
  assert.equal(buildSharedAvailabilityPatch({ availability: ['Flexibel'], makker_search_prefs: { availability: [] } }), null);
});

test('et bevidst tomt svar i profilen gælder også filtrene', () => {
  const patch = buildSharedAvailabilityPatch(
    { availability: ['Aftener'], available_days: ['sat'], makker_search_prefs: { availability: ['Aftener'], days: ['sat'] } },
    { availability: [], days: [] },
  );
  assert.deepEqual(patch.makker_search_prefs, { availability: [], days: [] });
});

test('teksten i makkerfiltret', () => {
  assert.equal(sharedAvailabilityLabel({ availability: ['Aftener', 'Weekender'], available_days: ['sat', 'sun'] }), 'Aftener, Weekender · Lør, Søn');
  assert.equal(sharedAvailabilityLabel({}), 'Alle tider · alle dage');
});

test('filtrene spørger ikke selv; profilen gemmer tiderne i filtrene; appen gør gamle profiler ens', async () => {
  const makker = await src('src/dashboard/MakkerSearchFilterPage.jsx');
  assert.match(makker, /\{sharedAvailabilityLabel\(user\)\}/);
  assert.match(makker, /Samme svar som i din profil\./);
  assert.match(makker, /navigate\('\/dashboard\/profil', \{ state: \{ edit: true \} \}\)/);
  assert.doesNotMatch(makker, /toggleAvailability|toggleDay/);
  const kamp = await src('src/dashboard/MatchSearchFilterPage.jsx');
  assert.doesNotMatch(kamp, /Hvornår søger du kamp|Ugedage|toggleAvailability|toggleDay/);
  assert.match(kamp, /availability: slotsForFilter\(shared\.availability\), days: shared\.days/);
  const profil = await src('src/dashboard/ProfilTab.jsx');
  assert.match(profil, /const filterTimes = buildSharedAvailabilityPatch\(user, \{/);
  assert.match(profil, /Bruges også, når vi finder makkere til dig\./);
  const dash = await src('src/dashboard/DashboardPage.jsx');
  assert.match(dash, /const patch = buildSharedAvailabilityPatch\(user\);/);
  assert.match(dash, /sharedTimesSyncedRef\.current = true;/);
});

test('Kampfilter: "kampe" i stedet for "spillere", og ingen tale om at være synlig', async () => {
  const { notifyReachLabel } = await import('../../src/lib/appRegions.js');
  assert.equal(notifyReachLabel('Nordjylland', { area: 'Nordjylland' }, 'kampe'), 'Besked om kampe i Nordjylland');
  const { describeMatchFilter } = await import('../../src/lib/matchSearchFilterCore.js');
  const d = describeMatchFilter({ region: 'Region Nordjylland', notify: true, feedVisible: true }, { level: 4.2 });
  assert.equal(d.detail, 'Du får besked om nye kampe.');
  assert.doesNotMatch(d.summary, /dag|tidsrum/);
  const kamp = await src('src/dashboard/MatchSearchFilterPage.jsx');
  assert.match(kamp, /notifyReachLabel\(prefs\.region \|\| resolveFilterRegion\(prefs, user\), user, 'kampe'\)/);
  const makker = await src('src/dashboard/MakkerSearchFilterPage.jsx');
  assert.doesNotMatch(makker, /Intet valgt = alle dage og tider/);
});
