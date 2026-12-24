/** Fundet, da appen blev spillet igennem med opdigtede spillere 23. dec. 2026. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { matchJoinRequestView } from '../../src/lib/matchJoinRequest.js';
import { firstNameOf, joinAnswerNotice, joinAskNotice, matchWhereWhen } from '../../src/lib/matchJoinNotice.js';
import { americanoStartQuestion } from '../../src/lib/americanoStart.js';

const read = (rel) => readFileSync(rel, 'utf8');
const sql = read('supabase/sql/afbud_ventelister_og_lukkede_kampe.sql');
const match = { date: '2026-12-24', time: '19:00', time_end: '20:30', court_name: 'PadelPadel Aalborg' };

test('spørg om plads: hver situation har en vej videre', () => {
  const view = (args) => matchJoinRequestView({ status: 'open', ...args });
  assert.equal(view({ isClosed: true }).label, 'Bed om plads');
  assert.equal(view({ isClosed: true, isFull: true, status: 'full' }).label, 'Skriv på venteliste');
  assert.equal(view({ isFull: true, status: 'full' }).label, 'Skriv på venteliste');
  assert.equal(view({ isClosed: true, request: { status: 'pending' } }).label, 'Fortryd din anmodning');
  assert.equal(view({ isFull: true, status: 'full', request: { status: 'pending' } }).label, 'Forlad venteliste');
  // Den, der blev godkendt og siden fjernet, stod fast på "Godkendt — genindlæs".
  assert.equal(view({ isClosed: true, request: { status: 'approved' } }).kind, 'ask');
  const declined = view({ isClosed: true, request: { status: 'rejected' } });
  assert.equal(declined.kind, 'declined');
  assert.match(declined.note, /Du fik ikke en plads/);
  assert.equal(view({}).kind, 'none');
  assert.equal(view({ isClosed: true, joined: true }).kind, 'none');
  assert.equal(view({ isClosed: true, status: 'completed' }).kind, 'none');
});

test('en besked om en kamp siger, hvilken kamp det er', () => {
  assert.match(matchWhereWhen(match), /24\. dec.*19:00.*PadelPadel Aalborg/);
  assert.equal(matchWhereWhen(null), 'jeres kamp');
  assert.equal(firstNameOf('Anna Testesen'), 'Anna');
  assert.equal(firstNameOf(''), 'En spiller');
  for (const notice of [
    joinAnswerNotice({ approved: true, creatorName: 'Anna', team: 2, match }),
    joinAnswerNotice({ approved: false, creatorName: 'Anna', match }),
    joinAskNotice({ name: 'Bo Prøve', match }),
    joinAskNotice({ name: 'Bo Prøve', match, waitlist: true }),
  ]) assert.match(notice.body, /PadelPadel Aalborg/);
  assert.equal(joinAskNotice({ name: 'Bo Prøve', match }).title, 'Bo vil gerne være med 🎾');
});

test('en turnering startes ikke ved et fejltryk, og slet ikke dagen før', () => {
  const t = { name: 'Juleturnering', tournament_date: '2026-12-26', player_slots: 8, format: 'americano', rounds: 7, points_per_match: 16, duration_minutes: 90 };
  assert.match(americanoStartQuestion(t, 8, '2026-12-23'), /skal først spilles lørdag 26\. dec\. Vil du starte den allerede nu\?/);
  assert.match(americanoStartQuestion(t, 8, '2026-12-26'), /Er alle klar\?/);
  // Mangler der nogen, siger den, hvordan det bliver uden dem.
  assert.match(americanoStartQuestion(t, 7, '2026-12-26'), /I bliver 7 spillere på 1 bane, og 3 sidder over ad gangen\. Det giver 7 runder på ca\. 63 min\. Du kan fortryde/);
  assert.match(americanoStartQuestion({ ...t, rounds: 5, duration_minutes: 60 }, 7, '2026-12-26'), /Når I det ikke, kan du slutte før tid\./);
  assert.match(read('src/features/americano/AmericanoTab.tsx'), /ask\(\{ message: americanoStartQuestion\(t, players\)/);
});

test('et resultat afvises ikke med ét tryk, og man får svar på skærmen', () => {
  const popup = read('src/components/PendingResultConfirmModal.jsx');
  assert.match(popup, /if \(!\(await ask\(REJECT_RESULT_CONFIRM\)\)\) return;/);
  assert.match(popup, /Tak\. Resultatet er bekræftet\./);
  assert.match(read('src/dashboard/KampeTab.jsx'), /if \(!\(await ask\(REJECT_RESULT_CONFIRM\)\)\) return;/);
  // Spørgsmålet skal ligge over det vindue, det kommer fra.
  const dialog = Number(read('src/components/ConfirmDialog.jsx').match(/zIndex: (\d+)/)[1]);
  assert.ok(dialog > Number(popup.match(/zIndex=\{(\d+)\}/)[1]));
});

test('fejl vises aldrig som [object Object]', () => {
  const tab = read('src/features/americano/AmericanoTab.tsx');
  assert.doesNotMatch(tab, /showToast\('Kunne ikke (tilmelde|afmelde|starte): ' \+ msg\)/);
});

test('afbud: databasen skriver til de andre, den nye opretter og ventelisten', () => {
  const leave = sql.slice(sql.indexOf('FUNCTION public.leave_match'), sql.indexOf('FUNCTION public.kick_player_from_match'));
  assert.match(leave, /har meldt afbud/);
  assert.match(leave, /Kampen er nu din/);
  assert.match(leave, /_notify_match_waitlist/);
  assert.match(leave, /'notices', v_notices/);
  // Hjælperne skriver beskeder uden at spørge, hvem der kalder, så ingen må kalde dem udefra.
  for (const fn of ['_match_when_text(date, text, text)', '_match_notice(uuid, uuid, text, text)', '_notify_match_waitlist(uuid, text)']) {
    assert.ok(sql.includes(`REVOKE ALL ON FUNCTION public.${fn} FROM PUBLIC, anon, authenticated;`), fn);
  }
});

test('opretteren kan selv være med i en lukket kamp', () => {
  const join = sql.slice(sql.indexOf('FUNCTION public.join_open_match'), sql.indexOf('FUNCTION public._match_when_text'));
  assert.match(join || sql, /creator_id\s*(<>|IS DISTINCT FROM)\s*v_caller/);
});

test('telefonen får kun en besked, der lige er skrevet til den, der får den', () => {
  const push = read('supabase/functions/send-push/index.ts');
  const fresh = push.slice(push.indexOf('async function isFreshDatabaseNotice'), push.indexOf('async function authorizeCrossUserPush'));
  for (const column of ['user_id', 'match_id', 'type', 'title', 'body']) assert.match(fresh, new RegExp(`\\.eq\\("${column}"`));
  assert.match(fresh, /\.gte\("created_at"/);
});
