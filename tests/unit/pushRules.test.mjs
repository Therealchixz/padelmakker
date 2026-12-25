/**
 * Beskeder på telefonen (ejeren 25. dec. 2026: "får dem, der skal have notifikationer, dem?").
 * Databasen lægger hver besked i en kø, og dispatch-push sender den efter reglerne i pushRules.js.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  PUSH_POLICIES, blockedByPrefs, buildPush, decidePush, isImportantPush, pushPath, pushPolicy, pushTag, pushTtlSeconds, quietUntil, retryAt,
} from '../../supabase/functions/dispatch-push/pushRules.js';
import { resolveNotificationClickTarget } from '../../src/lib/notificationClickTarget.js';
import { NOTIFICATION_PUSH_CHANNELS } from '../../src/lib/notificationPreferences.js';
import { KAMPE_NOTIFICATION_TYPES } from '../../src/lib/kampeNotificationTypes.js';
import { isPushOwner, pushSyncPlan } from '../../src/lib/pushDevice.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const read = (p) => readFileSync(join(root, p), 'utf8');
const sql = read('supabase/sql/push_outbox.sql');
const HOUR = 3600 * 1000;
const DAY = 24 * HOUR;
// Vintertid: kl. 14 og kl. 23.30 i Danmark.
const NOON = Date.parse('2026-12-25T13:00:00Z');
const NIGHT = Date.parse('2026-12-25T22:30:00Z');
const at = (ms) => new Date(ms).toISOString();
const row = (type, more = {}) => ({ id: 'n1', type, title: 'T', body: 'B', match_id: 'm1', unread: 1, prefs: null, ...more });

test('alle typer, Kampe kender, har en regel, og hver regel hører til en kontakt i indstillingerne', () => {
  for (const type of KAMPE_NOTIFICATION_TYPES) assert.ok(PUSH_POLICIES[type], `${type} mangler en regel`);
  const switches = new Set([...NOTIFICATION_PUSH_CHANNELS.map((c) => c.id), 'admin', 'elo']);
  for (const type of Object.keys(PUSH_POLICIES)) assert.ok(switches.has(pushPolicy(type).channel), `${type}: ${pushPolicy(type).channel}`);
});

test('det, man skal svare på eller regne med, ringer', () => {
  for (const type of [
    'direct_message', 'match_chat', 'match_invite', 'americano_invite', 'match_proposal', 'match_proposal_reminder', 'team_invite',
    'result_submitted', 'match_cancelled', 'match_updated', 'americano_cancelled', 'league_cancelled', 'match_proposal_confirmed',
    'match_proposal_declined', 'match_join', 'match_reminder', 'tournament_reminder', 'makker_suggestion', 'match_watch_match',
    'growth_campaign_winner', 'system_flag', 'result_error_report', 'user_report',
  ]) {
    const policy = pushPolicy(type);
    assert.equal(policy.sendPush, true, type);
    assert.equal(policy.silent, false, type);
  }
});

test('tilbud og ukendte typer kommer uden lyd, og ELO kommer slet ikke', () => {
  for (const type of ['open_matches_weekly', 'seeking_player', 'noget_nyt']) assert.equal(pushPolicy(type).silent, true, type);
  assert.deepEqual(decidePush(row('elo_change'), NOON), { action: 'skip', reason: 'in_app_only' });
});

test('brugerens valg gælder: fra, kun det vigtige og hver kontakt for sig', () => {
  assert.equal(blockedByPrefs(null, 'match_join'), null);
  assert.equal(blockedByPrefs({ pushLevel: 'off' }, 'match_cancelled'), 'push_level');
  assert.equal(blockedByPrefs({ pushLevel: 'important' }, 'match_join'), 'push_level');
  assert.equal(blockedByPrefs({ pushLevel: 'important' }, 'match_cancelled'), null);
  assert.equal(blockedByPrefs({ pushLevel: 'important' }, 'match_reminder'), null);
  assert.equal(blockedByPrefs({ push: { chat: false } }, 'direct_message'), 'user_prefs');
  assert.equal(blockedByPrefs({ push: { system: false } }, 'user_report'), 'user_prefs');
  assert.equal(blockedByPrefs({ reactivationOpenMatches: 'off' }, 'open_matches_weekly'), 'user_prefs');
  assert.equal(blockedByPrefs({ pushLevel: 'off' }, 'push_test'), null, 'testen siger altid, om telefonen virker');
  assert.equal(isImportantPush('direct_message'), false);
});

test('læst, slettet eller overhalet: ingen besked', () => {
  assert.equal(decidePush(row('match_invite', { is_read: true }), NOON).reason, 'read');
  assert.equal(decidePush(row('match_invite', { gone: true }), NOON).reason, 'deleted');
  assert.equal(decidePush(row('match_invite', { still_open: false }), NOON).reason, 'closed');
  assert.equal(decidePush(row('match_reminder', { starts_at: at(NOON - 1) }), NOON).reason, 'started');
  assert.equal(decidePush(row('match_watch_match', { is_full: true }), NOON).reason, 'full');
  assert.equal(decidePush(row('match_full', { is_full: true }), NOON).action, 'send');
  assert.equal(decidePush(row('result_nudge', { has_result: true }), NOON).reason, 'has_result');
  assert.equal(decidePush(row('match_cancelled', { still_open: false, starts_at: at(NOON - HOUR) }), NOON).action, 'send', 'en aflysning skal altid frem');
});

test('om natten venter beskeden til morgen i stedet for at forsvinde', () => {
  const morning = Date.parse('2026-12-26T06:00:00Z');
  for (const type of ['match_invite', 'direct_message', 'match_join', 'result_submitted', 'match_watch_match']) {
    assert.deepEqual(decidePush(row(type, { starts_at: at(NIGHT + 40 * HOUR) }), NIGHT), { action: 'wait', reason: 'quiet_hours', until: morning }, type);
  }
  assert.equal(quietUntil(null, NOON), null);
  assert.equal(quietUntil({ quietHours: { enabled: false } }, NIGHT), null);
  assert.equal(quietUntil({ quietHours: { enabled: true, start: 23, end: 8 } }, NIGHT), morning + HOUR);
  assert.equal(quietUntil({ quietHours: { start: 21, end: 21 } }, NIGHT), null);
});

test('om natten ringer kun det, man ellers ville opdage for sent', () => {
  const early = { starts_at: at(Date.parse('2026-12-26T07:00:00Z')) };
  const evening = { starts_at: at(Date.parse('2026-12-26T18:00:00Z')) };
  assert.equal(decidePush(row('match_cancelled', early), NIGHT).action, 'send');
  assert.equal(decidePush(row('match_reminder', early), NIGHT).action, 'send');
  assert.equal(decidePush(row('match_cancelled', evening), NIGHT).action, 'wait');
  assert.equal(decidePush(row('match_watch_match', early), NIGHT).action, 'wait', 'tilbud ringer aldrig om natten');
  assert.equal(decidePush(row('match_cancelled', { match_id: null }), NIGHT).action, 'send', 'slettet kamp: tiden er ukendt');
});

test('en slukket telefon får beskeden, når den tændes, men ikke efter kampens start', () => {
  assert.equal(pushTtlSeconds(row('match_cancelled', { starts_at: at(NOON + HOUR) }), NOON), 3 * 86400);
  assert.equal(pushTtlSeconds(row('direct_message'), NOON), 86400);
  assert.equal(pushTtlSeconds(row('match_reminder', { starts_at: at(NOON + HOUR) }), NOON), 3600);
  assert.equal(pushTtlSeconds(row('match_invite', { starts_at: at(NOON + 30 * DAY) }), NOON), 3 * 86400);
});

test('en aflysning kan ikke blive skubbet væk af en anden besked om samme kamp', () => {
  assert.notEqual(pushTag(row('match_cancelled')), pushTag(row('match_updated')));
  assert.notEqual(pushTag(row('match_updated', { id: 'a' })), pushTag(row('match_updated', { id: 'b' })));
  assert.equal(pushTag(row('match_join', { id: 'a' })), pushTag(row('match_join', { id: 'b' })), 'tilmeldinger samles');
  assert.notEqual(pushTag(row('direct_message', { sender_id: 'x' })), pushTag(row('direct_message', { sender_id: 'y' })));
});

const ENTITY = {
  makker_suggestion: { match_id: null, entity_type: 'profile', entity_id: 'p1' },
  match_proposal: { match_id: null, entity_type: 'match_proposal', entity_id: 'f1' },
  match_proposal_reminder: { match_id: null, entity_type: 'match_proposal', entity_id: 'f1' },
  match_proposal_declined: { match_id: null, entity_type: 'match_proposal', entity_id: 'f1' },
  tournament_reminder: { match_id: null, entity_type: 'americano', entity_id: 'a1' },
  growth_campaign_winner: { match_id: null },
  open_matches_weekly: { match_id: null },
  result_error_report: { match_id: 'm1' },
  user_report: { match_id: null },
};
const fixture = (type) => row(type, ENTITY[type]
  || (type.startsWith('americano_') ? { match_id: null, entity_type: 'americano', entity_id: 'a1' }
    : /^(league|team)_/.test(type) ? { match_id: null, entity_type: 'league', entity_id: 'l1' } : {}));

test('et tryk på telefonen fører samme sted hen som et tryk i klokken', () => {
  const own = new Set(['direct_message', 'push_test', 'elo_change', 'welcome', 'system_flag']);
  const rows = Object.keys(PUSH_POLICIES).filter((t) => !own.has(t)).map(fixture);
  rows.push(
    row('match_chat', { match_id: null, entity_type: 'americano', entity_id: 'a1' }),
    row('match_chat', { match_id: null, entity_type: 'league', entity_id: 'l1' }),
    row('open_matches_weekly', { match_id: null, entity_type: 'makkere' }),
  );
  for (const r of rows) {
    assert.equal(pushPath(r), resolveNotificationClickTarget({ ...r, created_at: at(Date.now()) }, { isAdmin: true })?.path, `${r.type} ${r.entity_type || ''}`);
  }
  assert.equal(pushPath(row('direct_message', { sender_id: 's1' })), '/dashboard/beskeder?med=s1');
});

test('beskeden bærer side, tal og lyd med, og flere chatbeskeder tælles sammen', () => {
  const { payload, options } = buildPush(row('direct_message', { title: 'Anna', body: 'Hej', sender_id: 's1', same_unread: 3, unread: 7 }), { origin: 'https://x.dk', now: NOON });
  assert.equal(payload.web_push, 8030);
  assert.equal(payload.notification.navigate, 'https://x.dk/dashboard/beskeder?med=s1');
  assert.equal(payload.notification.app_badge, 7);
  assert.equal(payload.title, 'Anna · 3 nye beskeder');
  assert.equal(payload.silent, false);
  assert.equal(options.urgency, 'high');
  assert.equal(buildPush(row('direct_message'), { origin: 'https://x.dk', soft: true }).payload.silent, true);
});

test('går det galt, prøves der igen op til fem gange', () => {
  assert.deepEqual([1, 2, 3, 4, 5].map((n) => retryAt(n, 0)), [60000, 240000, 540000, 960000, null]);
});

test('databasen sender selv: nye og fornyede beskeder, og beskeder mellem to spillere', () => {
  assert.match(sql, /AFTER INSERT ON public\.notifications\s+REFERENCING NEW TABLE AS new_rows/);
  assert.match(sql, /AFTER UPDATE ON public\.notifications\s+REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows/);
  assert.match(sql, /WHERE n\.created_at > o\.created_at/);
  assert.match(sql, /AFTER INSERT ON public\.messages/);
  // Går køen i stykker, må det ikke vælte det, brugeren er i gang med.
  for (const name of ['notification_added', 'notification_renewed', 'message_added']) {
    const fn = sql.slice(sql.indexOf(`FUNCTION public.trg_push_outbox_${name}`));
    assert.match(fn.slice(0, fn.indexOf('$function$;')), /EXCEPTION WHEN OTHERS THEN\s+RAISE WARNING/, name);
  }
});

test('køen kan ikke røres af brugerne, og de ser kun deres egen', () => {
  assert.match(sql, /REVOKE ALL ON public\.push_outbox FROM PUBLIC, anon, authenticated;/);
  assert.match(sql, /FOR SELECT TO authenticated USING \(user_id = \(SELECT auth\.uid\(\)\)\)/);
  for (const fn of ['push_outbox_kick()', 'claim_push_outbox(integer)', 'push_outbox_tick()', 'tidy_old_notifications()']) {
    assert.ok(sql.includes(`REVOKE ALL ON FUNCTION public.${fn} FROM PUBLIC, anon, authenticated;`), fn);
  }
});

test('appen sender ikke selv til andres telefoner længere', () => {
  const files = readdirSync(join(root, 'src'), { recursive: true }).filter((f) => /\.(jsx?|tsx?)$/.test(f)).map((f) => `src/${f}`);
  for (const f of files) assert.doesNotMatch(read(f), /functions\/v1\/send-push|sendPushNotificationsForUsers|sendMatchNoticePushes/, f);
  assert.equal(existsSync(join(root, 'src/lib/pushDelivery.js')), false);
  // En gammel app, der stadig er åben, får et pænt svar, men sender ingenting.
  assert.doesNotMatch(read('supabase/functions/send-push/index.ts'), /web-push|push_subscriptions/);
  for (const fn of ['send-reminders', 'send-reactivation']) assert.doesNotMatch(read(`supabase/functions/${fn}/index.ts`), /web-push/);
});

test('kun databasens egne kald kan få dispatch-push til at sende', () => {
  const fn = read('supabase/functions/dispatch-push/index.ts');
  assert.match(fn, /key", "reminder_cron_secret"/);
  assert.match(fn, /provided !== cfg\.value\) return jsonResponse\(\{ error: "Unauthorized" \}, 401\)/);
  assert.ok(fn.indexOf('"Unauthorized"') < fn.indexOf('claim_push_outbox"'));
});

test('de, der før intet hørte, får besked: fjernet fra Americano og liga, og et forslag, der løb ud', () => {
  assert.match(sql, /AFTER DELETE ON public\.americano_participants/);
  assert.match(sql, /AFTER DELETE ON public\.league_teams/);
  assert.match(sql, /'match_proposal_declined', 'Kampen blev ikke til noget'/);
  const late = sql.slice(sql.indexOf('FUNCTION public.respond_to_match_proposal'));
  assert.match(late, /PERFORM public\.expire_stale_play_intents\(\);/);
});

test('oprydningen rører ikke tilbud fra de sidste syv dage, for de styrer, hvor mange man får', () => {
  const fn = sql.slice(sql.indexOf('FUNCTION public.tidy_old_notifications'));
  assert.match(fn, /n\.type IN \('match_watch_match', 'seeking_player'\) AND n\.created_at < now\(\) - interval '7 days'/);
  assert.match(fn, /'makker_suggestion'[^)]*\)\s+AND n\.created_at < now\(\) - interval '14 days'/);
  assert.doesNotMatch(fn.slice(0, fn.indexOf('$function$;')), /DELETE FROM/);
});

test('telefonen følger den, der er logget ind', () => {
  assert.equal(pushSyncPlan('anna', 'anna'), 'save');
  assert.equal(pushSyncPlan('ud:anna', 'anna'), 'save', 'logger man selv ind igen, er de slået til');
  assert.equal(pushSyncPlan('ud:anna', 'emma'), 'none');
  assert.equal(pushSyncPlan('anna', 'emma'), 'release', 'Anna loggede aldrig ud');
  assert.equal(pushSyncPlan('fra', 'anna'), 'none', 'slår man fra, forbliver det fra');
  assert.equal(pushSyncPlan(null, 'anna'), 'check');
  assert.equal(isPushOwner('anna', 'emma'), false);
  assert.equal(isPushOwner(null, 'emma'), true);

  const auth = read('src/lib/AuthContext.jsx');
  const out = auth.slice(auth.indexOf('const signOut = async'));
  assert.ok(out.indexOf('releasePushBeforeSignOut') < out.indexOf('supabase.auth.signOut()'), 'mens man endnu er logget ind');
  // Før slog en gammel kode beskeder til igen, hver gang appen åbnede.
  assert.doesNotMatch(read('src/dashboard/DashboardPage.jsx'), /permission !== 'granted'\) return undefined;\s*subscribeToPush/);
});

test('trykket åbner den side, serveren har valgt, og kun sider i appen', () => {
  const sw = read('public/sw.js');
  assert.match(sw, /data: \{ path: data\.path \}/);
  assert.match(sw, /\^\\\/dashboard/);
});
