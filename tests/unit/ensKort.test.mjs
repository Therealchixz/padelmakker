import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const src = (rel) => readFile(new URL(`../../${rel}`, import.meta.url), 'utf8');

// Ejeren 16. og 22. dec. 2026: alle lister på Kampe bygger på det samme kort (KampeCard).
test('2v2, Americano, Liga og Mine kampe bruger det samme kort', async () => {
  const files = [
    'src/components/kampe/KampeMatchListCard.jsx',
    'src/features/americano/AmericanoListCard.tsx',
    'src/dashboard/LigaOverview.jsx',
    'src/components/kampe/MineKampe.jsx',
  ];
  for (const f of files) {
    const s = await src(f);
    assert.match(s, /import \{[^}]*KampeCard[^}]*\} from '[./]+(components\/kampe\/|)KampeCard'/, `${f} importerer ikke KampeCard`);
    assert.match(s, /<KampeCard\b/, `${f} bruger ikke KampeCard`);
  }
  const liga = await src('src/dashboard/LigaOverview.jsx');
  assert.doesNotMatch(liga, /pm-lh-open|pm-lh-row/);
  assert.match(liga, /\{ label: 'Tilmeld hold', onClick: onSignUp \}/);
});

test('kortet: knappen ligger ikke inde i kortets egen knap, så ét tryk gør én ting', async () => {
  const s = await src('src/components/kampe/KampeCard.jsx');
  const open = s.slice(s.indexOf('className="pm-kc-open"'), s.indexOf('</button>'));
  assert.doesNotMatch(open, /pm-kc-cta|<button/);
  const css = await src('src/styles/kampe-liste.css');
  // Hele kortet åbner kampen; den rigtige knap ligger ovenpå fladen.
  assert.match(css, /\.pm-kc-open::after \{[^}]*inset: 0/);
  assert.match(css, /\.pm-kc-cta \{[^}]*z-index: 1/);
});

test('2v2 i gang: ingen "2880 min spillet", når en kamp aldrig blev afsluttet', async () => {
  const s = await src('src/components/kampe/KampeMatchListCard.jsx');
  assert.match(s, /const LIVE_MINUTES_MAX = 180;/);
  assert.match(s, /return mins <= LIVE_MINUTES_MAX \? mins : null;/);
});

test('Americano: forklaringen står under listen, som på 2v2', async () => {
  const s = await src('src/features/americano/AmericanoTab.tsx');
  const list = s.indexOf('<KampeDayList items={openAmericanos}');
  const help = s.indexOf('<HelpBox title="Sådan fungerer Americano');
  assert.ok(list > 0 && help > list, 'forklaringen står før listen');
});
