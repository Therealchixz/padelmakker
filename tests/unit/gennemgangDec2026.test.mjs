/**
 * Den store gennemgang (ejeren 22. dec. 2026): fejl, der ikke må komme igen.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseMatchiScheduleHtml } from '../../padelmakker-server/matchiSchedule.js';
import { copenhagenTodayYmd } from '../../src/lib/matchDisplayUtils.js';
import { mapUserFacingError } from '../../src/lib/userFacingErrors.js';
import { blockedByPrefs, isImportantPush } from '../../supabase/functions/dispatch-push/pushRules.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const read = (p) => readFileSync(join(root, p), 'utf8');
const migrationsDir = join(root, 'supabase/migrations');
const migration = (suffix) => readFileSync(join(migrationsDir, readdirSync(migrationsDir).find((f) => f.endsWith(suffix))), 'utf8');
const cheat = migration('_gennemgang_dec2026_snydesikring.sql');
const brake = migration('_notifikationer_bremse_pr_besked.sql');

function sourceFiles(dir) {
  return readdirSync(join(root, dir), { withFileTypes: true }).flatMap((e) => {
    const p = `${dir}/${e.name}`;
    if (e.isDirectory()) return sourceFiles(p);
    return /\.(jsx?|tsx?)$/.test(e.name) ? [p] : [];
  });
}

test('et nyt resultat er altid ubekræftet, og databasen bestemmer holdene', () => {
  const fn = cheat.slice(cheat.indexOf('FUNCTION public.guard_match_result_insert'), cheat.indexOf('CREATE TRIGGER trg_guard_match_result_insert'));
  assert.match(fn, /NEW\.confirmed := false;/);
  assert.match(fn, /NEW\.confirmed_by := NULL;/);
  for (const col of ['team1_player1_id', 'team1_player2_id', 'team2_player1_id', 'team2_player2_id']) {
    assert.match(fn, new RegExp(`NEW\\.${col} := v_team[12]\\[[12]\\];`));
  }
  assert.match(cheat, /BEFORE INSERT ON public\.match_results/);
});

test('kampe og resultater kan kun læses, når man er logget ind', () => {
  assert.match(cheat, /CREATE POLICY "Alle kan se kampe" ON public\.matches\s+FOR SELECT TO authenticated/);
  assert.match(cheat, /CREATE POLICY "Alle kan se resultater" ON public\.match_results\s+FOR SELECT TO authenticated/);
});

test('en aflyst kamp kan ikke genåbnes ved at forlade den', () => {
  assert.equal(cheat.split("v_status IN ('in_progress', 'completed', 'cancelled')").length - 1, 2);
});

test('bremsen på notifikationer tæller én gang pr. besked', () => {
  const many = brake.slice(brake.indexOf('FUNCTION public.create_notifications_for_users'));
  assert.ok(many.indexOf('_notification_call_guard') < many.indexOf('FOREACH v_uid'), 'bremsen skal ligge før løkken');
  assert.match(many, /IF v_per_recipient THEN\s+PERFORM public\._notification_call_guard/);
  assert.match(brake, /REVOKE ALL ON FUNCTION public\._create_notification_core\([^)]*\) FROM PUBLIC, anon, authenticated;/);
});

test('"mangler 1 spiller": pausen måles på sendte beskeder, ikke på feltet appen selv sætter', () => {
  const guard = brake.slice(brake.indexOf('FUNCTION public._notification_call_guard'), brake.indexOf('FUNCTION public.create_notification_for_user('));
  assert.match(guard, /FROM public\.notifications n[\s\S]*interval '30 minutes'/);
  assert.doesNotMatch(guard, /seeking_player_notified_at/);
});

test('en gæst på kampen stopper ikke beskeden til de andre', () => {
  const sql = migration('_besked_om_kamp_med_gaest.sql');
  const fn = sql.slice(sql.indexOf('CREATE OR REPLACE'));
  const lists = fn.match(/<> ALL \(\s*SELECT mp\.user_id[\s\S]*?\)/g);
  assert.equal(lists.length, 2);
  for (const list of lists) assert.match(list, /mp\.user_id IS NOT NULL/);
});

test('push på serveren følger brugerens hovedvalg', () => {
  for (const type of ['match_invite', 'match_cancelled', 'match_updated', 'result_submitted', 'match_reminder', 'match_proposal']) {
    assert.equal(isImportantPush(type), true, type);
    assert.equal(blockedByPrefs({ pushLevel: 'important' }, type), null, type);
    assert.equal(blockedByPrefs({ pushLevel: 'off' }, type), 'push_level', type);
  }
  assert.equal(blockedByPrefs({ pushLevel: 'important' }, 'match_watch_match'), 'push_level');
  assert.match(read('supabase/functions/dispatch-push/index.ts'), /decidePush\(/);
});

test('mailens tekst kommer fra databasen, ikke fra den, der kalder', () => {
  const mail = read('supabase/functions/send-discovery-email/index.ts');
  assert.match(mail, /\.select\("user_id, title, body"\)/);
  assert.doesNotMatch(mail, /payload\?\.(title|body)/);
});

test('en SMS, som Twilio har taget imod, er ikke en fejl', () => {
  const sms = read('supabase/functions/send-auth-sms/index.ts');
  assert.match(sms, /failedStatuses = \['failed', 'undelivered', 'canceled'\]/);
});

test('lange chats viser de nyeste beskeder', () => {
  for (const [file, name] of [
    ['src/lib/matchChatUtils.js', 'fetchMatchMessages'],
    ['src/lib/leagueTeamChatUtils.js', 'fetchLeagueTeamMessages'],
    ['src/lib/americanoChatUtils.js', 'fetchAmericanoMessages'],
    ['src/lib/chatUtils.js', 'fetchMessages'],
  ]) {
    const src = read(file);
    const fn = src.slice(src.indexOf(`function ${name}(`));
    const body = fn.slice(0, fn.indexOf('\n}'));
    assert.match(body, /ascending: false/, name);
    assert.match(body, /\.reverse\(\)/, name);
  }
});

test('"i dag" er dansk tid, også lige efter midnat', () => {
  // 22. dec. kl. 23.30 UTC er 23. dec. kl. 00.30 i Danmark.
  assert.equal(copenhagenTodayYmd(new Date('2026-12-22T23:30:00Z')), '2026-12-23');
  const utcToday = /new Date\(\)\.toISOString\(\)\.(slice\(0, 10\)|split\(['"]T['"]\)\[0\])/;
  const hits = sourceFiles('src').filter((f) => utcToday.test(read(f)));
  // AdminTab bruger det kun i et filnavn.
  assert.deepEqual(hits, ['src/dashboard/AdminTab.jsx']);
});

test('MATCHi: dagens sidste tid, der slutter ved midnat, kommer med', () => {
  const html = '<table class="table-bordered daily"><tr height="50"><td class="court">Bane 1</td><td><table><tr>'
    + '<td slotid="x" class="slot free" title="Available<br>22:30 - 00:00"></td></tr></table></td></tr></table>';
  const { courts } = parseMatchiScheduleHtml(html, '2026-12-23');
  assert.deepEqual(courts[0].starts, ['22:30']);
  assert.deepEqual(courts[0].available, ['22:30', '23:00', '23:30']);
});

test('fejlkoder fra databasen vises på dansk', () => {
  assert.equal(mapUserFacingError(new Error('match_full')), 'Kampen er allerede fuld.');
  assert.match(mapUserFacingError(new Error('match_not_open')), /kan ikke komme flere med/);
  assert.doesNotMatch(read('src/dashboard/KampeTab.jsx'), /\.sql/);
});

test('profilen hentes én gang ved login, og appen blinker ikke, når fanen bliver aktiv', () => {
  const auth = read('src/lib/AuthContext.jsx');
  assert.match(auth, /if \(loadingUidRef\.current === uid\) return/);
  assert.match(auth, /quietRefresh \? \{ quiet: true \} : \{ dedupe: true \}/);
});
