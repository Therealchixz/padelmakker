/**
 * Ejeren 24. dec. 2026: spillede kampe bliver stående med "Slettet spiller", når nogen sletter
 * sin konto. Før forsvandt de også for medspillerne, som mistede ELO, kampe og sejre.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DELETED_PLAYER_NAME, firstNameOrDeleted, hasDeletedPlayer, isDeletedPlayer } from '../../src/lib/deletedPlayer.js';
import { nameInitials } from '../../src/lib/nameInitials.js';
import { teamInitials } from '../../src/lib/teamInitials.js';
import { aggregateAmericanoRelationStats } from '../../src/lib/americanoRelationStatsCore.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const read = (rel) => readFileSync(join(root, rel), 'utf8');
const dir = join(root, 'supabase/migrations');
const migration = () => {
  const f = readdirSync(dir).filter((x) => x.endsWith('_slettet_spiller_beholder_kampe.sql')).pop();
  assert.ok(f, 'mangler migration');
  return readFileSync(join(dir, f), 'utf8');
};

test('en slettet spiller er en plads uden konto, men ikke en gæst', () => {
  assert.equal(isDeletedPlayer({ user_id: null, user_name: DELETED_PLAYER_NAME, is_guest: false }), true);
  assert.equal(isDeletedPlayer({ user_id: null, user_name: 'Ole', is_guest: true }), false);
  assert.equal(isDeletedPlayer({ user_id: 'a' }), false);
  assert.equal(hasDeletedPlayer([{ user_id: 'a' }, { user_id: null }]), true);
  assert.equal(hasDeletedPlayer([{ user_id: 'a' }, { user_id: null, is_guest: true }]), false);
});

test('navnet skrives helt ud, og der vises ketsjer i stedet for forbogstaver', () => {
  assert.equal(firstNameOrDeleted('Slettet spiller'), 'Slettet spiller');
  assert.equal(firstNameOrDeleted('Jonas Kvist'), 'Jonas');
  assert.equal(firstNameOrDeleted(''), '?');
  assert.equal(nameInitials('Slettet spiller'), '');
  assert.equal(nameInitials('Slettet Spiller'), '');
  assert.equal(teamInitials('Slettet spiller & Lone'), 'L');
  assert.equal(teamInitials('Slettet spiller & Slettet spiller'), '?');
  assert.match(read('src/components/kampe/PadelCourtTopView.jsx'), /isDeletedPlayerName\(player\.name\) \? '🎾'/);
});

test('slettede spillere tæller ikke som makker eller modstander i statistikken', () => {
  const out = aggregateAmericanoRelationStats({
    matches: [{ tournament_id: 't', team_a_p1: 'p1', team_a_p2: 'p2', team_b_p1: 'p3', team_b_p2: 'p4', team_a_score: 10, team_b_score: 6 }],
    participants: [
      { id: 'p1', user_id: 'mig', display_name: 'Mig' },
      { id: 'p2', user_id: null, display_name: DELETED_PLAYER_NAME },
      { id: 'p3', user_id: null, display_name: DELETED_PLAYER_NAME },
      { id: 'p4', user_id: 'u4', display_name: 'Fire' },
    ],
    pointsPerMatchByTournamentId: { t: 16 },
    userId: 'mig',
  });
  const ids = Object.values(out).flat().map((p) => String(p.userId));
  assert.ok(ids.includes('u4'));
  assert.ok(!ids.includes('null'));
});

test('databasen: det spillede beholdes, resten slettes som før', () => {
  const sql = migration();
  assert.ok(sql.includes(`c_gone constant text := '${DELETED_PLAYER_NAME}';`));
  assert.match(sql, /FILTER \(WHERE m\.status = 'completed'\)/);
  assert.match(sql, /SET user_id = NULL, user_name = c_gone, user_email = NULL, user_emoji = NULL/);
  assert.match(sql, /DELETE FROM public\.matches WHERE id = ANY \(v_mids\);/);
  assert.match(sql, /DELETE FROM public\.americano_tournaments WHERE creator_id = v_uid AND status <> 'completed';/);
  assert.match(sql, /t\.status IN \('playing', 'completed'\) AND ap\.user_id = v_uid;/);
  assert.match(sql, /lm\.status = 'reported'/);
  // Samme sikkerhed som før: kun egen konto, SLET og ikke admin.
  assert.match(sql, /v_uid uuid := auth\.uid\(\);/);
  assert.match(sql, /<> 'SLET' THEN/);
  assert.match(sql, /IF COALESCE\(v_role, ''\) = 'admin' THEN/);
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.delete_my_account\(text\) FROM PUBLIC, anon;/);
  assert.match(sql, /INSERT INTO public\.deleted_players_archive \(deleted_by, reason\) VALUES \(NULL, 'self_delete'\);/);
});

test('databasen: en plads kan kun stå uden konto, når den hedder "Slettet spiller"', () => {
  const sql = migration();
  assert.match(sql, /CHECK \(user_id IS NOT NULL OR display_name = 'Slettet spiller'\)/);
  assert.match(sql, /player1_id IS NOT NULL OR player1_name = 'Slettet spiller'/);
  assert.match(sql, /CHECK \(creator_id IS NOT NULL OR status = 'completed'\)/);
  // En turnering i gang kan gøres færdig, selv om en deltager er slettet.
  assert.match(sql, /COUNT\(DISTINCT COALESCE\(ap\.user_id, ap\.id\)\)/);
});

test('appen: ingen profil at åbne, og vinduet siger, hvad der sker', () => {
  const court = read('src/components/kampe/MatchCourtView.jsx');
  assert.match(court, /if \(isDeletedPlayer\(player\)\) return renderDeletedSlot\(player, side\);/);
  const dialog = read('src/components/DeleteAccountDialog.jsx');
  assert.match(dialog, /Spillede kampe bliver stående hos dine medspillere/);
  assert.doesNotMatch(dialog, /&quot;|eller spillet i, slettes/);
  assert.match(read('src/dashboard/AdminTab.jsx'), /if \(hasDeletedPlayer\(m\.match_players\)\)/);
});
