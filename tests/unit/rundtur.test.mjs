import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { tourSteps } from '../../src/lib/tourSteps.js';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const all = (dir) => readdirSync(new URL(`../../${dir}`, import.meta.url), { recursive: true })
  .filter((f) => /\.(jsx|tsx)$/.test(String(f)))
  .map((f) => read(join(dir, String(f))))
  .join('\n');

const variants = [true, false].flatMap((isMobile) => ['ask', 'install', null].map((push) => ({ isMobile, push })));

test('rundturen er kort: højst syv trin med én eller to sætninger', () => {
  for (const v of variants) {
    const steps = tourSteps(v);
    assert.ok(steps.length <= 7, `${steps.length} trin`);
    assert.equal(new Set(steps.map((s) => s.id)).size, steps.length);
    for (const s of steps) {
      assert.ok(s.title && s.description, s.id);
      if (s.id !== 'push-install') assert.ok(s.description.length <= 110, `${s.id}: ${s.description.length} tegn`);
    }
  }
});

test('hvert trin åbner en side og peger på noget, der findes', () => {
  const src = all('src');
  for (const v of variants) {
    for (const s of tourSteps(v)) {
      assert.ok(['hjem', 'kampe', 'makkere', 'mere'].includes(s.tab), `${s.id} har ingen side`);
      if (!s.selector) continue;
      const name = /^\[data-tour="([\w-]+)"\]$/.exec(s.selector)?.[1];
      assert.ok(name, s.selector);
      const menu = /^(mobile-tab|tab)-(\w+)$/.exec(name);
      const found = src.includes(`data-tour="${name}"`) || (menu && src.includes(`data-tour={\`${menu[1]}-\${t.id}\`}`));
      assert.ok(found, `${name} findes ikke i appen`);
    }
  }
});

test('telefonen spørges kun, når den kan svare', () => {
  const ids = (push) => tourSteps({ isMobile: true, push }).map((s) => s.id);
  assert.ok(ids('ask').includes('push-notifications'));
  assert.ok(!ids(null).some((id) => id.startsWith('push')));
  // iPhone uden for hjemmeskærmen: sig hvordan, i stedet for at bede om noget, der ikke kan lade sig gøre.
  assert.deepEqual(ids('install').filter((id) => id.startsWith('push')), ['push-install']);
  const dash = read('src/dashboard/DashboardPage.jsx');
  assert.match(dash, /shouldExplainIosPushRequiresHomeScreen\(\)\s*\? 'install'/);
  assert.match(dash, /getPushPermission\(\) === 'default' \? 'ask' : null/);
  // "Nej tak" lukker uden at spørge. Kun "Ja tak" (finishTour) spørger telefonen.
  assert.match(dash, /onSkip=\{closeTour\}/);
  assert.equal((dash.match(/subscribeToPush\(/g) || []).length, 1);
});

test('skærmlæsere hører, hvad trinnet hedder, og farverne kommer fra designet', () => {
  assert.match(read('src/components/GuidedTourOverlay.jsx'), /aria-label=\{step\.title\}/);
  assert.doesNotMatch(read('src/components/GuidedTourOverlay.jsx'), /rgba\(|#[0-9a-f]{3,6}/i);
});

test('bundmenuen følger med på telefonen', () => {
  const dash = read('src/dashboard/DashboardPage.jsx');
  assert.match(read('src/components/MobileBottomNav.jsx'), /data-tour="mobile-tab-spil"/);
  assert.match(dash, /hideMobileBottomNavForKampeDetail[\s\S]*isKampeDetailRoute\(location\.pathname\)/);
  // Chatten ligger oven på indbakken i hele skærmen, så menuen skal ikke fjernes under den.
  assert.doesNotMatch(dash, /hideMobileBottomNavForChat/);
  assert.match(dash, /const active = isNavTabActive\(t\.id\)/);
});
