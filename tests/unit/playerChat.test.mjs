import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  playerChatPath,
  playerChatSearch,
  playerChatState,
  getCachedChatPartner,
} from '../../src/lib/playerChat.js';

test('playerChatPath og state giver partner-snapshot uden at lukke profil først', () => {
  assert.equal(playerChatSearch('abc'), 'med=abc');
  assert.equal(playerChatPath('abc'), '/dashboard/beskeder?med=abc');
  const state = playerChatState({ id: 'abc', full_name: 'Kevin Jensen', avatar: '🎾' });
  assert.equal(state.chatPartner.full_name, 'Kevin Jensen');
  assert.equal(getCachedChatPartner('abc').full_name, 'Kevin Jensen');
});

test('Send besked fra profil lukker ikke arket før chatten er klar', () => {
  const profil = readFileSync('src/dashboard/PlayerProfileModal.jsx', 'utf8');
  assert.match(profil, /onClick=\{\(\) => openPlayerChat\(navigate, pRef\)\}/);

  const makkere = readFileSync('src/dashboard/MakkereTab.jsx', 'utf8');
  assert.doesNotMatch(makkere, /setViewPlayer\(null\);\s*navigate\(`\/dashboard\/beskeder/);

  const home = readFileSync('src/dashboard/HomeTab.jsx', 'utf8');
  assert.doesNotMatch(home, /setViewPlayer\(null\);\s*setTab\("beskeder"/);

  const kampe = readFileSync('src/dashboard/KampeTab.jsx', 'utf8');
  assert.doesNotMatch(kampe, /setViewPlayer\(null\);\s*navigate\(`\/dashboard\/beskeder/);

  const chatList = readFileSync('src/components/chat/ChatMessageList.jsx', 'utf8');
  assert.match(chatList, /loading && messages\.length === 0/);

  const besked = readFileSync('src/dashboard/BeskedTab.jsx', 'utf8');
  // Samtalen læses fra lageret i første billede, og "henter" vises kun, når den aldrig er hentet.
  assert.match(besked, /useChatThread\(threadKey\)/);
  assert.match(besked, /loading=\{!threadLoaded && !threadFailed\}/);
  assert.match(besked, /profiles\[selectedId\] \|\| getCachedChatPartner\(selectedId\)/);
});
