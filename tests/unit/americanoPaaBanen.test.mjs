/**
 * Americano/Mexicano må ikke gå i stå, når man står på banen med en masse spillere
 * (ejeren 24. dec. 2026). Databasens del står i supabase/sql/americano_gaar_ikke_i_staa.sql.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { shortNames } from '../../src/lib/americanoPlayers.js';
import {
  benchText, closeAmericano, courtsText, endEarlyQuestion, planAfterStop, reportAmericanoScore, startAmericano, stopAmericanoPlayer, totalRounds,
} from '../../src/lib/americanoRun.js';
import { americanoPlan } from '../../src/lib/americanoRoundRobinSchedule.ts';
import { isStartDay } from '../../src/lib/americanoStart.js';
import { NO_NET } from '../../src/lib/rpcRunner.js';
import { tournamentNextStepNote } from '../../src/lib/tournamentCopy.js';
import { withTimeout } from '../../src/lib/withTimeout.js';

const ids = (n) => Array.from({ length: n }, (_, i) => `p${String(i).padStart(2, '0')}`);
const seats = (m) => [m.team_a_p1, m.team_a_p2, m.team_b_p1, m.team_b_p2];
/** Kampene i en turnering, hvor alle runder til og med `done` har et resultat. */
const matches = (players, rounds, done) => americanoPlan(players.length, rounds).flatMap((round, r) => round.map(([a, b, c, d], court) => ({
  id: `${r + 1}-${court}`, round_number: r + 1, court_index: court,
  team_a_p1: players[a], team_a_p2: players[b], team_b_p1: players[c], team_b_p2: players[d],
  team_a_score: r < done ? 9 : null, team_b_score: r < done ? 7 : null, results_locked: r < done,
})));
/** En database, der svarer det, man siger. */
const client = ({ people = [], played = [], answer = { success: true }, calls = [] }) => ({
  calls,
  from: (table) => ({ select: () => ({ eq: () => Promise.resolve({ data: table === 'americano_matches' ? played : people, error: null }) }) }),
  rpc: (name, args) => { calls.push([name, args]); return Promise.resolve(typeof answer === 'function' ? answer(calls.length) : { data: answer, error: null }); },
});

test('en spiller må stoppe: resten spiller videre på hele baner, og ingen kommer langt bagud', () => {
  for (let n = 5; n <= 16; n += 1) {
    const all = ids(n);
    const total = n % 4 === 0 ? n - 1 : n;
    for (let now = 1; now < total; now += 1) {
      const left = all.filter((id) => id !== all[now % n]);
      const played = matches(all, total, now - 1);
      const plan = planAfterStop({ tournamentId: 't', players: left, matches: played, now, total });
      const label = `${n} spillere, stopper i runde ${now}`;
      assert.equal(plan.length, (total - now) * Math.floor(left.length / 4), label);
      for (let round = now + 1; round <= total; round += 1) {
        const four = plan.filter((m) => m.round_number === round).flatMap(seats);
        assert.equal(new Set(four).size, Math.floor(left.length / 4) * 4, `${label}: runde ${round}`);
        assert.ok(four.every((id) => left.includes(id)), label);
      }
      const games = left.map((id) => [...played.filter((m) => m.round_number <= now), ...plan].filter((m) => seats(m).includes(id)).length);
      assert.ok(Math.max(...games) - Math.min(...games) <= 2, `${label}: ${games}`);
    }
  }
  assert.deepEqual(planAfterStop({ tournamentId: 't', players: ids(4), matches: [], now: 5, total: 5 }), [], 'i den sidste runde er der ikke mere at lægge om');
});

test('kommer der et resultat ind imens, lægges planen om fra runden efter', async () => {
  const people = ids(6).map((id) => ({ id, stopped: false }));
  const db = client({ people, played: matches(ids(6), 6, 2), answer: (turn) => ({ data: turn === 1 ? { success: false, error: 'round_changed' } : { success: true, substitute: 'p03' }, error: null }) });
  assert.equal((await stopAmericanoPlayer(db, { id: 't', format: 'americano', rounds: 6 }, 'p00')).substitute, 'p03');
  assert.equal(db.calls.length, 2);
  assert.equal(db.calls[1][1].p_from_round, 4);
  await assert.rejects(stopAmericanoPlayer(client({ people: people.slice(0, 4), played: matches(ids(4), 3, 1) }), { id: 't', format: 'mexicano', rounds: 3 }, 'p00'), /mindst 4/);
});

test('start med dem, der er kommet: runderne passer til dem, og er listen ændret, spørges der igen', async () => {
  const tournament = { id: 't', format: 'americano', player_slots: 8, rounds: 7 };
  const people = ids(6).map((id, i) => ({ id, joined_at: `2026-12-24T10:0${i}:00Z` }));
  const db = client({ people });
  await startAmericano(db, tournament, 6);
  const [name, args] = db.calls[0];
  assert.equal(name, 'start_americano_tournament');
  assert.equal(args.p_rounds, 6);
  assert.equal(args.p_matches.length, 6);
  await assert.rejects(startAmericano(client({ people }), tournament, 7), /kommet eller gået en spiller/);
  const mexicano = client({ people });
  await startAmericano(mexicano, { ...tournament, format: 'mexicano' }, 6);
  assert.deepEqual(mexicano.calls[0][1].p_matches, [], 'databasen laver selv runderne i en Mexicano');
  assert.equal(isStartDay({ tournament_date: '2026-12-26' }, '2026-12-25'), false);
  assert.equal(isStartDay({ tournament_date: '2026-12-26' }, '2026-12-26'), true);
  assert.equal(isStartDay({ tournament_date: '2026-12-26' }, '2026-12-27'), true);
  assert.equal(courtsText(8), '8 spillere på 2 baner');
  assert.equal(courtsText(7), '7 spillere på 1 bane, og 3 sidder over ad gangen');
});

test('dårligt net: man får at vide, at man skal prøve igen, og databasens fejl står i hverdagssprog', async () => {
  const cut = { rpc: () => Promise.reject(new TypeError('Failed to fetch')) };
  await assert.rejects(reportAmericanoScore(cut, 'm', 9, 7), (e) => e.code === 'net' && e.message === NO_NET);
  const safari = { rpc: () => Promise.resolve({ data: null, error: { message: 'TypeError: Load failed' } }) };
  await assert.rejects(reportAmericanoScore(safari, 'm', 9, 7), (e) => e.code === 'net');
  const strange = { rpc: () => Promise.resolve({ data: null, error: { message: 'syntax error' } }) };
  await assert.rejects(reportAmericanoScore(strange, 'm', 9, 7), /^Error: Resultatet blev ikke gemt\. Prøv igen\.$/);
  // Et kort hul i nettet, eller to baner i samme øjeblik: der prøves én gang til af sig selv.
  for (const error of [{ code: '40P01', message: 'deadlock detected' }, { message: 'Failed to fetch' }]) {
    const blip = client({ answer: (turn) => (turn === 1 ? { data: null, error } : { data: { success: true }, error: null }) });
    assert.equal((await reportAmericanoScore(blip, 'm', 9, 7)).success, true);
    assert.equal(blip.calls.length, 2);
  }
  await assert.rejects(reportAmericanoScore(client({ answer: { success: false, error: 'already_locked' } }), 'm', 9, 7), (e) => e.code === 'already_locked' && /kan, den|rette det/.test(e.message));
  await assert.rejects(withTimeout(new Promise(() => {}), 5), /timeout/);
  assert.equal(await withTimeout(Promise.resolve(1), 1000), 1);
});

test('tiden er gået: der står, hvad det betyder for stillingen og ELO', () => {
  const people = ids(8).map((id) => ({ id }));
  const all = matches(ids(8), 7, 4);
  const half = all.map((m) => (m.id === '5-0' ? { ...m, team_a_score: 9, team_b_score: 7, results_locked: true } : m));
  assert.equal(endEarlyQuestion({ matches: all, people, total: 7 }), 'Slut turneringen nu? I er nået til runde 5 af 7. Det kan ikke fortrydes.');
  assert.match(endEarlyQuestion({ matches: half, people, total: 7 }), /Kampe uden resultat tæller ikke med\. .*point pr\. kamp/);
  assert.match(endEarlyQuestion({ matches: matches(ids(8), 7, 2), people, total: 7 }), /ikke i ELO, fordi der kun er spillet 2 runder/);
  assert.match(endEarlyQuestion({ matches: all, people: [...people.slice(1), { id: 'p00', is_guest: true }], total: 7 }), /spillere uden appen/);
  assert.equal(totalRounds({ format: 'americano', rounds: null }, 8, all), 7);
  assert.equal(totalRounds({ format: 'mexicano', rounds: 9 }, 8, all.slice(0, 2)), 9);
});

test('to med samme fornavn kan kendes fra hinanden', () => {
  const names = (...list) => [...shortNames(list.map((display_name, i) => ({ id: String(i), display_name }))).values()];
  assert.deepEqual(names('Morten Krogh', 'Morten Sand', 'Emma Holm'), ['Morten K.', 'Morten S.', 'Emma']);
  assert.deepEqual(names('Morten Krogh', 'morten Kaas', 'Bo'), ['Morten Krogh', 'morten Kaas', 'Bo']);
  assert.deepEqual(names('Morten', 'Morten Sand'), ['Morten', 'Morten S.']);
  // To, der hedder helt det samme, har et tal bagefter (tellApart).
  assert.deepEqual(names('Sofie Krogh 1', 'Sofie Krogh 2', 'Emma Holm'), ['Sofie K. 1', 'Sofie K. 2', 'Emma']);
  assert.deepEqual(names('Sofie Krogh 1', 'Sofie Krogh 2', 'Sofie Kaas'), ['Sofie Krogh 1', 'Sofie Krogh 2', 'Sofie Kaas']);
  assert.deepEqual(names('Morten 1', 'Morten 2', 'Morten Sand'), ['Morten 1', 'Morten 2', 'Morten S.']);
  const [first] = matches(ids(6), 6, 0);
  const over = ids(6).filter((id) => !seats(first).includes(id));
  assert.equal(benchText(ids(6).map((id) => ({ id })), [first], (id) => id), over.join(' og '));
  assert.equal(benchText(ids(6).map((id) => ({ id, stopped: id === over[0] })), [first], (id) => id), over[1]);
});

test('før start: mangler der nogen på dagen, kan man starte uden dem', () => {
  const base = { status: 'registration', joined: true, canStart: true, canStartFewer: true, left: 1, slots: 8 };
  assert.equal(tournamentNextStepNote(base), 'I mangler 1 spiller. Del linket, eller start med dem, der er her.');
  assert.equal(tournamentNextStepNote({ ...base, waiting: ['Bo'] }), 'Bo har ikke svaret endnu. Vent på svar, eller fjern spilleren og start.');
  // Før dagen siger "7 af 8" over spillerne det samme, så der står ikke en linje mere (ejeren 29. dec. 2026).
  assert.equal(tournamentNextStepNote({ ...base, canStartFewer: false }), '');
});

test('siden følger med, også når nettet i hallen driller', () => {
  assert.match(readFileSync('src/features/americano/AmericanoResultsPanel.tsx', 'utf8'), /everyMs: REFRESH_MS/);
  const live = readFileSync('src/lib/useLiveRefetch.js', 'utf8');
  assert.match(live, /if \(!asleep && !missedWhileHidden\) return;/);
  assert.match(live, /if \(interval\) clearInterval\(interval\);/);
});

test('databasen passer selv på resultater, runder og slutning', () => {
  const sql = readFileSync('supabase/sql/americano_gaar_ikke_i_staa.sql', 'utf8');
  const body = (name) => sql.slice(sql.indexOf(`FUNCTION public.${name}(`), sql.indexOf('$function$;', sql.indexOf(`FUNCTION public.${name}(`)));
  // Næste runde i en Mexicano må ikke vente på, at en bestemt telefon har siden åben.
  assert.match(sql, /CREATE TRIGGER trg_americano_matches_next_round/);
  // To baner, der gemmer i samme øjeblik, må ikke komme til at vente på hinanden.
  assert.match(body('trg_americano_match_recalc_stats'), /ORDER BY ap\.user_id/);
  assert.match(body('complete_americano_tournament'), /ORDER BY p\.id FOR UPDATE/);
  for (const name of ['start_americano_tournament', 'undo_americano_start', 'stop_americano_player']) {
    assert.match(body(name), /_americano_is_host/, name);
    assert.match(sql, new RegExp(`REVOKE ALL ON FUNCTION public\\.${name}\\(`), name);
  }
});

test('mærket øverst viser samme runde som kampene, og siden viser aldrig 0 spillere, mens den henter', () => {
  const tab = readFileSync('src/features/americano/AmericanoTab.tsx', 'utf8');
  assert.match(tab, /onRound=\{\(round\) => setOpenedRound\(\{ id: t\.id, round \}\)\}/);
  assert.match(tab, /\{embedDetailId && !detailReady \? \(/);
});

test('luk uden resultat: ét kald til databasen, og er den allerede slut, får man det at vide', async () => {
  const db = client({});
  await closeAmericano(db, 't');
  assert.deepEqual(db.calls, [['close_americano_without_result', { p_tournament_id: 't' }]]);
  await assert.rejects(closeAmericano(client({ answer: { success: false, error: 'tournament_completed' } }), 't'), /allerede afsluttet/);
});
