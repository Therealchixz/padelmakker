import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { notificationCtaLabel } from '../../src/lib/notificationCta.js';

const src = (rel) => readFile(new URL(`../../${rel}`, import.meta.url), 'utf8');

test('Notifikationer: samme rolige rækker som klokken, ingen skraldespand på hver', async () => {
  const s = await src('src/pages/NotifikationerPage.jsx');
  assert.doesNotMatch(s, /Trash2/);
  assert.doesNotMatch(s, /Tryk for at markere som læst/);
  assert.doesNotMatch(s, /'Tryk for at åbne →'/);
  assert.match(s, /<SwipeToDelete key=\{n\.id\} onDelete=\{\(\) => void deleteNotif\(n\)\}/);
  assert.match(s, /className="pm-notif-v4-item" onClick=\{\(\) => void openNotif\(n\)\}/);
  assert.match(s, /Svip til venstre for at slette/);
  assert.match(s, /message="Vil du slette alle notifikationer\?"/);
  // Klokken og siden bruger den samme tekst til knappen.
  const bell = await src('src/components/NotificationBell.jsx');
  assert.match(bell, /const ctaLabel = notificationCtaLabel;/);
});

test('knap-teksten er i bydeform og siger hvad der sker', () => {
  assert.equal(notificationCtaLabel({ type: 'match_chat' }, { kind: 'kampe' }, { format: 'padel' }), 'Åbn chatten →');
  assert.equal(notificationCtaLabel({ type: 'match_join' }, { kind: 'kampe' }, { format: 'padel' }), 'Gå til kampen →');
  assert.equal(notificationCtaLabel({ type: 'league_started' }, { kind: 'kampe' }, { format: 'liga' }), 'Åbn ligaen →');
  assert.equal(notificationCtaLabel({ type: 'result_submitted' }, { kind: 'kampe' }, { format: 'padel' }), 'Se resultatet →');
});

test('Beskeder: én liste med streger, ikke kort inde i kortet', async () => {
  const s = await src('src/components/chat/ChatInbox.jsx');
  assert.doesNotMatch(s, /boxShadow: '0 2px 8px rgba\(0,0,0,0\.07\)'/);
  assert.doesNotMatch(s, /maxWidth: 190/);
  const css = await src('src/styles/app-v4.css');
  assert.match(css, /\.pm-chat-v2-inbox-row:last-child \{ border-bottom: 0; \}/);
  const dash = await src('src/dashboard/DashboardPage.jsx');
  assert.match(dash, /const moreTabIds = \["mere", "baner", "ranking", "profil", "admin"\];/);
});
