/**
 * Gæst på en kamp, områdenavne og sletning af telefonbrugere
 * (ejeren 22. dec. 2026, punkt 2, 6 og 11).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { canAddGuest, canRemoveGuest, cleanGuestName } from '../../src/lib/matchGuests.js';
import { matchNextStepNote } from '../../src/lib/matchLifecycle.js';
import { validateMatchRosterForElo } from '../../src/lib/padelResultGuards.js';
import { submitPadelMatchResult } from '../../src/lib/submitPadelMatchResult.js';
import { LEGACY_ADMIN_REGION_TO_APP, canonicalAppRegion } from '../../src/lib/appRegions.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const migrationsDir = join(root, 'supabase/migrations');
const migration = (suffix) => readFileSync(join(migrationsDir, readdirSync(migrationsDir).find((f) => f.endsWith(suffix))), 'utf8');
const guest = migration('_gaest_paa_kamp.sql');
const regions = migration('_omraader_og_slet_telefonbrugere.sql');

test('en gæst har altid et navn og aldrig en konto', () => {
  assert.match(guest, /CHECK \(NOT is_guest OR \(user_id IS NULL AND length\(btrim\(coalesce\(user_name, ''\)\)\) BETWEEN 1 AND 40\)\)/);
});

test('kun spillere på kampen kan sætte en gæst på, og i lukkede kampe kun opretteren', () => {
  const fn = guest.slice(guest.indexOf('FUNCTION public.add_match_guest'), guest.indexOf('FUNCTION public.remove_match_guest'));
  assert.match(fn, /not_in_match/);
  assert.match(fn, /match_type, 'open'\)\) = 'closed'[\s\S]*not_creator/);
  assert.match(fn, /_rpc_rate_limit_or_raise/);
  assert.match(guest, /REVOKE ALL ON FUNCTION public\.add_match_guest\(uuid, text, integer\) FROM PUBLIC, anon/);
});

test('en kamp med en gæst tæller ikke i ELO', () => {
  const fn = guest.slice(guest.indexOf('FUNCTION public.apply_elo_for_match_core'));
  assert.ok(fn.indexOf("'guest_match', true") > 0);
  assert.ok(fn.indexOf("'guest_match', true") < fn.indexOf('delta_raw'), 'gæstekampen skal afsluttes, før der regnes ELO');
});

test('en fornyet besked kan sendes på mail igen', () => {
  assert.match(guest, /notifications_reset_emailed_at/);
});

test('gamle områdenavne rettes, og nye kan ikke komme ind', () => {
  assert.match(regions, /SET area = public\.canonical_app_region\(area\)/);
  assert.match(regions, /BEFORE INSERT OR UPDATE OF area ON public\.profiles/);
  assert.match(regions, /ALTER COLUMN area DROP DEFAULT/);
  for (const [from, to] of Object.entries(LEGACY_ADMIN_REGION_TO_APP)) assert.equal(canonicalAppRegion(from), to);
});

test('brugere uden e-mail kan slettes af admin', () => {
  const fn = regions.slice(regions.indexOf('FUNCTION public.admin_delete_user'));
  assert.doesNotMatch(fn, /v_target_email IS NULL/);
  assert.match(fn, /NOT EXISTS \(SELECT 1 FROM auth\.users u WHERE u\.id = p_user_id\)/);
  assert.match(fn, /admin_verify_pin|has_admin_role/);
});

test('et bekræftet resultat kan ikke slettes af den, der tastede det', () => {
  const policy = regions.slice(regions.indexOf('CREATE POLICY "Deltagere kan afvise'));
  assert.match(policy, /confirmed IS NOT TRUE/);
});

test('match_players har kun én vej til profiles, ellers fejler admin-sidens kampliste', () => {
  const fk = migration('_gaest_added_by_fk.sql');
  assert.match(fk, /DROP CONSTRAINT IF EXISTS match_players_added_by_fkey/);
  assert.match(fk, /FOREIGN KEY \(added_by\) REFERENCES auth\.users\(id\) ON DELETE SET NULL/);
});

const G = { id: 'g1', user_id: null, user_name: 'Thomas', is_guest: true, added_by: 'a', team: 2 };
const P = (id, team) => ({ id: `r-${id}`, user_id: id, user_name: id, team });

test('hvem må sætte en gæst på og fjerne den igen', () => {
  const base = { status: 'open', joined: true, left: 1, isClosed: false, isCreator: false };
  assert.equal(canAddGuest(base), true);
  assert.equal(canAddGuest({ ...base, joined: false }), false);
  assert.equal(canAddGuest({ ...base, left: 0 }), false);
  assert.equal(canAddGuest({ ...base, status: 'in_progress' }), false);
  assert.equal(canAddGuest({ ...base, isClosed: true }), false);
  assert.equal(canAddGuest({ ...base, isClosed: true, isCreator: true }), true);
  assert.equal(canRemoveGuest({ player: G, status: 'full', currentUserId: 'a', isCreator: false }), true);
  assert.equal(canRemoveGuest({ player: G, status: 'full', currentUserId: 'b', isCreator: false }), false);
  assert.equal(canRemoveGuest({ player: G, status: 'full', currentUserId: 'b', isCreator: true }), true);
  assert.equal(canRemoveGuest({ player: G, status: 'in_progress', currentUserId: 'a', isCreator: true }), false);
  assert.equal(cleanGuestName('  Thomas   Jensen '), 'Thomas Jensen');
  assert.equal(cleanGuestName('x'.repeat(60)).length, 40);
});

test('en kamp med gæst kan få et resultat, men en kamp med tre spillere kan ikke', () => {
  assert.equal(validateMatchRosterForElo([P('a', 1), P('b', 1), P('c', 2), G]).ok, true);
  assert.equal(validateMatchRosterForElo([P('a', 1), P('b', 1), P('c', 2)]).ok, false);
  // To gæster med samme navn er ikke "samme spiller to gange".
  assert.equal(validateMatchRosterForElo([P('a', 1), P('b', 1), G, { ...G, id: 'g2' }]).ok, true);
});

const result = { completed: true, winner: 'team1', sets: [{ gamesTeam1: 6, gamesTeam2: 3 }, { gamesTeam1: 6, gamesTeam2: 4 }] };
async function submit(players) {
  const sent = [];
  const out = await submitPadelMatchResult({
    supabaseClient: { from: () => ({ insert: async () => ({ error: null }) }) },
    createNotificationsForUsersFn: async (ids, type, title, body) => { sent.push({ ids, body }); },
    matchId: 'm', players, submittedBy: 'a', submitterName: 'Anna', result,
  });
  return { out, sent };
}

test('gæster får ingen besked, og kun rigtige modstandere bliver bedt om at bekræfte', async () => {
  const one = await submit([P('a', 1), P('b', 1), P('c', 2), G]);
  assert.deepEqual(one.sent[0].ids, ['b', 'c']);
  assert.match(one.sent[0].body, /Bekræft venligst/);
  assert.equal(one.out.settledAtOnce, false);
  const two = await submit([P('a', 1), P('b', 1), G, { ...G, id: 'g2' }]);
  assert.deepEqual(two.sent[0].ids, ['b']);
  assert.doesNotMatch(two.sent[0].body, /Bekræft/);
  assert.equal(two.out.settledAtOnce, true);
});

test('den ledige plads tilbyder en gæst, og siden gentager ikke, at der mangler en', () => {
  assert.equal(matchNextStepNote({ status: 'open', joined: true, left: 1 }), '');
  assert.match(readFileSync(join(root, 'src/components/kampe/MatchCourtView.jsx'), 'utf8'), /Sæt en gæst på/);
});

test('tomme id-er fra gæster sendes ikke med i opslag efter profiler', () => {
  for (const f of ['src/lib/profileQueries.js', 'src/lib/eloHistoryUtils.js']) {
    assert.match(readFileSync(join(root, f), 'utf8'), /\(userIds \|\| \[\]\)\.filter\(\(x\) => x != null\)/);
  }
});
