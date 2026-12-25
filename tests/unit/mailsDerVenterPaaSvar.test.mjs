/**
 * Ejeren 25. dec. 2026: mail, når noget venter på ens svar. Et kampforslag ("I er 4") og en
 * spiller, der beder om en plads i ens egen kamp. Uden push opdagede man dem kun i appen.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildMatchMail } from '../../supabase/functions/send-match-emails/content.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const read = (rel) => readFileSync(join(root, rel), 'utf8');
const sql = read('supabase/sql/mail_ved_kampforslag_og_anmodning.sql');
const opts = { siteUrl: 'https://www.padelmakker.dk', unsubLink: 'https://x.dk/u?t=1&k=kampe', cvr: '46403193', todayLabel: 'Fredag 25. december' };
const forslag = (over = {}) => ({
  ids: ['n1'], proposal_id: 'p1', play_date: '2026-12-27', start_time: '18:00:00', end_time: '20:00:00', region: 'Region Nordjylland',
  answer_date: '2026-12-26', answer_time: '14:00', accepted: 0, ...over,
});
const anmodning = (over = {}) => ({
  ids: ['n2'], match_id: 'm1', names: ['Clara Demo'], match_date: '2026-12-29', match_time: '19:00', court_name: 'Skansen Padel', free: 1, ...over,
});
const mail = (input) => buildMatchMail({ items: [], firstName: 'Jonas', verified: true, ...input }, opts);

test('"I er 4": hvornår, hvornår man senest skal svare, og et link til at svare', () => {
  const m = mail({ proposals: [forslag()] });
  assert.equal(m.subject, 'I er 4 – bekræft jeres kamp · søndag 27. december kl. 18:00');
  assert.match(m.text, /Søndag 27\. december · Kl\. 18:00–20:00 · Region Nordjylland/);
  assert.match(m.text, /Svar senest lørdag 26\. december kl\. 14:00/);
  assert.match(m.text, /Se og svar: https:\/\/www\.padelmakker\.dk\/dashboard\/hjem\?forslag=p1&kilde=kamp/);
  assert.match(m.text, /fordi du har skrevet, hvornår du kan spille på PadelMakker/);
  assert.doesNotMatch(m.text, /har allerede sagt ja/);
  assert.match(mail({ proposals: [forslag({ accepted: 2 })] }).text, /2 har allerede sagt ja\./);
  assert.deepEqual([m.itemIds, m.senderIds], [['n1'], []], 'notifikationen markeres, så mailen kun kommer én gang');
  assert.equal(mail({ proposals: [forslag(), forslag({ proposal_id: 'p2' })] }).subject, 'Du har 2 kampe at bekræfte');
});

test('"vil gerne være med": hvem, hvilken kamp og hvor mange pladser', () => {
  const m = mail({ asks: [anmodning()] });
  assert.equal(m.subject, 'Clara vil gerne være med i din kamp · tirsdag 29. december kl. 19:00');
  assert.match(m.text, /Tirsdag 29\. december kl\. 19:00 · Skansen Padel · 1 ledig plads\n- Clara Demo vil gerne være med/);
  assert.match(m.text, /så Clara ved besked\./);
  assert.match(m.html, /\/dashboard\/kampe\/2v2\/m1\?kilde=kamp/);
  const to = mail({ asks: [anmodning({ ids: ['n2', 'n3'], names: ['Clara Demo', 'Bo Prøvesen'], free: 2 })] });
  assert.match(to.subject, /^2 spillere vil gerne være med i din kamp/);
  assert.match(to.text, /så de ved besked\./);
  assert.equal((to.html.match(/Se og svar/g) || []).length, 1, 'én knap pr. kamp');
  assert.deepEqual(to.itemIds, ['n2', 'n3']);
  assert.equal(mail({ asks: [anmodning(), anmodning({ match_id: 'm2', names: ['Bo'] })] }).subject, '2 spillere vil gerne være med i dine kampe');
});

test('et navn kan ikke bruges til links eller html, og en ubekræftet e-mail får ingen navne', () => {
  const m = mail({ asks: [anmodning({ names: ['vind.dk', '<b>x</b>'] })] });
  assert.ok(!m.html.includes('vind.dk') && !m.html.includes('<b>x</b>'));
  assert.match(mail({ asks: [anmodning({ names: ['www.vind.dk'] })] }).text, /så spilleren ved besked\./);
  const neutral = [mail({ asks: [anmodning()], verified: false }), mail({ proposals: [forslag()], verified: false })];
  assert.deepEqual(neutral.map((n) => n.subject), ['Der er nyt om din kamp', 'Vi har fundet en kamp til dig']);
  for (const n of neutral) for (const ord of ['Clara', 'Jonas', 'Skansen']) assert.ok(!(n.subject + n.html + n.text).includes(ord), ord);
});

test('nyt om ens egen kamp står stadig først, så det, der venter på svar', () => {
  const m = mail({
    items: [{ id: 'n9', type: 'match_cancelled', title: 'Kampen er aflyst', body: 'x', match_id: 'm9', entity_type: null, entity_id: null, created_at: '', match_date: '2026-12-24', match_time: '19:00', court_name: '' }],
    asks: [anmodning()], proposals: [forslag()], dms: [{ sender_id: 's1', sender_name: 'Sofie' }],
  });
  assert.match(m.subject, /^Kampen er aflyst/);
  assert.deepEqual(m.itemIds, ['n9', 'n1', 'n2']);
  const raekke = ['Kampen er aflyst', 'Svar senest', 'Clara Demo', 'Sofie har skrevet'].map((x) => m.text.indexOf(x));
  assert.deepEqual([...raekke].sort((a, b) => a - b), raekke);
});

test('databasen vælger kun dem, der mangler at svare, og ingen kan fylde en indbakke', () => {
  const p = sql.slice(sql.indexOf('proposal_agg AS'), sql.indexOf('asked AS'));
  assert.match(p, /pr\.status = 'pending'\s+AND me\.response = 'pending'\s+AND pr\.expires_at > now\(\)/);
  const a = sql.slice(sql.indexOf('asked AS'), sql.indexOf('dm_agg AS'));
  assert.match(a, /m\.match_type = 'closed'/, 'ventelisten til en fuld kamp giver ingen mail');
  assert.match(a, /count\(DISTINCT o\.emailed_at\) < 3/);
  assert.match(a, /now\(\) - interval '1 hour'/);
  assert.match(a, /NOT public\.dm_users_blocked\(a\.user_id, r\.user_id\)/);
  assert.doesNotMatch(p + a, /n\.title|n\.body|r\.user_name/, 'tekst, andre har skrevet, må ikke komme med i en mail');
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.get_due_match_emails\(\) FROM PUBLIC, anon, authenticated;/);
});

test('det står på oprettelsen, og mailene linker til indstillingerne', () => {
  assert.match(read('src/components/opret/ProfilTrin.jsx'), /når en kamp venter på dit svar/);
  assert.match(read('src/pages/EmailUnsubscribePage.jsx'), /når en kamp venter på dit svar/);
  for (const f of ['src/pages/FaqPage.jsx', 'src/pages/PrivacyPage.jsx']) assert.match(read(f), /beder om en plads i din kamp/, f);
  for (const f of ['send-match-emails/content.ts', 'send-discovery-digest/content.ts', 'send-discovery-email/index.ts']) {
    assert.match(read(`supabase/functions/${f}`), /prefsLink = .*notifikationer\/indstillinger/, f);
  }
});

test('kommer man fra "I er 4", ligger et gammelt "Bekræft resultat" ikke ovenpå', () => {
  assert.match(read('src/components/PendingResultConfirmModal.jsx'), /if \(parseProposalFocusId\(search\) \|\| ![^\n]*return null;/);
});

test('en prøvemail bruger opdigtede kampe og kan ikke blive til en rigtig kørsel', async () => {
  const { TEST_MAILS, testMailInput } = await import('../../supabase/functions/send-match-emails/sample.ts');
  const emner = TEST_MAILS.map((k) => mail(testMailInput(k, new Date('2026-12-30T23:30:00Z'))));
  assert.match(emner[0].subject, /^I er 4 – bekræft jeres kamp · søndag 3\. januar kl\. 18:00$/);
  assert.match(emner[1].subject, /^Clara vil gerne være med i din kamp · lørdag 2\. januar kl\. 19:00$/);
  for (const m of emner) assert.deepEqual([m.itemIds, m.senderIds], [[], []]);
  const src = read('supabase/functions/send-match-emails/index.ts');
  const [adgang, proeve, rigtig] = ['"Unauthorized"', '"testTo" in body', 'rpc("get_due_match_emails")'].map((x) => src.indexOf(x));
  assert.ok(adgang > 0 && adgang < proeve && proeve < rigtig, 'nøglen først, så prøven, så de rigtige modtagere');
});
