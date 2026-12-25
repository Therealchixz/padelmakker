import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ONBOARDING_MISSING_FIELD_IDS,
  resolveOnboardingFieldIdFromMissing,
} from '../../src/lib/formValidationScroll.js';

test('resolveOnboardingFieldIdFromMissing maps first missing label', () => {
  assert.equal(resolveOnboardingFieldIdFromMissing(['gyldig e-mail', 'gyldig fødselsdato']), 'onb-email');
  assert.equal(resolveOnboardingFieldIdFromMissing([]), null);
  assert.equal(resolveOnboardingFieldIdFromMissing(null), null);
});

test('ONBOARDING_MISSING_FIELD_IDS covers step requirements', () => {
  assert.equal(ONBOARDING_MISSING_FIELD_IDS.niveau, 'onb-level-section');
  assert.equal(ONBOARDING_MISSING_FIELD_IDS.region, 'onb-region');
  assert.equal(ONBOARDING_MISSING_FIELD_IDS.by, 'onb-city');
  assert.equal(ONBOARDING_MISSING_FIELD_IDS['accept af vilkår og privatlivspolitik'], 'onb-terms');
});
