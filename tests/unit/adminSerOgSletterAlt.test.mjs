/**
 * Ejeren 24. dec. 2026: admin kan se og slette alt, spillerne får besked, og Oversigt viser nye,
 * aktive og "aldrig spillet".
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ADMIN_USER_FILTERS, countAdminUsers, filterAdminUsers } from '../../src/lib/adminUserFilter.js';
import { computeAdminConsoleStats } from '../../src/lib/adminConsoleUtils.js';

const read = (rel) => readFileSync(new URL(`../../${rel}`, import.meta.url), 'utf8');
const sql = read('supabase/sql/admin_ser_og_sletter_alt.sql');
const tab = read('src/dashboard/AdminTab.jsx');
const now = Date.parse('2026-12-24T12:00:00Z');
const daysAgo = (d) => new Date(now - d * 86400000).toISOString();
const users = [
  { id: 'a', created_at: daysAgo(2), last_active_at: daysAgo(1) },
  { id: 'b', created_at: daysAgo(20), last_active_at: null },
  { id: 'c', created_at: daysAgo(90), last_active_at: daysAgo(10), is_banned: true },
  { id: 'd', created_at: null, last_active_at: 'vrøvl' },
];

test('filtrene: nye, aktive, aldrig spillet og udelukket', () => {
  const ids = (f, played = new Set(['c'])) => filterAdminUsers(users, f, played, now).map((u) => u.id).join('');
  assert.equal(ids('all'), 'abcd');
  assert.equal(ids('new'), 'ab');
  assert.equal(ids('active'), 'ac');
  assert.equal(ids('never_played'), 'abd');
  assert.equal(ids('banned'), 'c');
  assert.deepEqual(ADMIN_USER_FILTERS.map((f) => f.label), ['Alle', 'Nye', 'Aktive', 'Aldrig spillet', 'Udelukket']);
});

test('ingen får mærket "aldrig spillet", når vi ikke ved, hvem der har spillet', () => {
  assert.deepEqual(filterAdminUsers(users, 'never_played', null, now), []);
  assert.equal(countAdminUsers(users, null, now).never_played, null);
});

test('Oversigt og Brugere regner tallene ens', () => {
  const playedIds = new Set(['c']);
  const stats = computeAdminConsoleStats({ profiles: users, playedIds, nowMs: now });
  const counts = countAdminUsers(users, playedIds, now);
  assert.deepEqual(
    [stats.totalPlayers, stats.newPlayers30d, stats.newPlayers7d, stats.activePlayers30d, stats.neverPlayed, stats.bannedPlayers],
    [counts.all, counts.new, counts.new7, counts.active, counts.never_played, counts.banned],
  );
  assert.deepEqual([stats.newPlayers30d, stats.newPlayers7d, stats.neverPlayed], [2, 1, 3]);
});

test('alle funktionerne kræver admin-kode, og hjælperen kan ingen kalde', () => {
  for (const fn of ['admin_delete_match', 'admin_delete_americano', 'admin_delete_league', 'admin_list_americano', 'admin_players_who_played']) {
    const at = sql.indexOf(`FUNCTION public.${fn}(`);
    const body = sql.slice(at, sql.indexOf('$$;', at));
    assert.match(body, /public\.is_admin\(\)/, fn);
    assert.match(sql, new RegExp(`REVOKE ALL ON FUNCTION public\\.${fn}\\([^)]*\\) FROM PUBLIC, anon;`));
  }
  assert.match(sql, /_admin_deleted_notices\([^)]*\) FROM PUBLIC, anon, authenticated;/);
  // Tabellernes regler er de samme, så en admin ser ikke mere ude i appen.
  assert.doesNotMatch(sql, /(CREATE|DROP|ALTER) POLICY/);
});

test('beskeden overlever, at kampen slettes, og der sendes kun mail, når det haster', () => {
  assert.match(sql, /INSERT INTO public\.notifications \(user_id, type, title, body, entity_type, entity_id, read, emailed_at\)/);
  assert.match(sql, /CASE WHEN p_urgent THEN NULL ELSE now\(\) END/);
  const kampe = read('src/dashboard/KampeTab.jsx');
  // Databasen skriver til spillerne, både når admin og når opretteren sletter.
  assert.doesNotMatch(kampe, /"match_cancelled",/);
  assert.match(kampe, /void sendMatchNoticePushes\(data\.notices\);/);
});

test('send-push godtager kun præcis den besked, databasen lige har skrevet', () => {
  const fn = read('supabase/functions/send-push/index.ts');
  assert.match(fn, /DATABASE_WRITTEN_TYPES = new Set\(\["match_updated", \.\.\.CANCELLED_TYPES\]\)/);
  assert.match(fn, /matchId \? mine\.eq\("match_id", matchId\) : mine\.is\("match_id", null\)/);
  assert.match(fn, /\.eq\("title", title\)\s+\.eq\("body", body\)/);
});

test('admin sletter og henter gennem funktionerne og siger det, hvis intet blev slettet', () => {
  assert.doesNotMatch(tab, /from\('(americano_tournaments|leagues|matches)'\)\s*\.delete\(\)/);
  for (const rpc of ['admin_delete_match', 'admin_delete_americano', 'admin_delete_league']) assert.ok(tab.includes(`deleteAndNotify('${rpc}'`), rpc);
  assert.match(tab, /Der er ikke slettet noget/);
  assert.equal(tab.split("rpc('admin_list_americano')").length, 3);
});
