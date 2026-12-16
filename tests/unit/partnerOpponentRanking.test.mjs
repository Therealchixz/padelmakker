import test from 'node:test';
import assert from 'node:assert/strict';

import { rankPartnerOpponentRelations } from '../../src/lib/partnerOpponentRanking.js';

const person = (userId, partner, opponent) => ({
  userId,
  name: userId,
  asPartner: { games: partner[0], wins: partner[1] },
  asOpponent: { games: opponent[0], wins: opponent[1] },
});

// Før kunne den samme makker stå under både "Vinder mest med" (100 % sejr)
// og "Taber mest med" (0 % nederlag). Det gav ingen mening.
test('ingen står under både "vinder mest" og "taber mest"', () => {
  const all = [person('mads', [1, 1], [0, 0]), person('sofie', [0, 0], [1, 1])];
  const r = rankPartnerOpponentRelations(all);
  assert.deepEqual(r.partners.map((p) => p.userId), ['mads']);
  assert.deepEqual(r.worstPartners, []);
  assert.deepEqual(r.bestOpponents.map((p) => p.userId), ['sofie']);
  assert.deepEqual(r.opponents, []);
});

test('"taber mest" viser kun dem, man har tabt flest kampe med eller mod', () => {
  const all = [
    person('a', [4, 4], [0, 0]),
    person('b', [3, 1], [0, 0]),
    person('c', [2, 0], [0, 0]),
    person('d', [0, 0], [3, 0]),
    person('e', [0, 0], [2, 2]),
  ];
  const r = rankPartnerOpponentRelations(all);
  assert.deepEqual(r.partners.map((p) => p.userId), ['a']);
  assert.deepEqual(r.worstPartners.map((p) => p.userId), ['c', 'b']);
  assert.deepEqual(r.bestOpponents.map((p) => p.userId), ['e']);
  assert.deepEqual(r.opponents.map((p) => p.userId), ['d']);
});

test('tom eller manglende data giver tomme lister', () => {
  const r = rankPartnerOpponentRelations(undefined);
  assert.deepEqual(r, { partners: [], worstPartners: [], opponents: [], bestOpponents: [] });
});
