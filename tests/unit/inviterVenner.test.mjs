/** Ejeren 16. dec. 2026: "Invitér makkere" på Profil og Find makker deler et link til appen. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const src = (p) => readFile(new URL(`../../${p}`, import.meta.url), 'utf8');

test('Profil og Find makker har "Invitér makkere", som deler linket til /opret', async () => {
  const mere = await src('src/dashboard/MereTab.jsx');
  assert.match(mere, /label="Invitér makkere"/);
  assert.match(mere, /shareResultToastMessage\(await shareInviteFriendToApp\(\)\)/);
  const makker = await src('src/dashboard/MakkereTab.jsx');
  assert.match(makker, /className="pm-makker-invite"/);
  assert.match(makker, /shareResultToastMessage\(await shareInviteFriendToApp\(\)\)/);
  const dash = await src('src/dashboard/DashboardPage.jsx');
  assert.match(dash, /onLogout=\{onLogout\}\s*showToast=\{showToast\}/);
  const share = await src('src/lib/shareUtils.js');
  assert.match(share, /export async function shareInviteFriendToApp\(\) \{\s*const url = absoluteUrl\('\/opret'\);/);
  const css = await src('src/styles/makker-map.css');
  assert.match(css, /\.pm-makker-invite \{[\s\S]*?border-radius: var\(--pm-radius-lg\);/);
  assert.match(css, /\.pm-makker-invite-btn \{[\s\S]*?min-height: 44px;[\s\S]*?border-radius: var\(--pm-radius-pill\);/);
});
