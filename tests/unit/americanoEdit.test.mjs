/**
 * Ret en Americano/Mexicano: bane, dato, tid og antal spillere (ejeren 25. sep. 2026:
 * "Jeg kan stadigvæk ikke ændre det under americano").
 *
 * update_americano_details er afprøvet mod databasen i en tilbagerullet
 * transaktion: en anden bruger blev afvist, et passeret tidspunkt blev
 * afvist, og opretteren kunne flytte turneringen og skrive "Padelhallen Køge"
 * (gemt i court_name, uden court_id).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildTournamentEditPatch,
  canEditTournament,
  initialTournamentEditForm,
  roundsAfterEdit,
  tournamentEditChatMessage,
  tournamentEditNotificationBody,
} from '../../src/lib/americanoEdit.js';
import { MATCH_VENUE_CUSTOM, MATCH_VENUE_TBD } from '../../src/lib/matchVenueOptions.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const read = (rel) => readFileSync(join(root, rel), 'utf8');
const migration = () => {
  const dir = join(root, 'supabase/migrations');
  const f = readdirSync(dir).filter((x) => x.endsWith('_americano_edit_details.sql')).pop();
  assert.ok(f, 'mangler migration *_americano_edit_details.sql');
  return readFileSync(join(dir, f), 'utf8');
};

const VENUES = [{ id: 'court-1', label: 'Skansen Padel', courtId: 'court-1' }];
const T = { id: 't1', tournament_date: '2026-10-01', time_slot: '18:00', duration_minutes: 120, court_id: null, court_name: null, status: 'registration', format: 'americano', player_slots: 8, rounds: 7, points_per_match: 16 };
const NOW = new Date(2026, 8, 25, 12, 0);

test('kun opretteren, og kun mens tilmeldingen er åben', () => {
  assert.equal(canEditTournament({ isCreator: true, status: 'registration' }), true);
  assert.equal(canEditTournament({ isCreator: true, status: 'playing' }), false);
  assert.equal(canEditTournament({ isCreator: false, status: 'registration' }), false);
});

test('formularen starter med turneringens værdier', () => {
  assert.deepEqual(initialTournamentEditForm(T, VENUES), {
    venue: MATCH_VENUE_TBD, custom_court: '', date: '2026-10-01', time: '18:00', duration: '120', slots: 8,
  });
  assert.equal(initialTournamentEditForm({ ...T, court_id: 'court-1' }, VENUES).venue, 'court-1');
  const custom = initialTournamentEditForm({ ...T, court_name: 'Padelhallen Køge' }, VENUES);
  assert.equal(custom.venue, MATCH_VENUE_CUSTOM);
  assert.equal(custom.custom_court, 'Padelhallen Køge');
});

test('flyt tid og vælg bane - eller skriv den selv', () => {
  const a = buildTournamentEditPatch({ venue: 'court-1', custom_court: '', date: '2026-10-02', time: '19:30', duration: '120' }, T, VENUES, NOW);
  assert.deepEqual(a.patch, { date: '2026-10-02', time_slot: '19:30', duration_minutes: 120, court_id: 'court-1', court_name: 'Skansen Padel', player_slots: 8, rounds: null });
  const b = buildTournamentEditPatch({ venue: MATCH_VENUE_CUSTOM, custom_court: ' Padelhallen  Køge ', date: '2026-10-01', time: '18:00', duration: '120' }, T, VENUES, NOW);
  assert.deepEqual(b.patch, { date: '2026-10-01', time_slot: '18:00', duration_minutes: 120, court_id: null, court_name: 'Padelhallen Køge', player_slots: 8, rounds: null });
  assert.equal(tournamentEditChatMessage(a.patch), '📅 Turneringen er ændret: fredag 2. okt kl. 19:30–21:30 · Skansen Padel');
  assert.equal(tournamentEditNotificationBody(a.patch, 'Mike Pedersen', 'Mexicano'), 'Mike har ændret Mexicano: fredag 2. okt kl. 19:30–21:30 · Skansen Padel');
});

test('flere eller færre spillere: runderne passer til dem og til tiden', () => {
  const form = initialTournamentEditForm(T, VENUES);
  const ti = buildTournamentEditPatch({ ...form, slots: 10 }, T, VENUES, NOW).patch;
  assert.equal(ti.player_slots, 10);
  assert.equal(ti.rounds, 10, '10 spillere på 2 baner skal have 5 eller 10 runder for at spille lige meget');
  assert.match(tournamentEditChatMessage(ti, T), / · 10 spillere$/);
  assert.doesNotMatch(tournamentEditChatMessage({ ...ti, player_slots: 8 }, T), /spillere/);
  for (let slots = 4; slots <= 16; slots += 1) {
    for (const minutes of [60, 90, 120, 150, 180]) {
      assert.ok(Number.isInteger((roundsAfterEdit(T, slots, minutes) * Math.floor(slots / 4) * 4) / slots), `${slots} spillere, ${minutes} min`);
    }
  }
  // Er kun banen ændret, bliver det valgte antal runder stående.
  assert.equal(buildTournamentEditPatch({ ...form, venue: 'court-1' }, { ...T, rounds: 5 }, VENUES, NOW).patch.rounds, null);
});

test('står man på banen, kan turneringen stadig rettes, selv om klokken er over starttiden', () => {
  const lidtSent = new Date(2026, 9, 1, 18, 10);
  const form = { ...initialTournamentEditForm(T, VENUES), slots: 7 };
  assert.equal(buildTournamentEditPatch(form, T, VENUES, lidtSent).error, '');
  assert.match(buildTournamentEditPatch({ ...form, time: '17:30' }, T, VENUES, lidtSent).error, /passeret/);
});

test('afviser fortid, tomt banenavn og "ingen ændringer"', () => {
  assert.match(buildTournamentEditPatch({ ...initialTournamentEditForm(T, VENUES), date: '2026-09-24' }, T, VENUES, NOW).error, /passeret/);
  assert.match(buildTournamentEditPatch({ ...initialTournamentEditForm(T, VENUES), venue: MATCH_VENUE_CUSTOM }, T, VENUES, NOW).error, /navnet på banen/);
  assert.match(buildTournamentEditPatch(initialTournamentEditForm(T, VENUES), T, VENUES, NOW).error, /ikke ændret/);
});

test('databasen: court_name, kun opretter, kun tilmelding, ikke fortid', () => {
  const sql = migration();
  assert.match(sql, /ADD COLUMN IF NOT EXISTS court_name text/);
  assert.match(sql, /char_length\(court_name\) <= 60/);
  assert.match(sql, /v_t\.creator_id IS DISTINCT FROM v_uid AND NOT public\.is_admin\(\)/);
  assert.match(sql, /<> 'registration'/);
  assert.match(sql, /AT TIME ZONE 'Europe\/Copenhagen'\) < now\(\)/);
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.update_americano_details\([^)]*\) FROM PUBLIC, anon;/);
  // Kortet i Messenger bruger navnet, når banen ikke er i courts.
  assert.match(sql, /coalesce\(nullif\(trim\(v_court\), ''\), nullif\(trim\(v_t\.court_name\), ''\), 'Bane ikke angivet'\)/);
});

test('appen: knap, gemning, besked i chat og notifikation', () => {
  const tab = read('src/features/americano/AmericanoTab.tsx');
  assert.match(tab, /Ret turneringen/);
  assert.match(tab, /supabase\.rpc\('update_americano_details'/);
  assert.match(tab, /tournamentEditChatMessage\(patch, t\)/);
  assert.match(tab, /'match_updated',\s*`\$\{formatLabel\} er ændret 📅`/);
  assert.match(tab, /\{ entityType: 'americano', entityId: t\.id \}/);
  // Navnet vises, når banen ikke er i courts.
  assert.match(read('src/features/americano/americanoDisplayUtils.ts'), /courtName\?: string \| null/);
  const form = read('src/features/americano/CreateAmericanoTournamentForm.tsx');
  assert.match(form, /court_name: venue\.name \|\| null,/);
  assert.match(form, /<Hvor/, 'samme valg af bane som i 2v2, med "Anden bane – skriv selv"');
});
