/**
 * Beskeder, der når frem (dec. 2026). Målt 23. dec.: 0 af decembers 81 beskeder var markeret læst,
 * og kun 2 af 57 nye spillere havde slået beskeder til på telefonen.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { NEWS_NOTIFICATION_TYPES, saveNotificationsRead, unreadNewsIds } from '../../src/lib/notificationNews.js';
import { IOS_HOME_SCREEN_STEPS } from '../../src/lib/iosInstallPrompt.js';
import { KAMPE_CHAT_NOTIFICATION_TYPE } from '../../src/lib/kampeNotificationTypes.js';
import { isActionableProposalNotification } from '../../src/lib/playIntentUtils.js';

const read = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');

test('kun nyheder er læst, når man åbner klokken', () => {
  const rows = [
    { id: 'a', type: 'open_matches_weekly', read: false },
    { id: 'b', type: 'match_watch_match', read: false },
    { id: 'c', type: 'makker_suggestion', read: true },
    { id: 'd', type: 'match_invite', read: false },
    { id: 'e', type: 'match_chat', read: false },
    { id: 'f', type: 'result_submitted', read: false },
    { id: 'g', type: 'match_proposal', read: false },
  ];
  assert.deepEqual(unreadNewsIds(rows), ['a', 'b']);
  assert.deepEqual(unreadNewsIds(undefined), []);
});

test('noget, der venter på svar, må aldrig være en nyhed', () => {
  for (const type of NEWS_NOTIFICATION_TYPES) {
    assert.notEqual(type, KAMPE_CHAT_NOTIFICATION_TYPE);
    assert.equal(isActionableProposalNotification(type), false, type);
    assert.doesNotMatch(type, /invite|result|cancel|updated/, type);
  }
});

function fakeClient(result) {
  const calls = [];
  const q = { update: (v) => (calls.push(v), q), in: (c, v) => (calls.push([c, v]), q), eq: async (c, v) => (calls.push([c, v]), result) };
  return { calls, from: (t) => (calls.push(t), q) };
}

test('en besked vises først som læst, når det er gemt', async () => {
  const ok = fakeClient({ error: null });
  assert.equal(await saveNotificationsRead(ok, 'u1', ['a']), true);
  assert.deepEqual(ok.calls, ['notifications', { read: true }, ['id', ['a']], ['user_id', 'u1']]);
  assert.equal(await saveNotificationsRead(fakeClient({ error: { message: 'nej' } }), 'u1', ['a']), false);
  assert.equal(await saveNotificationsRead(fakeClient({ error: null }), 'u1', []), false);
  for (const f of ['src/components/NotificationBell.jsx', 'src/pages/NotifikationerPage.jsx']) {
    assert.match(read(f), /if \(!\(await saveNotificationsRead\(supabase, userId, ids\)\)\) return;/, f);
    assert.match(read(f), /const seenNow = useSeenNews\(/, f);
  }
});

test('beskeder på telefonen tilbydes, hvor en ny spiller mangler en kamp', () => {
  const home = read('src/dashboard/HomeTab.jsx');
  assert.match(home, /'Få besked, når der kommer en kamp' : 'Få besked, hvis din kamp ændres'/);
  assert.equal(home.match(/\{homeOpenMatchesSection\}\s*\{homePush\}/g)?.length, 2, 'telefon og computer');
  assert.doesNotMatch(home, /iosInstallPrompt/, 'den gule iPhone-boks øverst er væk');
  assert.match(read('src/dashboard/KampeTab.jsx'), /openItems\.length === 0 && !filterHides \? \(\s*<PushNudge/);
});

test('telefonen spørges med det samme efter trykket', () => {
  const s = read('src/lib/pushNotifications.js');
  const body = s.slice(s.indexOf('export async function subscribeToPush'));
  assert.ok(body.indexOf('requestPermission()') < body.indexOf('serviceWorker.register'), 'iPhone viser ikke spørgsmålet, hvis noget venter foran');
});

test('vejledningen til hjemmeskærmen er ens og passer til nye iPhones', () => {
  assert.match(IOS_HOME_SCREEN_STEPS, /tre prikker/);
  for (const f of ['src/components/PushNudge.jsx', 'src/components/NotificationPushControls.jsx', 'src/dashboard/DashboardPage.jsx']) {
    assert.match(read(f), /IOS_HOME_SCREEN_STEPS/, f);
    assert.doesNotMatch(read(f), /nederst i Safari|ikonet\s+nederst/, f);
  }
  assert.match(read('src/pages/InstallAppPage.jsx'), /tre prikker/);
});
