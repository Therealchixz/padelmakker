/**
 * Ejeren 16. dec. 2026: én "Mine kampe" for 2v2, Americano/Mexicano og Liga, ligesom
 * "Dine kommende" på Hjem.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { buildMineOtherItems, mineInLabel } from '../../src/lib/mineKampeItems.js';
import { buildKampeMatchLists } from '../../src/lib/matchListFilters.js';

const src = (p) => readFile(new URL(`../../${p}`, import.meta.url), 'utf8');
const TODAY = '2026-12-16';

test('turneringer: kommende er tilmeldte og i gang; afsluttede står under Spillede', () => {
  const { upcoming, played } = buildMineOtherItems({
    tournaments: [
      { id: 'a1', name: 'Fredags-Americano', tournament_date: '2026-12-19', time_slot: '18:00', status: 'registration', format: 'americano' },
      { id: 'a2', name: 'Mexicano i Nørresundby', tournament_date: '2026-12-25', time_slot: '10:00', status: 'registration', format: 'mexicano' },
      { id: 'a3', name: 'Gammel', tournament_date: '2026-12-01', time_slot: '10:00', status: 'registration', format: 'americano' },
      { id: 'a4', name: 'Søndags-Americano', tournament_date: '2026-12-11', time_slot: '14:00', status: 'completed', format: 'americano', completed_at: '2026-12-11T17:00:00Z' },
      { id: 'a5', name: 'Spilles nu', tournament_date: '2026-12-15', time_slot: '20:00', status: 'playing', format: 'americano' },
    ],
  }, TODAY);
  assert.deepEqual(upcoming.map((u) => u.id), ['a1', 'a2', 'a5']);
  assert.equal(upcoming[1].tag, 'Mexicano');
  assert.equal(upcoming[0].status, 'Tilmeldt');
  assert.equal(upcoming[2].status, 'I gang');
  assert.equal(upcoming[0].inLabel, 'Om 3 dage');
  assert.match(upcoming[0].whenLabel, /kl\. 18:00$/);
  // Listen er delt op efter dag, så kortet skal kende dag og klokkeslæt.
  assert.equal(upcoming[0].date, '2026-12-19');
  assert.equal(upcoming[0].time, '18:00');
  assert.deepEqual(played.map((p) => p.id), ['a4']);
  assert.equal(played[0].kind, 'americano');
});

test('har opretteren sat dig på en turnering, står der "Er du med?" indtil du svarer', () => {
  const t = { id: 'a1', name: 'Fredags-Americano', tournament_date: '2026-12-19', time_slot: '18:00', status: 'registration', format: 'americano' };
  assert.equal(buildMineOtherItems({ tournaments: [{ ...t, asked: true }] }, TODAY).upcoming[0].status, 'Er du med?');
  assert.equal(buildMineOtherItems({ tournaments: [{ ...t, asked: false }] }, TODAY).upcoming[0].status, 'Tilmeldt');
});

test('liga: ventende kampe er kommende, rapporterede er spillede med vundet/tabt', () => {
  const teams = [{ id: 't1', name: 'Smash Brothers', league_id: 'L1', leagues: { id: 'L1', name: 'Nordjysk Liga', status: 'active' } }];
  const { upcoming, played } = buildMineOtherItems({
    teams,
    teamNames: { t1: 'Smash Brothers', t2: 'Glasvæggen', t4: 'Bandeja Bande' },
    leagueMatches: [
      { id: 'm1', league_id: 'L1', round_number: 1, team1_id: 't1', team2_id: 't2', status: 'reported', winner_id: 't1', score_text: '6-4, 6-2' },
      { id: 'm2', league_id: 'L1', round_number: 2, team1_id: 't3', team2_id: 't1', status: 'reported', winner_id: 't3', score_text: '7-5, 6-4' },
      { id: 'm3', league_id: 'L1', round_number: 3, team1_id: 't1', team2_id: 't4', status: 'pending' },
      { id: 'm4', league_id: 'L1', round_number: 3, team1_id: 't2', team2_id: 't3', status: 'pending' },
    ],
  }, TODAY);
  assert.equal(upcoming.length, 1);
  assert.equal(upcoming[0].whenLabel, 'Runde 3');
  assert.equal(upcoming[0].subtitle, 'Mod Bandeja Bande');
  assert.equal(upcoming[0].tag, 'Liga');
  assert.deepEqual(played.map((p) => p.result), ['win', 'loss']);
});

test('liga uden ventende kamp (fx under tilmelding) står som "Tilmeldt"', () => {
  const { upcoming } = buildMineOtherItems({
    teams: [{ id: 't9', name: 'Kragh & Dam', league_id: 'L2', leagues: { id: 'L2', name: 'Vinterliga', status: 'registration' } }],
  }, TODAY);
  assert.equal(upcoming.length, 1);
  assert.equal(upcoming[0].whenLabel, 'Tilmelding');
  assert.equal(upcoming[0].subtitle, 'Dit hold: Kragh & Dam');
});

test('mineInLabel', () => {
  assert.equal(mineInLabel('2026-12-16', TODAY), 'I dag');
  assert.equal(mineInLabel('2026-12-17', TODAY), 'I morgen');
  assert.equal(mineInLabel('2026-12-20', TODAY), 'Om 4 dage');
});

test('Mine kampe ignorerer søgning og filtre (Filter er skjult imens)', () => {
  const matches = [
    { id: 'x', status: 'open', creator_id: 'me', date: '2026-12-20', time: '18:00', court_name: 'Aars' },
  ];
  const lists = buildKampeMatchLists({
    matches,
    matchPlayers: { x: [{ user_id: 'me' }] },
    joinedMatchIds: new Set(['x']),
    isMine: true,
    currentUserId: 'me',
    searchQuery: 'noget helt andet',
    listFilter: { regionId: 'Region Hovedstaden' },
  });
  assert.deepEqual(lists.openMatches.map((m) => m.id), ['x']);
});

test('Kampe: Mine kampe skjuler formatfanerne og Filter og viser alle formater', async () => {
  const s = await src('src/dashboard/KampeTab.jsx');
  assert.match(s, /const showUnifiedMine = isMine && !isOnKampeDetailPage && !showCreatePanel;/);
  // Filter står ved listen over åbne kampe, og den vises ikke på Mine kampe.
  assert.match(s, /const showPadelList = kampeFormat === "padel" && !isMine && /);
  assert.match(s, /hideFormats=\{showUnifiedMine\}/);
  assert.match(s, /fetchMineOtherItems\(user\.id\)/);
  assert.match(s, /if \(item\?\.kind === 'americano'\) navigate\(buildKampeAmericanoDetailPath\(id\)\);/);
  assert.match(s, /\{kampeFormat === "americano" && !showUnifiedMine && \(/);
  assert.match(s, /\{kampeFormat === "liga" && !showUnifiedMine && \(/);
  const sheet = await src('src/components/kampe/KampeFilterSheet.jsx');
  assert.doesNotMatch(sheet, /Kun mine (kampe|turneringer|ligaer)/);
  assert.doesNotMatch(sheet, />Visning</);
  const mine = await src('src/components/kampe/MineKampe.jsx');
  assert.match(mine, /tags=\{\[\{ label: item\.tag \}\]\}/);
  assert.match(mine, /<KampeSection title="Ligakampe"/);
});
