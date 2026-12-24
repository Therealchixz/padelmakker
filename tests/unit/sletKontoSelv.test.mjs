/**
 * Ejeren 16. dec. 2026: man kan selv slette sin konto under Rediger profil.
 * Sikkerheden ligger i databasen: kun egen konto, bekræftelse med SLET, ikke admin,
 * og arkivet får ingen persondata.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const read = (rel) => readFileSync(join(root, rel), 'utf8');

function migration() {
  const dir = join(root, 'supabase/migrations');
  const f = readdirSync(dir).filter((x) => x.endsWith('_delete_my_account.sql')).pop();
  assert.ok(f, 'mangler migration');
  return readFileSync(join(dir, f), 'utf8');
}

test('kun den indloggede kan slette sin egen konto, og kun med SLET', () => {
  const sql = migration();
  // Intet bruger-id udefra: funktionen tager kun bekræftelsen.
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.delete_my_account\(p_confirm text\)/);
  assert.match(sql, /v_uid uuid := auth\.uid\(\);/);
  assert.match(sql, /IF v_uid IS NULL THEN/);
  assert.match(sql, /IF upper\(btrim\(COALESCE\(p_confirm, ''\)\)\) <> 'SLET' THEN/);
  assert.match(sql, /IF COALESCE\(v_role, ''\) = 'admin' THEN/);
  assert.match(sql, /SECURITY DEFINER/);
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.delete_my_account\(text\) FROM PUBLIC, anon;/);
  assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.delete_my_account\(text\) TO authenticated;/);
  assert.match(sql, /DELETE FROM public\.profiles WHERE id = v_uid;\s+DELETE FROM auth\.users WHERE id = v_uid;/);
});

test('arkivet får ingen persondata (GDPR), som ved admin-sletning', () => {
  const sql = migration();
  assert.match(sql, /INSERT INTO public\.deleted_players_archive \(deleted_by, reason\) VALUES \(NULL, 'self_delete'\);/);
  const fn = sql.slice(sql.indexOf('CREATE OR REPLACE FUNCTION public.delete_my_account'), sql.indexOf('$$;'));
  for (const bad of ['email', 'full_name', 'profile_snapshot', 'auth_snapshot', 'old_user_id']) {
    assert.ok(!fn.includes(bad), `må ikke gemme ${bad}`);
  }
});

test('samme oprydning som admin-sletning, plus de gamle tabeller', () => {
  const sql = migration();
  for (const t of ['match_results', 'match_players', 'elo_history', 'notifications', 'messages', 'user_blocks',
    'user_reports', 'push_subscriptions', 'americano_tournaments', 'americano_participants', 'league_participants',
    'bookings']) {
    assert.ok(sql.includes(`public.${t}`), `mangler oprydning i ${t}`);
  }
  assert.match(sql, /UPDATE public\.league_matches SET reported_by = NULL WHERE reported_by = \$1/);
  assert.match(sql, /UPDATE public\.matches SET started_by = NULL WHERE started_by = \$1/);
  assert.match(sql, /UPDATE public\.court_slots SET booked_by = NULL WHERE booked_by = \$1/);
});

test('billeder: kun egen mappe kan ses og slettes, og migrationen kan ikke fejle på lageret', () => {
  const sql = migration();
  assert.match(sql, /IF to_regclass\('storage\.objects'\) IS NULL THEN\s+RETURN;/);
  assert.match(sql, /EXCEPTION WHEN insufficient_privilege THEN/);
  const policies = sql.match(/CREATE POLICY[\s\S]*?\$p\$/g) || [];
  assert.equal(policies.length, 2);
  for (const p of policies) {
    assert.match(p, /TO authenticated/);
    assert.match(p, /\(auth\.uid\(\)\)::text = \(storage\.foldername\(name\)\)\[1\]/);
  }
});

test('appen: bekræftelse med SLET, billeder først, så databasen, så log ud', async () => {
  const { isDeleteConfirmed, DELETE_CONFIRM_WORD } = await import('../../src/lib/deleteAccountConfirm.js');
  assert.equal(DELETE_CONFIRM_WORD, 'SLET');
  assert.equal(isDeleteConfirmed(' slet '), true);
  assert.equal(isDeleteConfirmed('sle'), false);
  const lib = read('src/lib/deleteMyAccount.js');
  assert.ok(lib.indexOf('await removeMyFiles(userId);') < lib.indexOf("supabase.rpc('delete_my_account'"));
  const dialog = read('src/components/DeleteAccountDialog.jsx');
  assert.match(dialog, /disabled=\{!confirmed \|\| busy\}/);
  assert.match(dialog, /Det kan ikke fortrydes\./);
  const profil = read('src/dashboard/ProfileEditPage.jsx');
  assert.match(profil, /await deleteMyAccount\(user\.id\);\s+try \{\s+await signOut\(\);/);
  assert.match(profil, /navigate\('\/', \{ replace: true \}\);/);
  assert.doesNotMatch(profil, /Anmod om sletning/);
});
