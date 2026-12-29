// Login-mailene lægges ind i Supabase af sig selv (ejeren 29. dec. 2026: "Hvorfor kan du egentlig
// ikke gøre det for mig på supabase?"). Folk bruger dem til at komme ind på deres konto, så de må
// aldrig gå i stykker, og ingen andre login-indstillinger må røres eller vises.
import test from 'node:test';
import assert from 'node:assert/strict';
import { LOGIN_MAILS, pushLoginMails, readLoginMails } from '../../scripts/push-login-mails.mjs';

const next = readLoginMails();
const GAMMEL = {
  ...Object.fromEntries(Object.keys(next).map((field) => [field, field.startsWith('mailer_subjects') ? 'Gammelt emne' : '<a href="{{ .ConfirmationURL }}">Tryk her</a>'])),
  smtp_pass: 'hemmelig',
  site_url: 'https://www.padelmakker.dk',
};

/** Et opdigtet Supabase. `gem` afgør, hvad der bliver gemt. */
function supabase({ start = GAMMEL, gem = (body) => body, status = 200 } = {}) {
  const s = { config: { ...start }, patches: [], calls: [], log: [], old: null };
  s.run = () => pushLoginMails({
    token: 't',
    ref: 'proeve',
    saveOld: (old) => { s.old = old; },
    log: (line) => s.log.push(line),
    fetchFn: async (url, { method, body }) => {
      s.calls.push(`${method} ${url}`);
      if (status !== 200) return new Response(JSON.stringify({ message: 'Forbidden', smtp_pass: 'hemmelig' }), { status });
      if (method === 'PATCH') {
        s.patches.push(JSON.parse(body));
        Object.assign(s.config, gem(JSON.parse(body), s.patches.length));
      }
      return new Response(JSON.stringify(s.config));
    },
  });
  return s;
}

test('emne og tekst i de tre mails bliver skiftet, og intet andet bliver sendt eller vist', async () => {
  const s = supabase();
  assert.equal(await s.run(), 'skiftet');
  assert.deepEqual(s.patches, [next]);
  assert.equal(Object.keys(next).length, 6);
  assert.equal(s.config.site_url, 'https://www.padelmakker.dk');
  assert.equal(s.calls[0], 'GET https://api.supabase.com/v1/projects/proeve/config/auth');
  assert.deepEqual(Object.keys(s.old).sort(), Object.keys(next).sort());
  assert.doesNotMatch(JSON.stringify([s.old, s.log]), /hemmelig/);
});

test('er de allerede lagt ind, sker der ingenting', async () => {
  const s = supabase({ start: { ...GAMMEL, ...next } });
  assert.equal(await s.run(), 'uændret');
  assert.equal(s.patches.length, 0);
});

test('bruger den gamle mail en kode, stopper vi, før noget er ændret', async () => {
  const s = supabase({ start: { ...GAMMEL, mailer_templates_recovery_content: 'Din kode er {{ .Token }}' } });
  await assert.rejects(s.run(), /Intet er ændret.*ny-adgangskode: Token$/);
  assert.equal(s.patches.length, 0);
});

test('bliver noget gemt forkert, sættes de gamle tilbage', async () => {
  const s = supabase({ gem: (body, n) => (n === 1 ? { ...body, mailer_templates_recovery_content: 'halv' } : body) });
  await assert.rejects(s.run(), /De gamle mails er sat tilbage/);
  assert.deepEqual(s.config, GAMMEL);
});

test('siger Supabase nej, sker der ingenting, og kun forklaringen vises', async () => {
  const s = supabase({ status: 403 });
  await assert.rejects(s.run(), (error) => error.message === 'Supabase svarede 403: Forbidden');
  assert.equal(s.calls.length, 1);
});

test('emnet er det samme som overskriften i mailen', () => {
  for (const { key, subject } of LOGIN_MAILS) assert.ok(next[`mailer_templates_${key}_content`].includes(`>${subject}<`), key);
});
