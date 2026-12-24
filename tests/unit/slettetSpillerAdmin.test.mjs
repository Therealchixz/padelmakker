/**
 * Ejeren 24. dec. 2026: spillede kampe bliver også stående, når admin sletter en spiller, og
 * kommende kampe, en anden har oprettet, får en ledig plads i stedet for at blive slettet.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (rel) => readFileSync(new URL(`../../${rel}`, import.meta.url), 'utf8');
const sql = read('supabase/sql/slettet_spiller_admin_og_ledig_plads.sql');
const part = (from, to) => sql.slice(sql.indexOf(from), to ? sql.indexOf(to, sql.indexOf(from)) : undefined);
const shared = part('FUNCTION public._remove_player_keep_played', '-- --- 2.');
const self = part('FUNCTION public.delete_my_account', '-- --- 3.');
const admin = part('FUNCTION public.admin_delete_user');

test('"Slet konto" og admins "Slet spiller" bruger den samme funktion', () => {
  assert.match(self, /v_done := public\._remove_player_keep_played\(v_uid\);/);
  assert.match(admin, /v_done := public\._remove_player_keep_played\(p_user_id\);/);
  for (const body of [self, admin]) assert.doesNotMatch(body, /DELETE FROM public\.(matches|match_players|americano)/);
  // Ingen andre må kalde den: den spørger ikke, hvem man er.
  assert.match(sql, /REVOKE ALL ON FUNCTION public\._remove_player_keep_played\(uuid\) FROM PUBLIC, anon, authenticated;/);
  assert.doesNotMatch(sql, /GRANT [^;]*_remove_player_keep_played/);
});

test('spillet = bliver stående, andres kommende kamp = ledig plads, resten slettes', () => {
  assert.match(shared, /WHEN m\.status = 'completed' THEN 'keep'/);
  assert.match(shared, /WHEN m\.status IN \('open', 'full'\) AND m\.creator_id IS DISTINCT FROM p_user_id THEN 'free'/);
  assert.match(shared, /ELSE 'drop'/);
  assert.match(shared, /DELETE FROM public\.matches WHERE id = ANY \(v_mids\);/);
  // Som leave_match: egne gæster går med ud, og en kamp uden spillere bliver ikke stående åben.
  assert.match(shared, /user_id = p_user_id OR \(is_guest AND added_by = p_user_id\)/);
  assert.match(shared, /IF v_real = 0 THEN\s+UPDATE public\.matches SET status = 'cancelled'/);
  assert.match(shared, /_notify_match_waitlist\(v_match\.id, v_match\.when_text\)/);
});

test('de andre får besked uden den slettedes navn', () => {
  assert.match(shared, /'En spiller har meldt afbud'/);
  assert.match(shared, /'match_cancelled'/);
  assert.match(shared, /'americano_cancelled'/);
  assert.match(shared, /WHERE match_id = ANY \(v_keep \|\| v_free\) AND user_id <> p_user_id;/);
  assert.doesNotMatch(shared, /\|\| ?(btrim\()?v_full_name/);
  // Den, der selv sletter sin konto, får ikke de andres id'er tilbage.
  assert.match(self, /v_done - 'notices'/);
});

test('admins tjek er de samme som før, og loggen skrives, før profilen er væk', () => {
  const order = ["'Ikke logget ind'", 'has_admin_role()', 'admin_verify_pin(p_pin, 5)', "'locked'", "'Mangler user_id'",
    "'Du kan ikke slette din egen admin-konto'", "'Brugeren findes ikke'", "'Admin-konti kan ikke slettes via denne handling'",
    '_remove_player_keep_played(p_user_id)', '_admin_audit_log(', 'DELETE FROM public.profiles', 'DELETE FROM auth.users'].map((t) => admin.indexOf(t));
  assert.ok(order.every((n, i) => n > 0 && (i === 0 || n > order[i - 1])), String(order));
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.admin_delete_user\(uuid, text\) FROM PUBLIC, anon;/);
});

test('appen: ét vindue, der siger, hvad der sker, og besked til telefonen', () => {
  const tab = read('src/dashboard/AdminTab.jsx');
  assert.match(tab, /void sendMatchNoticePushes\(data\?\.notices\);/);
  assert.match(tab, /Spillede kampe bliver stående hos de andre med navnet/);
  assert.doesNotMatch(tab, /tilknyttede kampdata/);
  assert.match(read('src/lib/notifications.js'), /n\.match_id \|\| matchId/);
  assert.match(read('src/components/DeleteAccountDialog.jsx'), /I andres kampe bliver din plads ledig\./);
});

test('medspillernes billeder fra spillede kampe røres ikke', () => {
  const photos = read('src/lib/matchPhotos.js');
  const fn = photos.slice(photos.indexOf('export async function listPlayerPhotoFiles'));
  assert.match(fn, /\.eq\('matches\.creator_id', userId\)\.neq\('matches\.status', 'completed'\)/);
  assert.match(fn, /\.not\('matches\.status', 'in', '\(completed,open,full\)'\)/);
});
