import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildAmericanoMatchRows,
  roundRobinTotalRounds,
  americanoBaseRounds,
  benchCountPerRound,
  fairRoundStep,
} from '../../src/lib/americanoRoundRobinSchedule.ts'

function ids(n) {
  return Array.from({ length: n }, (_, i) => `p${i}`)
}

function coverage(rows, n) {
  const playerIds = ids(n)
  const partners = new Map(playerIds.map((id) => [id, new Set()]))
  const opponents = new Map(playerIds.map((id) => [id, new Set()]))
  for (const r of rows) {
    const a = [r.team_a_p1, r.team_a_p2]
    const b = [r.team_b_p1, r.team_b_p2]
    partners.get(a[0]).add(a[1])
    partners.get(a[1]).add(a[0])
    partners.get(b[0]).add(b[1])
    partners.get(b[1]).add(b[0])
    for (const x of a) {
      for (const y of b) {
        opponents.get(x).add(y)
        opponents.get(y).add(x)
      }
    }
  }
  const allPartners = playerIds.every((id) => partners.get(id).size === n - 1)
  const allOpponents = playerIds.every((id) => opponents.get(id).size === n - 1)
  return { allPartners, allOpponents }
}

// ── roundRobinTotalRounds (cirkel-basis) ────────────────────────────────────

test('roundRobinTotalRounds: 4 spillere → 3 runder', () => {
  assert.equal(roundRobinTotalRounds(4), 3)
})
test('roundRobinTotalRounds: 5 spillere → 5 runder', () => {
  assert.equal(roundRobinTotalRounds(5), 5)
})
test('roundRobinTotalRounds: 6 spillere → 5 runder', () => {
  assert.equal(roundRobinTotalRounds(6), 5)
})

// ── americanoBaseRounds (Normal) ────────────────────────────────────────────

test('americanoBaseRounds: 5 spillere, 1 bane → 5 runder', () => {
  assert.equal(americanoBaseRounds(5), 5)
})
test('americanoBaseRounds: 6 spillere, 1 bane → 9 runder (fair pauser + dækning)', () => {
  assert.equal(americanoBaseRounds(6), 9)
})
test('americanoBaseRounds: 8 spillere, 2 baner → 7 runder (ejeren 24. dec. 2026, før 9)', () => {
  assert.equal(americanoBaseRounds(8), 7)
})

// ── benchCountPerRound ──────────────────────────────────────────────────────

test('benchCountPerRound: 5 spillere, 1 bane → 1 bænk', () => {
  assert.equal(benchCountPerRound(5), 1)
})
test('benchCountPerRound: 8 spillere, 2 baner → 0 bænk', () => {
  assert.equal(benchCountPerRound(8), 0)
})

// ── buildAmericanoRoundRobinMatchRows ────────────────────────────────────────

test('4 spillere, 1 bane: korrekt antal runder og matches', () => {
  const rows = buildAmericanoMatchRows('tid', ids(4), americanoBaseRounds(4))
  assert.equal(rows.length, 3, '3 runder × 1 kamp = 3 rækker')
  const rounds = new Set(rows.map((r) => r.round_number))
  assert.equal(rounds.size, 3)
})

test('5 spillere, 1 bane: makker og modstander med alle', () => {
  const rows = buildAmericanoMatchRows('tid', ids(5), americanoBaseRounds(5))
  const c = coverage(rows, 5)
  assert.equal(c.allPartners, true)
  assert.equal(c.allOpponents, true)
})

test('6 spillere, 1 bane Normal: 9 runder og fuld dækning', () => {
  const rows = buildAmericanoMatchRows('tid', ids(6), americanoBaseRounds(6))
  assert.equal(americanoBaseRounds(6), 9)
  assert.equal(new Set(rows.map((r) => r.round_number)).size, 9)
  const c = coverage(rows, 6)
  assert.equal(c.allPartners, true)
  assert.equal(c.allOpponents, true)
})

test('6 spillere, 1 bane: alle spiller lige mange kampe', () => {
  const rows = buildAmericanoMatchRows('tid', ids(6), americanoBaseRounds(6))
  const counts = Object.fromEntries(ids(6).map((id) => [id, 0]))
  for (const r of rows) {
    for (const id of [r.team_a_p1, r.team_a_p2, r.team_b_p1, r.team_b_p2]) {
      counts[id] += 1
    }
  }
  const values = Object.values(counts)
  assert.equal(Math.min(...values), Math.max(...values), 'alle skal have samme antal kampe')
})

test('6 spillere, 1 bane: ingen sidder over 2 runder i træk', () => {
  const playerIds = ids(6)
  const rows = buildAmericanoMatchRows('tid', playerIds, americanoBaseRounds(playerIds.length))
  const rounds = [...new Set(rows.map((r) => r.round_number))].sort((a, b) => a - b)
  const sitPatterns = new Map(playerIds.map((id) => [id, []]))

  for (const rn of rounds) {
    const roundRows = rows.filter((r) => r.round_number === rn)
    const onCourt = new Set(
      roundRows.flatMap((r) => [r.team_a_p1, r.team_a_p2, r.team_b_p1, r.team_b_p2]),
    )
    for (const id of playerIds) {
      sitPatterns.get(id).push(onCourt.has(id) ? 0 : 1)
    }
  }

  for (const [id, pattern] of sitPatterns) {
    let current = 0
    let maxStreak = 0
    for (const v of pattern) {
      if (v === 1) {
        current += 1
        if (current > maxStreak) maxStreak = current
      } else {
        current = 0
      }
    }
    assert.ok(maxStreak <= 1, `${id} har bench-streak ${maxStreak}: ${pattern.join('')}`)
  }
})

test('7 spillere, 1 bane: fuld makker og modstander-dækning', () => {
  const rows = buildAmericanoMatchRows('tid', ids(7), americanoBaseRounds(7))
  const c = coverage(rows, 7)
  assert.equal(c.allPartners, true)
  assert.equal(c.allOpponents, true)
})

test('7 spillere, 1 bane: ingen sidder over 2 runder i træk', () => {
  const playerIds = ids(7)
  const rows = buildAmericanoMatchRows('tid', playerIds, americanoBaseRounds(playerIds.length))
  const rounds = [...new Set(rows.map((r) => r.round_number))].sort((a, b) => a - b)
  const sitPatterns = new Map(playerIds.map((id) => [id, []]))

  for (const rn of rounds) {
    const roundRows = rows.filter((r) => r.round_number === rn)
    const onCourt = new Set(
      roundRows.flatMap((r) => [r.team_a_p1, r.team_a_p2, r.team_b_p1, r.team_b_p2]),
    )
    for (const id of playerIds) {
      sitPatterns.get(id).push(onCourt.has(id) ? 0 : 1)
    }
  }

  for (const [id, pattern] of sitPatterns) {
    let current = 0
    let maxStreak = 0
    for (const v of pattern) {
      if (v === 1) {
        current += 1
        if (current > maxStreak) maxStreak = current
      } else {
        current = 0
      }
    }
    assert.ok(maxStreak <= 1, `${id} har bench-streak ${maxStreak}: ${pattern.join('')}`)
  }
})

test('10 spillere, 2 baner: anti-streak holder i Normal', () => {
  const playerIds = ids(10)
  const rows = buildAmericanoMatchRows('tid', playerIds, americanoBaseRounds(playerIds.length))
  const rounds = [...new Set(rows.map((r) => r.round_number))].sort((a, b) => a - b)
  const sitPatterns = new Map(playerIds.map((id) => [id, []]))

  for (const rn of rounds) {
    const roundRows = rows.filter((r) => r.round_number === rn)
    const onCourt = new Set(
      roundRows.flatMap((r) => [r.team_a_p1, r.team_a_p2, r.team_b_p1, r.team_b_p2]),
    )
    for (const id of playerIds) {
      sitPatterns.get(id).push(onCourt.has(id) ? 0 : 1)
    }
  }

  for (const [id, pattern] of sitPatterns) {
    let current = 0
    let maxStreak = 0
    for (const v of pattern) {
      if (v === 1) {
        current += 1
        if (current > maxStreak) maxStreak = current
      } else {
        current = 0
      }
    }
    assert.ok(maxStreak <= 1, `${id} har bench-streak ${maxStreak}: ${pattern.join('')}`)
  }
})

test('10 spillere, 2 baner: anti-streak holder i Lang', () => {
  const playerIds = ids(10)
  const rows = buildAmericanoMatchRows('tid', playerIds, americanoBaseRounds(playerIds.length) * 2)
  const rounds = [...new Set(rows.map((r) => r.round_number))].sort((a, b) => a - b)
  const sitPatterns = new Map(playerIds.map((id) => [id, []]))

  for (const rn of rounds) {
    const roundRows = rows.filter((r) => r.round_number === rn)
    const onCourt = new Set(
      roundRows.flatMap((r) => [r.team_a_p1, r.team_a_p2, r.team_b_p1, r.team_b_p2]),
    )
    for (const id of playerIds) {
      sitPatterns.get(id).push(onCourt.has(id) ? 0 : 1)
    }
  }

  for (const [id, pattern] of sitPatterns) {
    let current = 0
    let maxStreak = 0
    for (const v of pattern) {
      if (v === 1) {
        current += 1
        if (current > maxStreak) maxStreak = current
      } else {
        current = 0
      }
    }
    assert.ok(maxStreak <= 1, `${id} har bench-streak ${maxStreak}: ${pattern.join('')}`)
  }
})

test('5 spillere, 1 bane: ingen spiller i to matches i samme runde', () => {
  const rows = buildAmericanoMatchRows('tid', ids(5), americanoBaseRounds(5))
  for (const round of new Set(rows.map((r) => r.round_number))) {
    const roundRows = rows.filter((r) => r.round_number === round)
    const players = roundRows.flatMap((r) => [r.team_a_p1, r.team_a_p2, r.team_b_p1, r.team_b_p2])
    assert.equal(new Set(players).size, players.length, `Runde ${round}: spiller overlap`)
  }
})

test('16 spillere, 4 baner: alle 16 spiller i runde 1', () => {
  const rows = buildAmericanoMatchRows('tid', ids(16), americanoBaseRounds(16))
  const runde1 = rows.filter((r) => r.round_number === 1)
  assert.equal(runde1.length, 4, '4 baner → 4 kampe i runde 1')
  const players = runde1.flatMap((r) => [r.team_a_p1, r.team_a_p2, r.team_b_p1, r.team_b_p2])
  assert.equal(new Set(players).size, 16, 'alle 16 spillere er på banen')
})

test('court_index udfyldes 0..courts-1', () => {
  const rows = buildAmericanoMatchRows('tid', ids(12), americanoBaseRounds(12))
  const runde1 = rows.filter((r) => r.round_number === 1).sort((a, b) => a.court_index - b.court_index)
  assert.deepEqual(runde1.map((r) => r.court_index), [0, 1, 2])
})

test('dobbelt længde giver dobbelt så mange kampe', () => {
  const rows1 = buildAmericanoMatchRows('tid', ids(6), americanoBaseRounds(6))
  const rows2 = buildAmericanoMatchRows('tid', ids(6), americanoBaseRounds(6) * 2)
  assert.equal(rows2.length, rows1.length * 2)
  assert.equal(new Set(rows2.map((r) => r.round_number)).size, 18)
})

test('ingen spiller i to matches i samme runde – 12 spillere 3 baner', () => {
  const rows = buildAmericanoMatchRows('tid', ids(12), americanoBaseRounds(12))
  for (const round of new Set(rows.map((r) => r.round_number))) {
    const roundRows = rows.filter((r) => r.round_number === round)
    const players = roundRows.flatMap((r) => [r.team_a_p1, r.team_a_p2, r.team_b_p1, r.team_b_p2])
    assert.equal(new Set(players).size, players.length, `Runde ${round}: spiller overlap`)
  }
})

test('8 spillere: alle er makkere præcis én gang, modstandere præcis to gange, og ingen sidder over', () => {
  const rows = buildAmericanoMatchRows('tid', ids(8), americanoBaseRounds(8))
  assert.equal(rows.length, 14, '7 runder × 2 baner')
  const partners = new Map()
  const opponents = new Map()
  const add = (map, a, b) => {
    const key = [a, b].sort().join('+')
    map.set(key, (map.get(key) || 0) + 1)
  }
  for (const r of rows) {
    const a = [r.team_a_p1, r.team_a_p2]
    const b = [r.team_b_p1, r.team_b_p2]
    add(partners, ...a)
    add(partners, ...b)
    for (const x of a) for (const y of b) add(opponents, x, y)
  }
  assert.equal(partners.size, 28)
  assert.equal(opponents.size, 28)
  assert.ok([...partners.values()].every((v) => v === 1))
  assert.ok([...opponents.values()].every((v) => v === 2))
  for (let round = 1; round <= 7; round += 1) {
    const players = rows.filter((r) => r.round_number === round)
      .flatMap((r) => [r.team_a_p1, r.team_a_p2, r.team_b_p1, r.team_b_p2])
    assert.equal(new Set(players).size, 8, `runde ${round}`)
  }
})

/** Hvor tit to spillere mødes: som makkere og som modstandere. */
function meetingCounts(rows, n) {
  const partners = {}
  const opponents = {}
  for (let i = 0; i < n; i += 1) for (let j = i + 1; j < n; j += 1) partners[[`p${i}`, `p${j}`].sort()] = opponents[[`p${i}`, `p${j}`].sort()] = 0
  for (const r of rows) {
    partners[[r.team_a_p1, r.team_a_p2].sort()] += 1
    partners[[r.team_b_p1, r.team_b_p2].sort()] += 1
    for (const x of [r.team_a_p1, r.team_a_p2]) for (const y of [r.team_b_p1, r.team_b_p2]) opponents[[x, y].sort()] += 1
  }
  return { partners: Object.values(partners), opponents: Object.values(opponents) }
}

test('et valgt antal runder: alle spiller lige meget, og ingen møder den samme igen og igen', () => {
  for (let n = 4; n <= 16; n += 1) {
    const step = fairRoundStep(n)
    const rounds = Math.max(step, Math.ceil(5 / step) * step)
    const rows = buildAmericanoMatchRows('tid', ids(n), rounds)
    assert.equal(new Set(rows.map((r) => r.round_number)).size, rounds, `${n} spillere`)
    const games = ids(n).map((id) => rows.filter((r) => [r.team_a_p1, r.team_a_p2, r.team_b_p1, r.team_b_p2].includes(id)).length)
    assert.equal(Math.min(...games), Math.max(...games), `${n} spillere: ulige antal kampe`)
    const { partners, opponents } = meetingCounts(rows, n)
    const evenPartners = Math.ceil((rounds * (n - benchCountPerRound(n))) / (n * (n - 1)))
    assert.ok(Math.max(...partners) <= evenPartners + 1, `${n} spillere: samme makker ${Math.max(...partners)} gange`)
    const evenOpponents = Math.ceil((2 * rounds * (n - benchCountPerRound(n))) / (n * (n - 1)))
    assert.ok(Math.max(...opponents) <= evenOpponents + 1, `${n} spillere: samme modstander ${Math.max(...opponents)} gange`)
  }
})

test('samme antal spillere og runder giver samme plan, også hvis man trykker start to gange', () => {
  assert.deepEqual(buildAmericanoMatchRows('tid', ids(9), 9), buildAmericanoMatchRows('tid', ids(9), 9))
})
