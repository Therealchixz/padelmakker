import test from 'node:test';
import assert from 'node:assert/strict';
import {
  NOTIFICATION_PUSH_CHANNELS, allPush, normalizeNotificationPrefs, pushChoice, pushChoiceLabel, quietHoursLabel,
} from '../../src/lib/notificationPreferences.js';

const kinds = NOTIFICATION_PUSH_CHANNELS.filter(({ id }) => id !== 'system');

test('uden et valg er alt slået til, og tips kommer hver uge', () => {
  for (const raw of [null, {}, { push: 'vrøvl', reactivationOpenMatches: 'hourly', pushLevel: 'meget' }]) {
    const prefs = normalizeNotificationPrefs(raw);
    assert.equal(prefs.pushLevel, 'all');
    assert.equal(prefs.reactivationOpenMatches, 'weekly');
    assert.deepEqual(prefs.push, allPush());
    assert.deepEqual(prefs.email, { kampe: true, opdagelse: true });
  }
});

test('gyldige valg bliver stående', () => {
  assert.equal(normalizeNotificationPrefs({ reactivationOpenMatches: 'daily' }).reactivationOpenMatches, 'daily');
  assert.equal(normalizeNotificationPrefs({ reactivationOpenMatches: 'off' }).reactivationOpenMatches, 'off');
  assert.equal(normalizeNotificationPrefs({ pushLevel: 'important' }).pushLevel, 'important');
  assert.equal(normalizeNotificationPrefs({ email: { kampe: false } }).email.kampe, false);
});

test('linjen "Hvad du får" siger, hvad man har valgt', () => {
  const label = (raw) => pushChoiceLabel(normalizeNotificationPrefs(raw), kinds);
  assert.equal(label(null), 'Alt');
  assert.equal(label({ pushLevel: 'important' }), 'Kun det vigtige');
  assert.equal(label({ push: { chat: false } }), '5 af 6 slags');
  // Driftbeskeder ser kun admin, så de må ikke tælle med hos andre.
  assert.equal(label({ push: { system: false } }), 'Alt');
  assert.equal(pushChoice(normalizeNotificationPrefs({ push: { liga: false } }), kinds), 'own');
});

test('linjen "Stille om natten" viser timerne', () => {
  assert.equal(quietHoursLabel(normalizeNotificationPrefs(null).quietHours), 'Kl. 22–7');
  assert.equal(quietHoursLabel({ enabled: false, start: 22, end: 7 }), 'Fra');
});
