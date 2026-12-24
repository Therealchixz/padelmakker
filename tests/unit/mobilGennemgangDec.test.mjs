import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const src = (rel) => readFile(new URL(`../../${rel}`, import.meta.url), 'utf8');

// Mobil-gennemgangen 16. dec. 2026: små rettelser.

test('Hjem viser de samme tal som Profil (kamphistorikken først)', async () => {
  const s = await src('src/dashboard/HomeTab.jsx');
  assert.match(s, /useProfileEloBundle\(user\?\.id, homeEloSyncKey\)/);
  assert.match(s, /const homeMyGames = homeHistStats\?\.games \?\? \(Number\(\(homeProfileFresh \|\| user\)\?\.games_played\) \|\| 0\);/);
  assert.match(s, /const games = homeMyGames;/);
  assert.match(s, /const wins = homeHistStats\?\.wins \?\? \(Number\(pStats\.games_won\) \|\| 0\);/);
});

test('Dine kommende: "Tilmeldt" og intet dobbelt formatnavn', async () => {
  const s = await src('src/dashboard/HomeTab.jsx');
  assert.match(s, /const statusLabel = t\.status === 'playing' \? 'I gang' : r\.accepted === false \? 'Er du med\?' : 'Tilmeldt';/);
  assert.doesNotMatch(s, /\{it\.tag\} · \{it\.title\}<\/span>/);
  assert.match(s, /function homeRowLabel\(it\)/);
  assert.match(s, /if \(tag && name\.includes\(tag\)\) return it\.title;/);
});

test('danske ord i statistikken', async () => {
  for (const f of ['src/dashboard/ProfilTab.jsx', 'src/dashboard/PlayerProfileModal.jsx']) {
    const s = await src(f);
    assert.doesNotMatch(s, /Win %/, `${f} har stadig "Win %"`);
    assert.doesNotMatch(s, /Nuværende stime/, `${f} har stadig "Nuværende stime"`);
  }
  const profil = await src('src/dashboard/ProfilTab.jsx');
  assert.doesNotMatch(profil, /Datakilde: 2v2 kamphistorik/);
});

test('Rangliste: listen er lige så bred som kortet med top 3', async () => {
  const s = await src('src/dashboard/RankingTab.jsx');
  assert.match(s, /margin: '13px 0 0',/);
  assert.doesNotMatch(s, /margin: '13px 18px 0'/);
});

test('chat: niveau-mærket skjules på telefonen, og kortets flade er appens farve', async () => {
  const h = await src('src/components/chat/ChatThreadHeader.jsx');
  assert.match(h, /className="pm-chat-v2-thread-level"/);
  const css = await src('src/styles/app-v4.css');
  assert.match(css, /\.pm-chat-v2-thread-level \{ display: none !important; \}/);
  assert.match(await src('src/styles/kort.css'), /\.pm-map \{[^}]*background: var\(--pm-map-land\);/);
});
