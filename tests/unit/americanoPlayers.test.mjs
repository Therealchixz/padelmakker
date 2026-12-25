import assert from 'node:assert/strict'
import test from 'node:test'
import {
  addAmericanoPlayers, answerAmericanoSeat, asParticipants, findPlayers, namesText, needsLastName, playerNote, tellApart, typedName,
} from '../../src/lib/americanoPlayers.js'

const app = [
  { id: '1', full_name: 'Emma Forsøg' },
  { id: '2', full_name: 'Bo Prøve' },
  { id: '3', name: 'Anne-Mette Eksempel' },
  { id: '4', full_name: 'Emil Prøve' },
]

test('man finder spillere på PadelMakker med begyndelsen af for- eller efternavn', () => {
  const found = (text, taken = new Set()) => findPlayers(app, text, taken).map((p) => p.id)
  assert.deepEqual(found('em'), ['1', '4'])
  assert.deepEqual(found('Emma f'), ['1'])
  assert.deepEqual(found('mette'), ['3'])
  assert.deepEqual(found('prøve'), ['2', '4'])
  assert.deepEqual(found('em', new Set(['1'])), ['4'])
  // Ét bogstav passer til for mange, og "mma" er ikke begyndelsen på noget.
  assert.deepEqual(found('e'), [])
  assert.deepEqual(found('mma'), [])
})

test('to med samme navn kan godt være med (ejeren 25. dec. 2026)', () => {
  const players = [{ name: 'Sofie Krogh', user_id: '1' }, { name: 'Morten' }, { name: 'Åse B' }]
  // Spillere fra appen er altid to forskellige, også når de hedder det samme som én selv.
  assert.equal(needsLastName(players, { name: 'Sofie Krogh', user_id: '2' }), false)
  assert.equal(needsLastName(players, { name: 'Morten', user_id: '3' }), false)
  // Har man skrevet både for- og efternavn, er der ikke mere at spørge om.
  assert.equal(needsLastName(players, { name: 'sofie krogh' }), false)
  // Kun et fornavn, en anden også har: så hjælper det at skrive efternavnet med.
  assert.equal(needsLastName(players, { name: ' morten ' }), true)
  assert.equal(needsLastName(players, { name: 'Emma' }), false)
})

test('hedder to helt det samme, får de et tal, så man kan kende dem fra hinanden', () => {
  const names = (...list) => tellApart(list.map((display_name, i) => ({ id: String(i), display_name }))).map((p) => p.display_name)
  assert.deepEqual(names('Sofie Krogh', 'Mads Holm', 'sofie krogh'), ['Sofie Krogh 1', 'Mads Holm', 'sofie krogh 2'])
  assert.deepEqual(names('Morten', 'Morten 2', 'Morten'), ['Morten 1', 'Morten 2', 'Morten 3'])
  assert.deepEqual(names('Slettet spiller', 'Slettet spiller'), ['Slettet spiller', 'Slettet spiller'])
  assert.deepEqual(names('Mads Holm', 'Mads Kjær'), ['Mads Holm', 'Mads Kjær'])
})

test('et navn med små bogstaver får store, men ellers bliver det, som man skrev det', () => {
  assert.equal(typedName('  morten   b '), 'Morten B')
  assert.equal(typedName('McCoy'), 'McCoy')
  assert.equal(typedName('   '), '')
})

test('det, der står under navnet', () => {
  assert.equal(playerNote({ is_guest: true, accepted: true }), 'Uden appen')
  assert.equal(playerNote({ is_guest: false, accepted: false }), 'Har ikke svaret')
  assert.equal(playerNote({ is_guest: false, accepted: true }), '')
  assert.equal(playerNote({}), '')
  assert.equal(namesText(['Bo']), 'Bo')
  assert.equal(namesText(['Bo', 'Emma', 'Tina']), 'Bo, Emma og Tina')
})

test('kortet viser venner uden appen som gæster', () => {
  assert.deepEqual(
    asParticipants([{ name: 'Emma', user_id: '1' }, { name: 'Morten' }]).map((p) => [p.display_name, p.is_guest]),
    [['Emma', false], ['Morten', true]],
  )
})

test('spillere sendes med id og venner uden appen kun med navn', async () => {
  const calls = []
  const client = { rpc: async (name, args) => { calls.push([name, args]); return { data: { success: true, added: 2 }, error: null } } }
  await addAmericanoPlayers(client, 't1', [{ name: 'Emma', user_id: '1', note: 'x' }, { name: 'Morten' }])
  await answerAmericanoSeat(client, 't1', false)
  assert.deepEqual(calls, [
    ['add_americano_players', { p_tournament_id: 't1', p_players: [{ user_id: '1' }, { name: 'Morten' }] }],
    ['answer_americano_seat', { p_tournament_id: 't1', p_yes: false }],
  ])
})

test('et nej fra databasen bliver til en dansk forklaring', async () => {
  const says = (error) => ({ rpc: async () => ({ data: { success: false, error }, error: null }) })
  await assert.rejects(addAmericanoPlayers(says('tournament_full'), 't1', []), /Der er ikke plads til flere/)
  await assert.rejects(answerAmericanoSeat(says('noget_nyt'), 't1', true), /Det lykkedes ikke\. Prøv igen/)
})
