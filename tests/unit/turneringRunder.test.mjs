import assert from 'node:assert/strict'
import test from 'node:test'
import { gamesEach, minutesPerRound, plannedRounds, roundChoices, roundsAtStart } from '../../src/lib/turneringRunder.js'

test('runderne passer til den tid, man har banen', () => {
  // Tegningen, ejeren sagde ja til: 7 spillere i 2 timer til 16 point.
  assert.deepEqual(roundChoices({ format: 'americano', players: 7, points: 16, duration: 120 }), { options: [7, 14, 28], best: 7, normal: 14 })
  assert.equal(minutesPerRound(16) * 7, 63)
  assert.equal(gamesEach(7, 7), 4)
})

test('kan intet nås, er det mindste antal valgt', () => {
  const { options, best } = roundChoices({ format: 'americano', players: 7, points: 32, duration: 60 })
  assert.equal(best, options[0])
  assert.ok(best * minutesPerRound(32) > 60)
})

test('alle valg giver alle spillere lige mange kampe, og det forvalgte kan nås, hvis noget kan', () => {
  for (const format of ['americano', 'mexicano']) {
    for (let players = 4; players <= 16; players += 1) {
      for (const points of [16, 24, 32]) {
        for (const duration of [60, 90, 120, 180, 240]) {
          const { options, best, normal } = roundChoices({ format, players, points, duration })
          const label = `${format} ${players} spillere ${points} point ${duration} min`
          assert.ok(options.length >= 2 && options.length <= 3, label)
          assert.ok(options.includes(best) && options.includes(normal), label)
          assert.ok(options.every((rounds) => rounds >= 3 && rounds <= 64 && Number.isInteger(gamesEach(players, rounds))), label)
          const fits = options.filter((rounds) => rounds * minutesPerRound(points) <= duration)
          if (fits.length) assert.equal(best, Math.max(...fits), label)
          else assert.equal(best, Math.min(...options), label)
        }
      }
    }
  }
})

test('turneringer fra før man kunne vælge runder har samme længde som hidtil', () => {
  assert.equal(plannedRounds({ format: 'americano', player_slots: 8, opponent_passes: 1 }), 7)
  assert.equal(plannedRounds({ format: 'americano', player_slots: 8, opponent_passes: 2 }), 14)
  assert.equal(plannedRounds({ format: 'mexicano', player_slots: 5, opponent_passes: 1 }), 5)
  assert.equal(plannedRounds({ format: 'americano', player_slots: 7, rounds: 7, opponent_passes: 2 }), 7)
})

test('starter turneringen med færre spillere, får alle stadig lige mange kampe', () => {
  const tournament = { format: 'americano', player_slots: 8, rounds: 7 }
  assert.equal(roundsAtStart(tournament, 8), 7)
  for (const players of [4, 5, 6, 7]) {
    const rounds = roundsAtStart(tournament, players)
    assert.ok(rounds >= 3 && Number.isInteger(gamesEach(players, rounds)), `${players} spillere: ${rounds} runder`)
  }
})
