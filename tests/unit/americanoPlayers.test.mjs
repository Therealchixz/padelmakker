import assert from 'node:assert/strict'
import test from 'node:test'
import {
  addAmericanoPlayers, answerAmericanoSeat, asParticipants, findPlayers, namesText, playerNote, sameName, typedName,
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

test('to med samme navn kan ikke kendes fra hinanden i stillingen', () => {
  const players = [{ name: 'Morten' }, { name: 'Åse B' }]
  assert.equal(sameName(players, ' morten ')?.name, 'Morten')
  assert.equal(sameName(players, 'åse b')?.name, 'Åse B')
  assert.equal(sameName(players, 'Morten K'), null)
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
