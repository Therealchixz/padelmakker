import test from 'node:test';
import assert from 'node:assert/strict';
import { swipeGoesBack, swipeIntent, SWIPE_EDGE_PX, SWIPE_TRIGGER_PX } from '../../src/lib/swipeBack.js';

test('kun et tydeligt vandret træk mod højre er "tilbage"', () => {
  assert.equal(swipeIntent(4, 3), 'wait');
  assert.equal(swipeIntent(14, 2), 'swipe');
  assert.equal(swipeIntent(-14, 2), 'no');
  assert.equal(swipeIntent(2, 14), 'no');
  assert.equal(swipeIntent(12, 10), 'no');
});

test('slippet tæller, når cirklen er trukket helt frem, eller ved et hurtigt svirp', () => {
  assert.equal(swipeGoesBack({ dx: SWIPE_TRIGGER_PX, speed: 0 }), true);
  assert.equal(swipeGoesBack({ dx: SWIPE_TRIGGER_PX - 1, speed: 0 }), false);
  assert.equal(swipeGoesBack({ dx: 50, speed: 0.8 }), true);
  assert.equal(swipeGoesBack({ dx: 30, speed: 2 }), false);
});

test('man kan fortryde ved at trække fingeren tilbage igen', () => {
  assert.equal(swipeGoesBack({ dx: 200, speed: -0.4 }), false);
});

test('den yderste kant er telefonens egen', () => {
  assert.ok(SWIPE_EDGE_PX >= 24);
});
