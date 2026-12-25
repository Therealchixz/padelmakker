import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import { pushPolicy } from '../../supabase/functions/dispatch-push/pushRules.js';
import { notificationKampeTarget } from '../../src/lib/kampeFocusNavigation.js';
import {
  KAMPE_ENTITY_NOTIFICATION_TYPES,
  KAMPE_NOTIFICATION_TYPES,
} from '../../src/lib/kampeNotificationTypes.js';
const root = join(dirname(fileURLToPath(import.meta.url)), '../..');

function readSrc(relPath) {
  return readFileSync(join(root, relPath), 'utf8');
}

test('invitationer og beskeder til admin har deres egen regel og ringer', () => {
  for (const [type, channel] of Object.entries({
    match_invite: 'invitation',
    americano_invite: 'invitation',
    team_invite: 'liga',
    team_invite_accepted: 'liga',
    team_invite_declined: 'liga',
    result_error_report: 'admin',
    user_report: 'admin',
    system_flag: 'admin',
  })) {
    const policy = pushPolicy(type);
    assert.equal(policy.channel, channel, type);
    assert.equal(policy.sendPush, true, type);
    assert.equal(policy.silent, false, type);
  }
});

test('americano_invite is a Kampe entity notification with push enabled', () => {
  assert.ok(KAMPE_ENTITY_NOTIFICATION_TYPES.includes('americano_invite'));
  assert.ok(KAMPE_NOTIFICATION_TYPES.includes('americano_invite'));
  const policy = pushPolicy('americano_invite');
  assert.equal(policy.channel, 'invitation');
  assert.equal(policy.sendPush, true);
});

test('americano_invite notifications deep-link to Americano in Kampe', () => {
  const target = notificationKampeTarget({
    type: 'americano_invite',
    entity_type: 'americano',
    entity_id: 'tour-uuid-1',
    match_id: null,
  });
  assert.deepEqual(target, { format: 'americano', focusId: 'tour-uuid-1' });
});

test('InviteToMatchModal uses americano_invite with entity context', () => {
  const src = readSrc('src/dashboard/InviteToMatchModal.jsx');
  // Scoped til selve americano-notifikationskaldet, så en regression der
  // dropper entity-konteksten fra kaldet fanges (ikke bare et hel-fils-match).
  assert.match(
    src,
    /createNotification\(\s*invitee\.id,\s*'americano_invite'[\s\S]*?\{\s*entityType:\s*'americano',\s*entityId:\s*item\.id\s*\}/,
  );
});

test('InviteToMatchModal still uses match_invite for 2v2 matches', () => {
  const src = readSrc('src/dashboard/InviteToMatchModal.jsx');
  // Scoped til selve match-notifikationskaldet: match_invite skal sendes med kampens id.
  assert.match(
    src,
    /sendMatchInvite\(\{ inviteeId: invitee\.id, senderName, match: item \}\)/,
  );
  assert.match(readSrc('src/lib/matchInvite.js'), /createNotification\(inviteeId, 'match_invite', title, body, match\.id\)/);
});

test('indberetninger og hold-invitationer skrives i klokken af databasen, og så ringer den selv', () => {
  // Appen kalder kun funktionen. Den skriver til modtagerne, og push_outbox.sql lægger rækkerne i køen.
  assert.match(readSrc('src/lib/resultErrorReports.js'), /rpc\('submit_result_error_report'/);
  assert.match(readSrc('src/lib/userModeration.js'), /report_user/);
  const liga = readSrc('src/dashboard/LigaTab.jsx');
  for (const fn of ['notify_league_invite', 'notify_league_invite_accepted', 'notify_league_invite_declined']) assert.ok(liga.includes(`'${fn}'`), fn);
});

test('klokken henter selv igen, og en række er først glemt, når den er slettet', () => {
  const src = readSrc('src/components/NotificationBell.jsx');
  const dismiss = readSrc('src/lib/notificationDismissStorage.js');
  assert.match(src, /\.eq\("user_id", userId\)/);
  assert.match(src, /loadSeqRef/);
  assert.match(src, /realtimeInstanceRef/);
  assert.match(src, /loadRef\.current/);
  assert.match(src, /deleteNotificationsForUser/);
  assert.match(dismiss, /addDismissedIds/);
  assert.match(dismiss, /\.delete\(\)/);
  const deleteHelper = dismiss.slice(dismiss.indexOf('export async function deleteNotificationsForUser'));
  const dismissCall = deleteHelper.indexOf('addDismissedIds(userId, deleted)');
  const deleteCall = deleteHelper.indexOf('.delete()');
  assert.ok(dismissCall > deleteCall, 'addDismissedIds should run after successful delete');
});

test('AuthContext profile load retries and exposes profileLoadError', () => {
  const auth = readSrc('src/lib/AuthContext.jsx');
  const platform = readSrc('src/padelmakker-platform.jsx');
  const bootstrap = readSrc('src/lib/profileBootstrap.js');
  const policy = readSrc('src/lib/profileBootstrapPolicy.js');
  assert.match(auth, /profileLoadError/);
  assert.match(auth, /loadOrCreateProfileResult/);
  assert.match(policy, /shouldCreateProfileOnFetchStatus/);
  assert.match(bootstrap, /shouldCreateProfileOnFetchStatus\(timed\.status\)/);
  assert.match(auth, /setProfileLoadError\(true\)/);
  assert.match(platform, /Kunne ikke hente din profil/);
  assert.match(platform, /refreshProfile/);
});

test('kan telefonen ikke gemmes, siger appen det i stedet for at vise "til"', () => {
  const src = readSrc('src/lib/pushNotifications.js');
  assert.match(src, /rpc\('save_push_subscription'/);
  assert.match(src, /saveSubscription\(subscription, userId\)\) \? 'granted' : 'db_error'/);
  assert.match(readSrc('src/lib/usePushDevice.js'), /return result === 'granted' \? '' : FAILED\[result\] \|\| 'Det lykkedes ikke\. Prøv igen\.'/);
});

test('ingen kan få serveren til at sende en besked til en anden telefon', () => {
  // Før kunne appen bede send-push om at ringe til andre, og serveren skulle gætte, om det var i orden.
  // Nu kan kun databasen, og beskeden er altid den, der står i klokken.
  const old = readSrc('supabase/functions/send-push/index.ts');
  assert.doesNotMatch(old, /sendNotification|createClient/);
  const sql = readSrc('supabase/sql/push_outbox.sql');
  assert.match(sql, /REVOKE ALL ON public\.push_outbox FROM PUBLIC, anon, authenticated;/);
  assert.match(sql, /FUNCTION public\.send_test_push\(\)[\s\S]*?auth\.uid\(\)/);
});

test('migration drops duplicate notification RPC overloads', () => {
  const sql = readSrc('supabase/migrations_archive/20260520193932_drop_duplicate_notification_rpc_overloads.sql');
  assert.match(sql, /DROP FUNCTION IF EXISTS public\.create_notification_for_user\(uuid, text, text, text, uuid\)/);
  assert.match(sql, /DROP FUNCTION IF EXISTS public\.create_notifications_for_users\(uuid\[\], text, text, text, uuid\)/);
});

test('migration SQL allows external match and americano invites', () => {
  const sql = readSrc('supabase/migrations_archive/20260520193927_notification_invite_push_fixes.sql');
  assert.match(sql, /p_type = 'match_invite'/);
  assert.match(sql, /p_type = 'americano_invite'/);
  assert.match(sql, /admin_ids/);
  assert.match(sql, /notify_title/);
});

test('admin reports badge uses open queue only, not unread bell duplicates', () => {
  const src = readSrc('src/lib/userModeration.js');
  assert.match(src, /badges\.reports = Number\(openReports\)/);
  assert.doesNotMatch(src, /badges\.reports = Math\.max/);
  assert.match(src, /dismissAdminUserReportNotificationsIfQueueEmpty/);
});

test('marking user report reviewed clears stale user_report notifications when queue empty', () => {
  const adminSrc = readSrc('src/dashboard/AdminTab.jsx');
  assert.match(adminSrc, /dismissAdminUserReportNotificationsIfQueueEmpty/);
  assert.match(adminSrc, /nextStatus !== 'open'/);
});
