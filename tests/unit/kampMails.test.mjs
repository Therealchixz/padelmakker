/**
 * Kampe skal blive til noget (ejeren 22. dec. 2026, punkt 1, 3 og 4).
 *
 * Målt: 26 kampe, 3 spillet, alle siden 17. maj aflyst. Tilmelding, chat og
 * aflysning kom kun i appen og som push, og 4 af 155 brugere har push.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildMatchMail, matchMailSubject, matchWhen, plainTitle } from '../../supabase/functions/send-match-emails/content.ts';
import { effectiveMatchStatus, matchNextStepNote, matchStartMs } from '../../src/lib/matchLifecycle.js';
import { normalizeUnsubscribeKind } from '../../src/lib/emailUnsubscribe.js';
import { normalizeNotificationPrefs } from '../../src/lib/notificationPreferences.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const read = (rel) => readFileSync(join(root, rel), 'utf8');
const migrationsDir = join(root, 'supabase/migrations');
const migration = read(`supabase/migrations/${readdirSync(migrationsDir).find((f) => f.endsWith('_kamp_mails_og_fulde_kampe.sql'))}`);
const senesteMailValg = read(`supabase/migrations/${readdirSync(migrationsDir).filter((f) => f.endsWith('.sql') && read(`supabase/migrations/${f}`).includes('FUNCTION public.get_due_match_emails()')).sort().at(-1)}`);
const opts = { siteUrl: 'https://www.padelmakker.dk', unsubLink: 'https://x.dk/u?t=1&k=kampe', cvr: '46403193', todayLabel: 'Tirsdag 22. december' };
const item = (over = {}) => ({
  id: 'n1', type: 'match_join', title: 'Ny spiller i din kamp! 🎾', body: 'Mads er med på hold 2.', match_id: 'm1',
  entity_type: null, entity_id: null, created_at: '2026-12-22T10:00:00Z', match_date: '2026-12-24', match_time: '19:00', court_name: 'Skansen Padel', ...over,
});

test('én tilmelding giver én mail med kampens dag, tid og et link til kampen', () => {
  const mail = buildMatchMail({ items: [item()], dms: [], firstName: 'Jonas', verified: true }, opts);
  assert.equal(mail.subject, 'Ny spiller i din kamp! · torsdag 24. december kl. 19:00');
  assert.match(mail.html, /Hej Jonas/);
  assert.match(mail.html, /Mads er med på hold 2\./);
  assert.match(mail.html, /https:\/\/www\.padelmakker\.dk\/dashboard\/kampe\/2v2\/m1\?kilde=kamp/);
  assert.match(mail.html, /Afmeld mails om kampe/);
  assert.match(mail.text, /Se kampen: https:/);
  assert.deepEqual(mail.itemIds, ['n1']);
});

test('tilmelding og chat om samme kamp samles i én mail', () => {
  const mail = buildMatchMail({
    items: [item(), item({ id: 'n2', type: 'match_chat', title: 'Ny besked i kamp-chat 💬', body: 'Mads: Har du booket en bane?' })],
    dms: [], firstName: 'Jonas', verified: true,
  }, opts);
  assert.equal(mail.subject, 'Nyt om din kamp torsdag 24. december kl. 19:00');
  assert.match(mail.html, /Har du booket en bane\?/);
  assert.equal((mail.html.match(/Se kampen/g) || []).length, 1, 'én knap pr. kamp');
  assert.deepEqual(mail.itemIds, ['n1', 'n2']);
});

test('er der kun chat, åbner knappen chatten', () => {
  const mail = buildMatchMail({ items: [item({ type: 'match_chat', title: 'Ny besked' })], dms: [], verified: true }, opts);
  assert.match(mail.html, /2v2\/m1\?chat=1&amp;kilde=kamp/);
  assert.match(mail.html, /Svar i chatten/);
});

test('en ubekræftet e-mail får hverken navne eller chat-tekst', () => {
  const mail = buildMatchMail({
    items: [item({ body: 'Mads: ring på 20112233' })],
    dms: [{ sender_id: 's', sender_name: 'Sofie Kragh', count: 1, text: 'Hemmeligt' }],
    firstName: 'Jonas', verified: false,
  }, opts);
  for (const ord of ['Mads', 'Sofie', 'Hemmeligt', '20112233', 'Jonas']) {
    assert.ok(!mail.html.includes(ord) && !mail.text.includes(ord) && !mail.subject.includes(ord), ord);
  }
  assert.match(mail.text, /Bekræft samtidig din e-mail/);
});

test('private beskeder: afsender i emnet og link direkte til samtalen', () => {
  const input = { items: [], dms: [{ sender_id: 'abc', sender_name: 'Sofie Kragh', count: 2, text: 'Skal vi spille?' }], verified: true };
  assert.equal(matchMailSubject(input), 'Ny besked fra Sofie');
  const mail = buildMatchMail(input, opts);
  assert.match(mail.html, /beskeder\?med=abc&amp;kilde=kamp/);
  assert.equal(mail.hasDms, true);
  assert.equal(buildMatchMail({ items: [], dms: [], verified: true }, opts), null);
});

test('tekst fra andre spillere bliver ikke til html', () => {
  const mail = buildMatchMail({ items: [item({ body: '<img src=x onerror=alert(1)>' })], dms: [], verified: true }, opts);
  assert.ok(!mail.html.includes('<img src=x'));
  assert.equal(plainTitle('Kamp i morgen 🎾'), 'Kamp i morgen');
  assert.equal(matchWhen('2026-12-24', '9:30'), 'torsdag 24. december kl. 09:30');
});

test('en fuld kamp går selv i gang ved starttidspunktet', () => {
  const m = { status: 'full', date: '2026-12-22', time: '18:00' };
  const start = Date.parse('2026-12-22T17:00:00Z');
  assert.equal(matchStartMs(m), start, 'dansk vintertid');
  assert.equal(effectiveMatchStatus(m, start - 1000), 'full');
  assert.equal(effectiveMatchStatus(m, start + 1000), 'in_progress');
  assert.equal(effectiveMatchStatus({ ...m, status: 'open' }, start + 1000), 'open', 'en kamp der ikke er fuld går ikke i gang');
  const tab = read('src/dashboard/KampeTab.jsx');
  assert.doesNotMatch(tab, /"Start kamp"/);
  assert.match(tab, /effectiveMatchStatus\(m\)/);
});

test('kampsiden siger, hvad der mangler', () => {
  assert.equal(matchNextStepNote({ status: 'open', joined: true, left: 1, isFull: false }), 'I mangler 1 spiller. Del linket, så I bliver fire.');
  assert.match(matchNextStepNote({ status: 'full', joined: true, left: 0, isFull: true, time: '19:00' }), /I er fire\. Efter kampen kl\. 19:00/);
  assert.equal(matchNextStepNote({ status: 'open', joined: false, left: 1 }), '');
});

test('databasen: fulde kampe aflyses ikke, og de andre får besked', () => {
  assert.match(migration, /FUNCTION public\.auto_start_full_matches\(\)/);
  assert.match(migration, /PERFORM public\.auto_start_full_matches\(\);[\s\S]*UPDATE public\.matches mt/);
  assert.match(migration, /'match_expired'::text/);
  assert.match(migration, /need_players_3h/);
  const fn = read('supabase/functions/send-reminders/index.ts');
  assert.match(fn, /expire_unstarted_matches_notify/);
  assert.match(fn, /Kampen blev ikke til noget/);
});

test('ingen mail, når nogen melder sig til; kun notifikation (ejeren 22. dec. 2026)', () => {
  const typer = /n\.type IN \(\s*('match_join',[\s\S]*?)\)/.exec(senesteMailValg)[1];
  assert.doesNotMatch(typer, /'match_full'|'americano_full'/);
  for (const t of ['match_chat', 'match_cancelled', 'match_updated', 'match_reminder', 'result_nudge']) assert.ok(typer.includes(`'${t}'`), t);
  // match_join bruges også til "Spiller afmeldt" og svaret på en anmodning; kun de to må give mail.
  assert.match(senesteMailValg, /n\.type = 'match_join'\s+AND coalesce\(n\.title, ''\) NOT LIKE 'Spiller afmeldt%'\s+AND coalesce\(n\.title, ''\) NOT LIKE 'Anmodning %'/);
  assert.match(senesteMailValg, /LIKE 'Ny tilmeldingsanmodning%'/);
  const tab = read('src/dashboard/KampeTab.jsx');
  for (const titel of ['Spiller afmeldt', 'Anmodning godkendt', 'Anmodning afvist', 'Ny tilmeldingsanmodning', 'Ny på ventelisten']) assert.ok(tab.includes(titel), titel);
  // Selve notifikationen findes stadig.
  assert.match(tab, /notify_match_creator_on_join/);
  for (const f of ['src/lib/notificationPreferences.js', 'src/components/EmailConfirmReminder.jsx', 'src/pages/EmailUnsubscribePage.jsx', 'src/pages/FaqPage.jsx']) {
    assert.doesNotMatch(read(f), /(mail|skriver)[^.]{0,60}når nogen\s+melder sig til/i, f);
  }
});

test('mails om kampe er til som standard og kan slås fra for sig', () => {
  assert.equal(normalizeNotificationPrefs({ email: { opdagelse: false } }).email.kampe, true);
  assert.equal(normalizeNotificationPrefs({ email: { kampe: false } }).email.kampe, false);
  assert.equal(normalizeUnsubscribeKind('kampe'), 'kampe');
  assert.equal(normalizeUnsubscribeKind('x'), 'opdagelse');
  assert.match(migration, /'email' ->> 'kampe', 'true'\) <> 'false'/);
});
