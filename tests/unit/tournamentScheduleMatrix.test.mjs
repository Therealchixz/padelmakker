/**
 * Matrix: Americano for 4–16 spillere, i flere længder, på floor(n/4) baner.
 * Mexicano laves af databasen (_americano_next_round).
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildAmericanoMatchRows,
  americanoBaseRounds,
  benchCountPerRound,
  recommendedCourtsPerRound,
} from '../../src/lib/americanoRoundRobinSchedule.ts';

function ids(n) {
  return Array.from({ length: n }, (_, i) => `p${i}`);
}

function assertValidRound(rows, roundNumber, n, courts) {
  const roundRows = rows.filter((r) => r.round_number === roundNumber);
  assert.equal(roundRows.length, courts, `runde ${roundNumber}: forventede ${courts} kampe`);
  const onCourt = [];
  for (const r of roundRows) {
    const four = [r.team_a_p1, r.team_a_p2, r.team_b_p1, r.team_b_p2];
    assert.equal(new Set(four).size, 4, `runde ${roundNumber} bane ${r.court_index}: 4 unikke spillere`);
    for (const id of four) {
      assert.ok(ids(n).includes(id), `ukendt id ${id}`);
      onCourt.push(id);
    }
  }
  assert.equal(new Set(onCourt).size, onCourt.length, `runde ${roundNumber}: ingen spiller i to kampe`);
  assert.equal(onCourt.length, courts * 4);
  const indexes = roundRows.map((r) => Number(r.court_index ?? 0)).sort((a, b) => a - b);
  assert.deepEqual(indexes, Array.from({ length: courts }, (_, i) => i));
}

test('Americano anbefalet baner = floor(n/4) for 4–16', () => {
  for (let n = 4; n <= 16; n += 1) {
    assert.equal(recommendedCourtsPerRound(n), Math.floor(n / 4));
  }
});

test('Americano matrix: 4–16 spillere i normal og dobbelt længde', () => {
  const failures = [];
  for (let n = 4; n <= 16; n += 1) {
    const courts = recommendedCourtsPerRound(n);
    for (const totalRounds of [americanoBaseRounds(n), americanoBaseRounds(n) * 2]) {
      try {
        const rows = buildAmericanoMatchRows('t-matrix', ids(n), totalRounds);
        const rounds = [...new Set(rows.map((r) => r.round_number))].sort((a, b) => a - b);
        assert.equal(rounds.length, totalRounds, `${n}p: rundeantal`);
        assert.equal(rounds[0], 1);
        assert.equal(rounds[rounds.length - 1], totalRounds);
        assert.equal(rows.length, totalRounds * courts, `${n}p: #kampe`);
        assert.equal(benchCountPerRound(n), n - courts * 4);
        for (const rn of rounds) assertValidRound(rows, rn, n, courts);
      } catch (err) {
        failures.push(`${n}p/${totalRounds} runder: ${err.message || err}`);
      }
    }
  }
  assert.equal(failures.length, 0, failures.slice(0, 12).join('\n'));
});

test('Americano: hver spiller har samme antal kampe (lige pauser)', () => {
  for (let n = 4; n <= 16; n += 1) {
    const rows = buildAmericanoMatchRows('fair', ids(n), americanoBaseRounds(n));
    const play = Object.fromEntries(ids(n).map((id) => [id, 0]));
    for (const m of rows) {
      for (const id of [m.team_a_p1, m.team_a_p2, m.team_b_p1, m.team_b_p2]) play[id] += 1;
    }
    const vals = Object.values(play);
    assert.equal(Math.min(...vals), Math.max(...vals), `${n}p: ulige antal kampe`);
  }
});
