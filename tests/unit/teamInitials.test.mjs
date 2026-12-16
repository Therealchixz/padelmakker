import test from 'node:test';
import assert from 'node:assert/strict';

import { teamInitials } from '../../src/lib/teamInitials.js';

test('holdets forbogstaver springer tegn som & over', () => {
  assert.equal(teamInitials('Kragh & Dam'), 'KD');
  assert.equal(teamInitials('Smash Brothers'), 'SB');
  assert.equal(teamInitials('  toppen af nord '), 'TA');
  assert.equal(teamInitials('🎾 Bandeja + Bande'), 'BB');
  assert.equal(teamInitials(''), '?');
  assert.equal(teamInitials(null), '?');
});
