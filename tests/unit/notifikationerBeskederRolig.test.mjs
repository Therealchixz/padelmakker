import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  groupNotifications, notificationAnswer, notificationIds, notificationSections, notificationTime, notificationTitle,
} from '../../src/lib/notificationLook.js';

const src = (rel) => readFile(new URL(`../../${rel}`, import.meta.url), 'utf8');
// Kl. 14 i Danmark.
const NOW = Date.parse('2026-12-25T13:00:00Z');
const at = (iso) => new Date(iso).toISOString();

test('Notifikationer: ét kort pr. dag, ét ikon pr. linje og ingen skraldespand eller hjælpetekst', async () => {
  const s = await src('src/components/NotificationList.jsx');
  assert.match(s, /<SwipeToDelete key=\{n\.id\} onDelete=\{\(\) => onDelete\(n\)\}/);
  assert.doesNotMatch(s, /Trash2|Svip til venstre|→/);
  assert.match(await src('src/pages/NotifikationerPage.jsx'), /message="Vil du slette alle notifikationer\?"/);
  // Vigtig tekst ("Der er 1 ledig plads") blev før klippet af efter én linje.
  assert.match(await src('src/styles/notifikationer.css'), /-webkit-line-clamp: 2;/);
});

test('delt op efter dansk dag, nyeste først', () => {
  const rows = ['2026-12-25T08:00:00Z', '2026-12-24T23:30:00Z', '2026-12-24T22:30:00Z', '2026-12-20T10:00:00Z', '2026-12-10T10:00:00Z']
    .map((iso, i) => ({ id: `n${i}`, type: 'match_join', created_at: at(iso) }));
  const sections = notificationSections(rows, NOW);
  assert.deepEqual(sections.map((s) => [s.title, s.rows.map((r) => r.id).join()]), [
    ['I dag', 'n0,n1'], // 23.30 UTC er efter midnat i Danmark
    ['I går', 'n2'],
    ['De seneste 7 dage', 'n3'],
    ['Tidligere', 'n4'],
  ]);
  assert.deepEqual(notificationSections([], NOW), []);
});

test('tiden siger noget nyt under overskriften', () => {
  assert.equal(notificationTime(at('2026-12-25T12:48:00Z'), NOW), '12 min');
  assert.equal(notificationTime(at('2026-12-24T18:30:00Z'), NOW), '19:30');
  assert.equal(notificationTime(at('2026-12-23T18:30:00Z'), NOW), '2 dage');
  assert.equal(notificationTime(at('2026-12-01T12:00:00Z'), NOW), '3 uger');
  assert.equal(notificationTime('vrøvl', NOW), '');
});

test('kun det, der venter på et svar, har en knap', () => {
  const fresh = { created_at: at('2026-12-25T12:00:00Z'), read: false };
  assert.equal(notificationAnswer({ ...fresh, type: 'match_invite' }, NOW), 'Se kampen');
  assert.equal(notificationAnswer({ ...fresh, type: 'match_proposal' }, NOW), 'Bekræft');
  assert.equal(notificationAnswer({ ...fresh, type: 'result_submitted' }, NOW), 'Bekræft');
  assert.equal(notificationAnswer({ ...fresh, type: 'match_join' }, NOW), '');
  assert.equal(notificationAnswer({ ...fresh, type: 'match_invite', read: true }, NOW), '');
  assert.equal(notificationAnswer({ type: 'match_proposal', read: false, created_at: at('2026-11-25T12:00:00Z') }, NOW), '', 'fristen er gået');
});

test('ikonet i listen gør symbolet bagest i titlen overflødigt', () => {
  assert.equal(notificationTitle('Kampen er aflyst ❌'), 'Kampen er aflyst');
  assert.equal(notificationTitle('Kamp i morgen 🎾 '), 'Kamp i morgen');
  assert.equal(notificationTitle('De andre venter på dit svar ⏳'), 'De andre venter på dit svar');
  assert.equal(notificationTitle('Din ELO er steget til 1.047'), 'Din ELO er steget til 1.047');
  assert.equal(notificationTitle('Hold 2'), 'Hold 2');
  assert.equal(notificationTitle(null), '');
});

test('beskeder i samme kamps chat er én linje', () => {
  const rows = groupNotifications([
    { id: 'a', type: 'match_chat', match_id: 'm1', read: false, created_at: at('2026-12-25T12:00:00Z') },
    { id: 'b', type: 'match_join', match_id: 'm1', read: false },
    { id: 'c', type: 'match_chat', match_id: 'm1', read: true },
    { id: 'd', type: 'match_chat', match_id: null, entity_type: 'americano', read: false },
  ]);
  assert.equal(rows.length, 3);
  assert.deepEqual(notificationIds(rows[0]), ['a', 'c']);
  assert.equal(rows[0].unreadCount, 1);
  assert.equal(rows[0].read, false);
  assert.deepEqual(notificationIds(rows[1]), ['b']);
});

test('Slet titter ikke frem i kortets runde hjørner', async () => {
  const css = await src('src/styles/app-v4.css');
  assert.match(css, /\.pm-swipe-action \{[^}]*opacity: 0;/);
  assert.match(css, /\.pm-swipe-row\.is-aaben \.pm-swipe-action, \.pm-swipe-action:focus-visible \{ opacity: 1;/);
  assert.match(await src('src/components/SwipeToDelete.jsx'), /classList\.toggle\('is-aaben', x !== 0\)/);
});

test('Beskeder: én liste med streger, ikke kort inde i kortet', async () => {
  const s = await src('src/components/chat/ChatInbox.jsx');
  assert.doesNotMatch(s, /boxShadow: '0 2px 8px rgba\(0,0,0,0\.07\)'/);
  assert.doesNotMatch(s, /maxWidth: 190/);
  const css = await src('src/styles/app-v4.css');
  assert.match(css, /\.pm-chat-v2-inbox-row:last-child \{ border-bottom: 0; \}/);
  const dash = await src('src/dashboard/DashboardPage.jsx');
  assert.match(dash, /const moreTabIds = \["mere", "ranking", "profil", "admin"\];/);
});
