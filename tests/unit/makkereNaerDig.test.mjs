import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fitsMatchLevel, nearbyPlayerLine, NEARBY_MAX_KM, pickNearbyPlayers } from '../../src/lib/nearbyPlayers.js';
import { levelToElo } from '../../src/lib/padelLevelUtils.js';
import { isPushNudgeSnoozed, PUSH_NUDGE_SNOOZE_MS, pushNudgeMode, snoozePushNudge } from '../../src/lib/pushNudge.js';
import { chatStarters } from '../../src/lib/chatStarters.js';

const src = (p) => readFile(new URL(`../../${p}`, import.meta.url), 'utf8');

const mig = { id: 'mig', level: 3, latitude: 55.676, longitude: 12.568, area: 'Hovedstaden', elo_rating: 1000 };
const spiller = (id, over = {}) => ({
  id, full_name: `Spiller ${id}`, level: 3, latitude: 55.68, longitude: 12.57, area: 'Hovedstaden', elo_rating: 1000, games_played: 0, ...over,
});
const ids = (list) => list.map((p) => p.id);

test('makkere nær dig: aldrig dig selv, dem der er med, eller nogen langt væk', () => {
  const langtVaek = spiller('aarhus', { latitude: 56.156, longitude: 10.21, area: 'Midtjylland' });
  const list = [mig, spiller('a'), spiller('b'), langtVaek, spiller('c')];
  assert.ok(NEARBY_MAX_KM < 150);
  assert.deepEqual(ids(pickNearbyPlayers(mig, list, { limit: 10, excludeIds: ['b'] })).sort(), ['a', 'c']);
  assert.equal(pickNearbyPlayers(mig, list, { limit: 2 }).length, 2);
  assert.deepEqual(pickNearbyPlayers(mig, [], {}), []);
  assert.deepEqual(pickNearbyPlayers(mig, null), []);
});

test('makkere nær dig: uden kendt afstand kun fra samme landsdel', () => {
  const uden = { latitude: null, longitude: null };
  const list = [spiller('her', uden), spiller('fyn', { ...uden, area: 'Fyn' }), spiller('ukendt', { ...uden, area: null })];
  assert.deepEqual(ids(pickNearbyPlayers(mig, list, { limit: 10 })), ['her']);
  assert.deepEqual(pickNearbyPlayers({ id: 'mig', level: 3 }, list, { limit: 10 }), []);
});

test('makkere nær dig: dit niveau først, og ingen står der to gange', () => {
  const list = [spiller('hoej', { level: 5.5, elo_rating: 1400 }), spiller('samme'), spiller('lidt', { level: 3.3 })];
  const out = ids(pickNearbyPlayers(mig, list, { limit: 10 }));
  assert.equal(new Set(out).size, out.length);
  assert.equal(out.at(-1), 'hoej');
});

test('invitationer: kun spillere, der må være med på kampens niveau', () => {
  const [lo, hi] = [levelToElo(2.5), levelToElo(3.5)];
  assert.equal(fitsMatchLevel(spiller('x', { level: 3 }), lo, hi), true);
  assert.equal(fitsMatchLevel(spiller('x', { level: 5 }), lo, hi), false);
  assert.equal(fitsMatchLevel(spiller('x', { level: 5 }), null, null), true);
  const out = pickNearbyPlayers(mig, [spiller('ok'), spiller('for-god', { level: 5 })], { limit: 5, eloMin: lo, eloMax: hi });
  assert.deepEqual(ids(out), ['ok']);
});

test('linjen under navnet: niveau og afstand, ellers byen', () => {
  assert.match(nearbyPlayerLine(mig, spiller('a')), /^Niveau 3,0 · \d+\u00a0(m|km)$/);
  assert.equal(nearbyPlayerLine(mig, { level: 2.5, city: 'Odense' }), 'Niveau 2,5 · Odense');
  assert.equal(nearbyPlayerLine(mig, {}), '');
});

test('beskeder på telefonen: spørger kun, når det kan lade sig gøre', () => {
  const kan = { supported: true, permission: 'default', subscribed: false, blocked: false, iosNeedsHomeScreen: false, snoozed: false };
  assert.equal(pushNudgeMode(kan), 'enable');
  assert.equal(pushNudgeMode({ ...kan, subscribed: true }), null);
  assert.equal(pushNudgeMode({ ...kan, permission: 'denied' }), null);
  assert.equal(pushNudgeMode({ ...kan, blocked: true }), null);
  assert.equal(pushNudgeMode({ ...kan, supported: false }), null);
  assert.equal(pushNudgeMode({ ...kan, supported: false, iosNeedsHomeScreen: true }), 'install');
  assert.equal(pushNudgeMode({ ...kan, iosNeedsHomeScreen: true, snoozed: true }), null);
});

test('"Ikke nu" gælder i tre uger', () => {
  const lager = new Map();
  globalThis.localStorage = { getItem: (k) => lager.get(k) ?? null, setItem: (k, v) => lager.set(k, v) };
  try {
    assert.equal(isPushNudgeSnoozed(1000), false);
    snoozePushNudge(1000);
    assert.equal(isPushNudgeSnoozed(1000 + PUSH_NUDGE_SNOOZE_MS - 1), true);
    assert.equal(isPushNudgeSnoozed(1000 + PUSH_NUDGE_SNOOZE_MS), false);
  } finally {
    delete globalThis.localStorage;
  }
});

test('forslag til den første besked bruger fornavnet og sendes ikke af sig selv', async () => {
  assert.match(chatStarters({ full_name: 'Anna Berg' })[0], /^Hej Anna! /);
  assert.match(chatStarters(null)[0], /^Hej! /);
  assert.match(await src('src/dashboard/BeskedTab.jsx'), /onClick=\{\(\) => handleInputChange\(text\)\}/);
});

test('Hjem venter, til delene er klar, og gentager ikke de åbne kampe i aktiviteten', async () => {
  const s = await src('src/dashboard/HomeTab.jsx');
  assert.match(s, /if \(!homeReady && !feedLoading && !upcomingLoading\) setHomeReady\(true\);/);
  assert.match(s, /!\(r\.type === 'open_match' && shown\.has\(String\(r\.matchId\)\)\)/);
  assert.match(s, /const homeUpcoming = nothingPlanned \|\| upcomingFailed \? null :/);
});

test('kampsiden: en ledig plads er en vej ind, og hovedknappen er altid synlig', async () => {
  assert.match(await src('src/components/kampe/MatchCourtView.jsx'), /const canJoinHere = !readOnly && !joined && Boolean\(onJoin\);/);
  assert.match(await src('src/dashboard/KampeTab.jsx'), /onJoin=\{\s*detailCanJoin \?/);
  assert.match(await src('src/dashboard/KampeTab.jsx'), /!detailBundle\.cardState\.isClosed && !detailBundle\.cardState\.joined && detailBundle\.cardState\.left > 0;/);
  assert.match(await src('src/styles/kampdetalje.css'), /\.pm-kampe-v2-detail-page \.pm-kd-primary,\s*\.pm-kampe-v2-detail-page \.pm-kd-answer \{\s*position: sticky;/);
});

test('"Slå til" hænger ikke, hvis telefonens besked-del ikke er startet', async () => {
  const s = await src('src/lib/pushNotifications.js');
  assert.match(s, /withTimeout\(navigator\.serviceWorker\.ready, 15000\)/);
});
