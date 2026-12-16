import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const src = (rel) => readFile(new URL(`../../${rel}`, import.meta.url), 'utf8');

// Ejeren 16. dec. 2026: knapperne i toplinjen skal være ens. Før var Beskeder en stor
// mørk cirkel, klokken et løst ikon og "Ny besked" en mindre cirkel med kant.
test('Beskeder, klokken og "Ny besked" er den samme runde knap med det samme tal', async () => {
  const header = await src('src/components/ScreenHeader.jsx');
  assert.match(header, /className="pm-header-icon-btn pm-header-chat-btn"/);
  assert.match(header, /className="pm-header-icon-badge"/);

  const bell = await src('src/components/NotificationBell.jsx');
  assert.match(bell, /className="pm-header-icon-btn"/);
  assert.match(bell, /className="pm-header-icon-badge"/);
  assert.doesNotMatch(bell, /const iconBtn = \{/, 'klokken har igen sin egen, anderledes knap');
  assert.doesNotMatch(bell, /color=\{theme\.textMid\}/);

  const inbox = await src('src/components/chat/ChatInbox.jsx');
  assert.match(inbox, /pm-header-icon-btn\$\{composeOpen \? ' is-active' : ''\}/);
  assert.doesNotMatch(inbox, /pm-chat-v2-inbox-compose/);

  const css = await src('src/styles/app-v4.css');
  const rule = /\.pm-header-icon-btn \{([^}]*)\}/.exec(css);
  assert.ok(rule, 'mangler .pm-header-icon-btn');
  assert.match(rule[1], /width: 44px;/);
  assert.match(rule[1], /height: 44px;/);
  assert.match(rule[1], /border-radius: 50%;/);
  assert.match(rule[1], /background: var\(--pm-surface\);/);
  // Den gamle mørke cirkel må ikke komme tilbage.
  assert.doesNotMatch(css, /\.pm-header-chat-btn \{[^}]*background: var\(--pm-text\)/);
});

test('"Baner" på Kampe er en hvid pille med samme højde som de runde knapper', async () => {
  const css = await src('src/styles/kampe-v4.css');
  const rule = /\.pm-kampe-v4 \.pm-kampe-v4-courts \{([^}]*)\}/.exec(css);
  assert.ok(rule);
  assert.match(rule[1], /min-height: 44px;/);
  assert.match(rule[1], /background: var\(--pm-surface\);/);
  // "+ Opret" er væk fra Kampe: Spil-knappen i bundmenuen opretter kampe.
  const bar = await src('src/components/kampe/KampeRedesignToolbar.jsx');
  assert.doesNotMatch(bar, /pm-kampe-v4-create/);
  assert.match(bar, /<span>Baner<\/span>/);
});

test('Rangliste: regionen vælges ved perioden, og toplinjen er som på de andre sider', async () => {
  const s = await src('src/dashboard/RankingTab.jsx');
  assert.match(s, /<ScreenHeader title="Rangliste" back="mobile" \/>/);
  assert.match(s, /className="pm-rank-filter-row"/);
  assert.match(s, /aria-label="Vælg region"/);
  assert.match(s, /<option value="all">Hele landet<\/option>/);
  const css = await src('src/styles/app-v4.css');
  // Usynlig, rigtig <select> oven på pillen. 16 px, så iPhone ikke zoomer ind.
  const sel = /\.pm-select-pill select \{([^}]*)\}/.exec(css);
  assert.ok(sel);
  assert.match(sel[1], /opacity: 0;/);
  assert.match(sel[1], /font-size: 16px;/);
  assert.match(css, /\.pm-select-pill:has\(select:focus-visible\)/);
});
