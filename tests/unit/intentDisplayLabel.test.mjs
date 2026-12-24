import test from 'node:test';
import assert from 'node:assert/strict';
import { intentDisplayLabel } from '../../src/lib/platformConstants.js';

test('intentDisplayLabel shows Træning for legacy and canonical keys', () => {
  assert.equal(intentDisplayLabel('træning'), 'Træning');
  assert.equal(intentDisplayLabel('traening'), 'Træning');
  assert.equal(intentDisplayLabel('hygge'), 'Hygge');
});
