// Alle mails har appens udseende (design H, ejeren 29. dec. 2026: "nogle designs vi ikke har
// opdateret endnu"). To af dem var stadig grønne og fra før alt andet.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { buildShortMail } from '../../supabase/functions/send-discovery-digest/content.ts';
import { buildMatchMail } from '../../supabase/functions/send-match-emails/content.ts';
import { buildLoginMails } from '../../scripts/build-login-mails.mjs';

const root = new URL('../../supabase/functions/', import.meta.url);
const opts = { siteUrl: 'https://x.dk', unsubLink: 'https://x.dk/afmeld?t=1', cvr: '1', todayLabel: 'I dag' };
const lime = (html) => html.match(/background:#D8F34A/g)?.length ?? 0;

test('ingen mail har de gamle farver', () => {
  for (const dir of readdirSync(root)) {
    if (!dir.startsWith('send-')) continue;
    for (const file of readdirSync(new URL(`${dir}/`, root))) {
      const src = readFileSync(new URL(`${dir}/${file}`, root), 'utf8');
      assert.doesNotMatch(src, /#0B6E4F|#16377E|text-transform:uppercase/i, `${dir}/${file}`);
    }
  }
});

test('en kort mail har én ting og én lime knap, og emojier er taget af', () => {
  const mail = buildShortMail(
    { title: 'Der sker noget nær Aalborg 🎾', body: '3 åbne kampe <b>', button: 'Se kampene', link: 'https://x.dk/dashboard/kampe?kilde=paamindelse' },
    opts,
  );
  assert.equal(mail.subject, 'Der sker noget nær Aalborg');
  assert.equal(lime(mail.html), 1);
  assert.match(mail.html, /3 åbne kampe &lt;b&gt;/);
  assert.match(mail.text, /Se kampene: https:\/\/x\.dk\/dashboard\/kampe\?kilde=paamindelse/);
});

test('lime er kun til den ene hovedhandling: med flere kampe er knapperne blå', () => {
  const item = (id) => ({ id, type: 'match_reminder', title: 'Husk kampen', body: '', match_id: id, entity_type: 'match', entity_id: id, created_at: '', match_date: '2027-01-02', match_time: '10:00', court_name: 'Skansen Padel' });
  assert.equal(lime(buildMatchMail({ items: [item('a')], verified: true }, opts).html), 1);
  assert.equal(lime(buildMatchMail({ items: [item('a'), item('b')], verified: true }, opts).html), 0);
});

test('login-mailene i docs passer til rammen, og Supabase kan skrive linket ind', () => {
  for (const [name, html] of Object.entries(buildLoginMails())) {
    const file = readFileSync(new URL(`../../docs/login-mails/${name}.html`, import.meta.url), 'utf8');
    assert.equal(file, html, `${name}: kør npm run mails:login`);
    assert.match(html, /href="\{\{ \.ConfirmationURL \}\}"/, name);
    assert.equal(lime(html), 1, name);
  }
});
