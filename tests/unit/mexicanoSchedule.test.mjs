import assert from 'node:assert/strict'
import test from 'node:test'
import { getMexicanoTotalRounds, isMexicanoFormat, mexicanoRounds } from '../../src/lib/mexicanoSchedule.js'

// Selve runderne laver databasen (_americano_next_round). Alle størrelser er spillet igennem i en testkopi af databasen.

test('en Mexicano har så mange runder, at alle når lige mange kampe', () => {
  assert.deepEqual([4, 5, 6, 8, 10, 16].map((n) => getMexicanoTotalRounds(n)), [3, 5, 6, 7, 10, 15])
  assert.equal(getMexicanoTotalRounds(6, 2), 12)
  for (let n = 4; n <= 16; n += 1) {
    assert.ok(Number.isInteger((getMexicanoTotalRounds(n) * Math.floor(n / 4) * 4) / n), `${n} spillere`)
  }
})

test('det valgte antal runder går forud for normal længde', () => {
  assert.equal(mexicanoRounds({ rounds: 9, opponent_passes: 2 }, 6), 9)
  assert.equal(mexicanoRounds({ rounds: null, opponent_passes: 2 }, 6), 12)
  assert.equal(isMexicanoFormat('Mexicano'), true)
  assert.equal(isMexicanoFormat(null), false)
})
