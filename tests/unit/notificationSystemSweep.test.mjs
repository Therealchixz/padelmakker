import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import { PUSH_POLICIES, pushPath, pushPolicy } from '../../supabase/functions/dispatch-push/pushRules.js';
import { notificationKind } from '../../src/lib/notificationLook.js';
import { resolveNotificationClickTarget } from '../../src/lib/notificationClickTarget.js';
import { KAMPE_NOTIFICATION_TYPES } from '../../src/lib/kampeNotificationTypes.js';
import { isProposalNotification } from '../../src/lib/playIntentUtils.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const read = (rel) => readFileSync(join(root, rel), 'utf8');

/** direct_message og push_test står ikke i klokken: de har Beskeder og knappen "Send en test". */
const POLICY_TYPES = Object.keys(PUSH_POLICIES).filter((type) => type !== 'direct_message' && type !== 'push_test');

/** Typer brugeren forventer at kunne åbne. */
const MUST_OPEN = {
  match_invite: 'kampe-focus',
  match_join: 'kampe-focus',
  match_full: 'kampe-focus',
  // Det, der er aflyst, har ingen side længere: gå til listen.
  match_cancelled: 'kampe-list',
  match_chat: 'kampe-focus',
  match_reminder: 'kampe-focus',
  result_submitted: 'kampe-focus',
  result_confirmed: 'kampe-focus',
  seeking_player: 'kampe-focus',
  match_watch_match: 'kampe-focus',
  americano_invite: 'kampe-focus',
  americano_full: 'kampe-focus',
  americano_started: 'kampe-focus',
  americano_completed: 'kampe-focus',
  americano_cancelled: 'kampe-list',
  league_cancelled: 'kampe-list',
  americano_spot_open: 'kampe-focus',
  league_full: 'kampe-focus',
  league_started: 'kampe-focus',
  league_completed: 'kampe-focus',
  team_invite: 'kampe-focus',
  team_invite_accepted: 'kampe-focus',
  team_invite_declined: 'kampe-focus',
  tournament_reminder: 'kampe-focus',
  makker_suggestion: 'makker',
  match_proposal: 'proposal-popup',
  match_proposal_reminder: 'proposal-popup',
  match_proposal_declined: 'home',
  match_proposal_confirmed: 'kampe-focus',
  open_matches_weekly: 'kampe-list',
  elo_change: 'profile',
  result_error_report: 'admin',
  user_report: 'admin',
  growth_campaign_winner: 'home',
};

/** Skal ringe på låseskærmen — ikke stille in-app-only. */
const MUST_BE_AUDIBLE = [
  'match_invite',
  'americano_invite',
  'match_cancelled',
  'result_submitted',
  'makker_suggestion',
  'match_watch_match',
  'match_proposal',
  'match_proposal_reminder',
  'match_proposal_confirmed',
  'team_invite',
  'americano_cancelled',
  'match_reminder',
  'tournament_reminder',
  'growth_campaign_winner',
  'system_flag',
  'result_error_report',
  'user_report',
];

function fixtureFor(type) {
  if (type === 'makker_suggestion') {
    return { type, entity_type: 'profile', entity_id: 'profile-1' };
  }
  if (isProposalNotification(type) || type === 'match_proposal_confirmed') {
    return {
      type,
      entity_type: 'match_proposal',
      entity_id: 'proposal-1',
      match_id: type === 'match_proposal_confirmed' ? 'match-1' : null,
    };
  }
  if (type.startsWith('americano_') || type === 'tournament_reminder') {
    return { type, entity_type: 'americano', entity_id: 'am-1' };
  }
  if (type.startsWith('league_') || type.startsWith('team_')) {
    return { type, entity_type: 'league', entity_id: 'lg-1' };
  }
  if (type === 'result_error_report' || type === 'user_report') {
    return { type };
  }
  if (type === 'open_matches_weekly' || type === 'elo_change' || type === 'growth_campaign_winner' || type === 'welcome' || type === 'system_flag' || type === 'result_nudge') {
    return { type };
  }
  return { type, match_id: 'match-1' };
}

test('alle policy-typer har en klik-destination (eller er bevidst in-app-only)', () => {
  const inAppOnly = new Set(['welcome', 'system_flag', 'result_nudge']);
  const missing = [];
  for (const type of POLICY_TYPES) {
    const target = resolveNotificationClickTarget(fixtureFor(type), { isAdmin: true });
    if (MUST_OPEN[type]) {
      assert.equal(
        target?.kind,
        MUST_OPEN[type],
        `${type} skulle åbne som ${MUST_OPEN[type]}, fik ${target?.kind || 'null'} (${target?.path || '-'})`,
      );
      assert.ok(target?.path?.startsWith('/dashboard'), `${type} path ${target?.path}`);
    } else if (!inAppOnly.has(type) && !target) {
      missing.push(type);
    }
  }
  assert.deepEqual(missing, [], `Typer uden klik-destination: ${missing.join(', ')}`);
});

test('låseskærm-typer er hørbare (silent:false, sendPush:true)', () => {
  for (const type of MUST_BE_AUDIBLE) {
    const policy = pushPolicy(type);
    assert.equal(policy.sendPush, true, `${type} sendPush`);
    assert.equal(policy.silent, false, `${type} silent`);
  }
});

test('ukendte typer forbliver stille som default — ikke et nyt lock-screen-hul', () => {
  const policy = pushPolicy('brand_new_type');
  assert.equal(policy.silent, true);
  assert.equal(policy.sendPush, true);
});

test('klokken og siden viser den samme liste, og hver type har sit eget ikon', () => {
  for (const file of ['src/components/NotificationBell.jsx', 'src/pages/NotifikationerPage.jsx']) assert.match(read(file), /<NotificationList\s/, file);
  assert.match(read('src/components/NotificationList.jsx'), /resolveNotificationClickTarget\(n, \{ isAdmin \}\)/);
  const plain = POLICY_TYPES.filter((type) => notificationKind(type) === 'other');
  assert.deepEqual(plain.filter((type) => type !== 'welcome'), [], 'typer uden ikon');
});

test('man kan slå notifikationer til fra klokken og siden og fra igen under indstillinger', () => {
  for (const file of ['src/components/NotificationBell.jsx', 'src/pages/NotifikationerPage.jsx']) {
    assert.match(read(file), /<PushOffer /, file);
    assert.match(read(file), /\/dashboard\/notifikationer\/indstillinger/, file);
  }
  const settings = read('src/pages/NotificationSettingsPage.jsx');
  assert.match(settings, /device\.turnOn\(\)/);
  assert.match(settings, /device\.turnOff\(\)/);
});

test('kamp-forslag åbner popup, ikke kun Hjem', () => {
  const target = resolveNotificationClickTarget({
    type: 'match_proposal',
    entity_id: 'abc-123',
  });
  assert.equal(target.kind, 'proposal-popup');
  assert.equal(target.path, '/dashboard/hjem?forslag=abc-123');
  const panel = read('src/components/PlayIntentPanel.jsx');
  assert.match(panel, /parseProposalFocusId/);
  assert.match(panel, /ariaLabel="Bekræft jeres kamp"/);
});

test('makker-besked åbner profilen', () => {
  const target = resolveNotificationClickTarget({
    type: 'makker_suggestion',
    entity_id: 'kevin-id',
  });
  assert.equal(target.path, '/dashboard/makkere?profile=kevin-id');
  assert.equal(resolveNotificationClickTarget({ type: 'makker_suggestion' }), null);
});

test('SQL ringer telefonen, også når ingen sidder i appen', () => {
  const sql = read('supabase/sql/push_outbox.sql');
  const reminders = read('supabase/functions/send-reminders/index.ts');
  assert.match(sql, /CREATE TRIGGER trg_push_outbox_notification_added/);
  assert.match(sql, /functions\/v1\/dispatch-push/);
  assert.match(reminders, /match_proposal_reminder/);
  assert.match(reminders, /\.from\("notifications"\)/, 'påmindelsen skrives i klokken, og så ringer databasen');
});

test('et tryk på låseskærmen åbner forslaget og makkeren', () => {
  assert.equal(pushPath({ type: 'match_proposal', entity_type: 'match_proposal', entity_id: 'f1' }), '/dashboard/hjem?forslag=f1');
  assert.equal(pushPath({ type: 'makker_suggestion', entity_type: 'profile', entity_id: 'p1' }), '/dashboard/makkere?profile=p1');
  // iPhone åbner siden fra selve beskeden, Android fra appens hjælper i baggrunden.
  assert.match(read('public/sw.js'), /data: \{ path: data\.path \}/);
  assert.match(read('supabase/functions/dispatch-push/index.ts'), /buildPush\(/);
});

test('Kampe-typer ligger i policy, så de ikke falder tilbage til stille default', () => {
  for (const type of KAMPE_NOTIFICATION_TYPES) {
    assert.ok(POLICY_TYPES.includes(type), `${type} mangler i pushRules`);
  }
});

test('createNotification sender altid entity-args (ingen RPC-overload)', () => {
  const src = read('src/lib/notifications.js');
  assert.match(src, /p_entity_type: entityType/);
  assert.match(src, /p_entity_id: entityId/);
  assert.doesNotMatch(src, /if \(!entityType \|\| !entityId\) return \{\}/);
});
