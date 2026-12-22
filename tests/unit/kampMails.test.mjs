/**
 * Ejeren 22. dec. 2026: kun de vigtigste mails (aflyst, ændret og dagen før), resten er
 * notifikationer. Og "Start kamp" er tilbage, for alle fire spillere.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildMatchMail, matchWhen, plainTitle } from '../../supabase/functions/send-match-emails/content.ts';
import { isMatchOver, matchEndMs, matchNextStepNote, matchPlayerActions, matchStartMs } from '../../src/lib/matchLifecycle.js';
import { buildKampeMatchLists } from '../../src/lib/matchListFilters.js';
import { normalizeUnsubscribeKind } from '../../src/lib/emailUnsubscribe.js';
import { normalizeNotificationPrefs } from '../../src/lib/notificationPreferences.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const read = (rel) => readFileSync(join(root, rel), 'utf8');
const migrationsDir = join(root, 'supabase/migrations');
const migration = read(`supabase/migrations/${readdirSync(migrationsDir).find((f) => f.endsWith('_start_kamp_og_faa_mails.sql'))}`);
const opts = { siteUrl: 'https://www.padelmakker.dk', unsubLink: 'https://x.dk/u?t=1&k=kampe', cvr: '46403193', todayLabel: 'Tirsdag 22. december' };
const item = (over = {}) => ({
  id: 'n1', type: 'match_cancelled', title: 'Kampen er aflyst ❌', body: 'Mads har aflyst kampen.', match_id: 'm1',
  entity_type: null, entity_id: null, created_at: '2026-12-22T10:00:00Z', match_date: '2026-12-24', match_time: '19:00', court_name: 'Skansen Padel', ...over,
});

test('en aflysning giver én mail med kampens dag, tid og et link til kampen', () => {
  const mail = buildMatchMail({ items: [item()], firstName: 'Jonas', verified: true }, opts);
  assert.equal(mail.subject, 'Kampen er aflyst · torsdag 24. december kl. 19:00');
  assert.match(mail.html, /Hej Jonas/);
  assert.match(mail.html, /Mads har aflyst kampen\./);
  assert.match(mail.html, /https:\/\/www\.padelmakker\.dk\/dashboard\/kampe\/2v2\/m1\?kilde=kamp/);
  assert.match(mail.html, /Afmeld mails om kampe/);
  assert.match(mail.text, /Se kampen: https:/);
  assert.deepEqual(mail.itemIds, ['n1']);
  assert.equal(buildMatchMail({ items: [], verified: true }, opts), null);
});

test('to nyheder om samme kamp samles i én mail', () => {
  const mail = buildMatchMail({
    items: [item({ id: 'n1', type: 'match_updated', title: 'Kampen er ændret 📅', body: 'Ny tid: 19:00.' }), item({ id: 'n2', type: 'match_reminder', title: 'Kamp i morgen 🎾', body: 'Din padelkamp er i morgen kl. 19:00.' })],
    firstName: 'Jonas', verified: true,
  }, opts);
  assert.equal(mail.subject, 'Nyt om din kamp torsdag 24. december kl. 19:00');
  assert.equal((mail.html.match(/Se kampen/g) || []).length, 1, 'én knap pr. kamp');
  assert.deepEqual(mail.itemIds, ['n1', 'n2']);
});

test('en ubekræftet e-mail får ingen navne', () => {
  const mail = buildMatchMail({ items: [item({ body: 'Mads har aflyst. Ring på 20112233' })], firstName: 'Jonas', verified: false }, opts);
  for (const ord of ['Mads', '20112233', 'Jonas']) {
    assert.ok(!mail.html.includes(ord) && !mail.text.includes(ord) && !mail.subject.includes(ord), ord);
  }
  assert.match(mail.text, /Bekræft samtidig din e-mail/);
});

test('tekst fra andre spillere bliver ikke til html', () => {
  const mail = buildMatchMail({ items: [item({ body: '<img src=x onerror=alert(1)>' })], verified: true }, opts);
  assert.ok(!mail.html.includes('<img src=x'));
  assert.equal(plainTitle('Kamp i morgen 🎾'), 'Kamp i morgen');
  assert.equal(matchWhen('2026-12-24', '9:30'), 'torsdag 24. december kl. 09:30');
});

test('kun de vigtigste ting giver mail', () => {
  const valg = migration.slice(migration.indexOf('CREATE FUNCTION public.get_due_match_emails()'));
  assert.match(valg, /n\.type IN \('match_cancelled', 'match_updated', 'americano_cancelled', 'league_cancelled'\)/);
  assert.match(valg, /n\.type IN \('match_reminder', 'tournament_reminder'\)\s+AND [^\n]*LIKE '%i morgen%'/);
  assert.doesNotMatch(valg, /'match_join'|'match_chat'|'match_invite'|'result_|public\.messages/);
  const fn = read('supabase/functions/send-match-emails/index.ts') + read('supabase/functions/send-match-emails/content.ts');
  assert.doesNotMatch(fn, /\bdms\b|hasDms|match_chat/);
  // Påmindelsen dagen før skal kunne kendes på teksten.
  const rem = read('supabase/functions/send-reminders/index.ts');
  assert.match(rem, /title: "Kamp i morgen/);
  assert.match(rem, /`i morgen kl\. \$\{hhmm\}`/);
  for (const f of ['src/lib/notificationPreferences.js', 'src/components/EmailConfirmReminder.jsx', 'src/pages/EmailUnsubscribePage.jsx', 'src/pages/FaqPage.jsx', 'src/pages/PrivacyPage.jsx', 'src/pages/OnboardingPage.jsx']) {
    const s = read(f);
    assert.match(s, /aflyst\s+eller\s+ændret/, f);
    assert.doesNotMatch(s, /skriver til dig, når nogen|når nogen\s+(melder sig til|skriver til dig|sender dig)/i, f);
  }
});

const kamp = { id: 'k1', status: 'full', date: '2026-12-22', time: '18:00', time_end: '19:30', max_players: 4 };
const kl = (t) => Date.parse(`2026-12-22T${t}:00+01:00`);
const kan = (over, t) => matchPlayerActions({ match: kamp, status: 'full', joined: true, isFull: true, ...over }, kl(t));

test('Start kamp: fra en time før og til kampen er slut', () => {
  assert.equal(matchStartMs(kamp), kl('18:00'), 'dansk vintertid');
  assert.equal(matchEndMs(kamp), kl('19:30'));
  assert.equal(matchEndMs({ ...kamp, time: '23:00', time_end: '00:30' }), kl('23:00') + 90 * 60_000, 'slut efter midnat');
  assert.deepEqual(kan({}, '16:59'), { start: false, result: false, notPlayed: false });
  assert.deepEqual(kan({}, '17:00'), { start: true, result: false, notPlayed: false });
  assert.deepEqual(kan({}, '18:30'), { start: true, result: false, notPlayed: true });
  assert.deepEqual(kan({}, '19:30'), { start: false, result: true, notPlayed: true }, 'glemte de knappen, kan resultatet stadig tastes');
  assert.deepEqual(kan({ status: 'in_progress' }, '18:30'), { start: false, result: true, notPlayed: true });
  assert.deepEqual(kan({ status: 'in_progress', hasResult: true }, '20:00'), { start: false, result: false, notPlayed: false });
  assert.equal(kan({ joined: false }, '18:30').start, false, 'kun spillerne');
  assert.equal(kan({ status: 'open', isFull: false }, '18:30').start, false, 'kun når der er fire');
});

test('kampsiden siger, hvad der skal ske nu', () => {
  const note = (over, t) => matchNextStepNote({ match: kamp, status: 'full', joined: true, left: 0, isFull: true, ...over }, kl(t));
  assert.equal(note({ status: 'open', left: 1, isFull: false }, '10:00'), 'I mangler 1 spiller. Del linket, så I bliver fire.');
  assert.match(note({}, '10:00'), /"Start kamp" kommer her en time før/);
  assert.match(note({}, '17:30'), /Tryk, når I går i gang/);
  assert.match(note({}, '20:00'), /Tast resultatet senest to dage efter/);
  assert.equal(note({ joined: false }, '10:00'), '');
});

test('en fuld kamp, der er slut, venter på resultat hos spillerne og er væk for andre', () => {
  const lister = (joined) => buildKampeMatchLists({
    matches: [kamp], matchPlayers: { k1: [1, 2, 3, 4].map((n) => ({ user_id: `u${n}` })) },
    joinedMatchIds: new Set(joined ? ['k1'] : []), currentUserId: 'u1', now: kl('20:00'),
  });
  assert.equal(isMatchOver(kamp, kl('20:00')), true);
  assert.deepEqual([lister(true).openMatches.length, lister(true).activeMatches.length], [0, 1]);
  assert.deepEqual([lister(false).openMatches.length, lister(false).activeMatches.length], [0, 0]);
});

test('appen: alle fire kan starte og lukke kampen, og resultatet starter en glemt kamp', () => {
  const tab = read('src/dashboard/KampeTab.jsx');
  assert.match(tab, /label: "Start kamp",\s+onClick: \(\) => void startMyMatch\(m\.id\)/);
  assert.match(tab, /\["open", "full"\]\.includes\(getStatus\(match\)\)\) await rpcStartMatch\(matchId\);/);
  assert.match(read('src/components/kampe/MatchDetailActionCard.jsx'), /Kampen blev ikke spillet/);
});

test('databasen: ingen kamp går i gang af sig selv, og en fuld kamp aflyses ikke for tidligt', () => {
  assert.match(migration, /DROP FUNCTION IF EXISTS public\.auto_start_full_matches\(\);/);
  assert.doesNotMatch(migration, /PERFORM public\.auto_start_full_matches/);
  assert.equal((migration.match(/AND NOT \(SELECT count\(\*\) FROM public\.match_players mp WHERE mp\.match_id = mt\.id\) >= 4/g) || []).length, 2);
  assert.match(migration, /interval '48 hours'/);
  assert.match(migration, /REVOKE ALL ON FUNCTION public\.start_full_match\(uuid\) FROM PUBLIC, anon;/);
  const fn = read('supabase/functions/send-reminders/index.ts');
  assert.match(fn, /expire_unstarted_matches_notify/);
  assert.match(fn, /Kampen blev ikke til noget/);
});

test('mails om kampe er til som standard og kan slås fra for sig', () => {
  assert.equal(normalizeNotificationPrefs({ email: { opdagelse: false } }).email.kampe, true);
  assert.equal(normalizeNotificationPrefs({ email: { kampe: false } }).email.kampe, false);
  assert.equal(normalizeUnsubscribeKind('kampe'), 'kampe');
  assert.equal(normalizeUnsubscribeKind('x'), 'opdagelse');
  assert.match(migration, /'email' ->> 'kampe', 'true'\) <> 'false'/);
});
