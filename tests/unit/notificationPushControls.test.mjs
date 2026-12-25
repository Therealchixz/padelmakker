import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { shouldExplainIosPushRequiresHomeScreen } from '../../src/lib/iosInstallPrompt.js';

const dir = dirname(fileURLToPath(import.meta.url));
const read = (rel) => readFileSync(join(dir, rel), 'utf8');

test('slået fra: ét roligt tilbud øverst. Slået til: ingenting at vise', () => {
  const offer = read('../../src/components/PushOffer.jsx');
  assert.match(offer, /state !== 'off' && state !== 'denied' && state !== 'install'\)\) return null;/);
  assert.match(offer, /'Slå til' : 'Sådan gør du'/);
  const hook = read('../../src/lib/usePushDevice.js');
  assert.match(hook, /shouldExplainIosPushRequiresHomeScreen\(\)\) return 'install'/);
  // Kommer man tilbage fra telefonens indstillinger, opdager siden det selv.
  assert.match(hook, /addEventListener\('visibilitychange', again\)/);
});

test('Android får en lille, gennemsigtig figur i stedet for en hvid firkant', () => {
  assert.match(read('../../public/sw.js'), /badge: '\/badge-96\.png'/);
  const png = readFileSync(join(dir, '../../public/badge-96.png'));
  assert.equal(png.readUInt32BE(16), 96);
  assert.equal(png[25], 6, 'farve med gennemsigtighed');
});

test('iOS-Safari uden hjemmeskærm skal stadig få forklaring', () => {
  const ios = read('../../src/lib/iosInstallPrompt.js');
  assert.match(ios, /shouldExplainIosPushRequiresHomeScreen/);
  assert.equal(typeof shouldExplainIosPushRequiresHomeScreen, 'function');
});
