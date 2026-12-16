import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const src = (rel) => readFile(new URL(`../../${rel}`, import.meta.url), 'utf8');

// Ejeren 16. dec. 2026: "Americano og Liga bruger en anden slags kort end 2v2. De kunne
// se ens ud." Alle tre lister på Kampe bygger nu på det samme kort (EventListCard).
test('2v2, Americano og Liga bruger det samme kort', async () => {
  const files = [
    'src/components/kampe/KampeMatchListCard.jsx',
    'src/features/americano/AmericanoListCard.tsx',
    'src/dashboard/LigaOverview.jsx',
  ];
  for (const f of files) {
    const s = await src(f);
    assert.match(s, /import \{[^}]*EventListCard[^}]*\} from '[./]+(components\/kampe\/|)EventListCard'/, `${f} importerer ikke EventListCard`);
    assert.match(s, /<EventListCard\b/, `${f} bruger ikke EventListCard`);
  }
  const am = await src('src/features/americano/AmericanoListCard.tsx');
  // Det mørke format-bånd øverst på Americano-kortet er væk.
  assert.doesNotMatch(am, /linear-gradient\(135deg, var\(--pm-navy-deep\)/);
  assert.match(am, /<ListSlots/);
  const liga = await src('src/dashboard/LigaOverview.jsx');
  assert.doesNotMatch(liga, /pm-lh-open|pm-lh-row/);
  assert.match(liga, /label="Tilmeld dit hold" onClick=\{onSignUp\}/);
});

test('kortet: Enter på knappen inde i kortet åbner ikke også kortet', async () => {
  const s = await src('src/components/kampe/EventListCard.jsx');
  assert.match(s, /if \(e\.target !== e\.currentTarget\) return;/);
  assert.match(s, /e\.stopPropagation\(\); onClick\(\);/);
});

test('2v2 i gang: ingen "2880 min spillet", når en kamp aldrig blev afsluttet', async () => {
  const s = await src('src/components/kampe/KampeMatchListCard.jsx');
  assert.match(s, /const LIVE_MINUTES_MAX = 180;/);
  assert.match(s, /return mins <= LIVE_MINUTES_MAX \? mins : null;/);
});

test('Americano: forklaringen står under listen, som på 2v2', async () => {
  const s = await src('src/features/americano/AmericanoTab.tsx');
  const list = s.indexOf('<div className="pm-kampe-v2-list">');
  const help = s.indexOf('<div className="pm-help-box"');
  assert.ok(list > 0 && help > list, 'forklaringen står før listen');
});

test('fælles kort-stil: pladsfelter, neutralt mærke og status i egen kolonne', async () => {
  const css = await src('src/styles/app-v4.css');
  assert.match(css, /\.pm-list-slots \{/);
  assert.match(css, /\.pm-list-slots > span\.is-mine \{[^}]*var\(--pm-lime\)/);
  assert.match(css, /\.pm-kampe-v2-list-meta-chip--neutral \{/);
  assert.match(css, /\.pm-kampe-v2-list-card-top > \.pm-kampe-v2-list-badges \{ grid-column: 3; \}/);
});
