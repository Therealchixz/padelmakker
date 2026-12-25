/**
 * Daglig opsummering kl. 17 + "stille om natten".
 *
 * Maalt 23. sep. 2026: 96 af 98 brugere kan kun naas paa mail, og der sendes
 * hoejst én mail om dagen. Blev hver nyhed mailet med det samme, gik den ANDEN
 * nyhed samme dag tabt. Nu samles de i én mail kl. 17; kun kampe i dag eller i
 * morgen sendes med det samme.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDigestEmail, copenhagenHour, digestSubject, MAX_ITEMS_PER_SECTION } from '../../supabase/functions/send-discovery-digest/content.ts';
import { normalizeNotificationPrefs } from '../../src/lib/notificationPreferences.js';
import { decidePush, quietUntil } from '../../supabase/functions/dispatch-push/pushRules.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const read = (rel) => readFileSync(join(root, rel), 'utf8');
const digestFn = read('supabase/functions/send-discovery-digest/index.ts');
const discoveryFn = read('supabase/functions/send-discovery-email/index.ts');
const migration = (() => {
  const dir = join(root, 'supabase/migrations');
  const f = readdirSync(dir).filter((x) => x.endsWith('_discovery_daily_digest.sql')).pop();
  return f ? readFileSync(join(dir, f), 'utf8') : '';
})();

const opts = { siteUrl: 'https://www.padelmakker.dk', unsubLink: 'https://x/unsub?t=abc', cvr: '46403193' };
const match = (n, id = `m${n}`) => ({ id: `n-${id}`, type: 'match_watch_match', title: 'Ny kamp', body: `Åben kamp ${n}`, match_id: id, entity_id: null, created_at: '2026-09-23T10:00:00Z' });
const makker = (n, id = `p${n}`) => ({ id: `n-${id}`, type: 'makker_suggestion', title: 'Ny makker', body: `Spiller ${n} søger makker`, match_id: null, entity_id: id, created_at: '2026-09-23T10:00:00Z' });

// --- Mailens indhold ----------------------------------------------------

test('emnet siger hvad der er i mailen', () => {
  assert.equal(digestSubject(2, 1), '2 nye kampe og 1 makker på dit niveau');
  assert.equal(digestSubject(1, 0), '1 ny kamp på dit niveau');
  assert.equal(digestSubject(0, 3), '3 makkere på dit niveau');
});

test('kampe og makkere samles i én mail med links', () => {
  const mail = buildDigestEmail([match(1), match(2), makker(1)], opts);
  assert.ok(mail);
  assert.match(mail.text, /Kampe der passer til dig/);
  assert.match(mail.text, /Spillere der søger makker/);
  assert.match(mail.text, /\/dashboard\/kampe\/2v2\/m1/);
  assert.match(mail.text, /\/dashboard\/makkere\?profile=p1/);
  assert.deepEqual(mail.itemIds, ['n-m1', 'n-m2', 'n-p1']);
});

test('samme kamp eller spiller vises kun én gang', () => {
  const mail = buildDigestEmail([match(1, 'x'), match(2, 'x'), makker(1, 'y'), makker(2, 'y')], opts);
  assert.equal(mail.subject, '1 ny kamp og 1 makker på dit niveau');
  // Begge rækker markeres som mailet, så dubletten ikke kommer i morgen.
  assert.equal(mail.itemIds.length, 4);
});

test('lange lister afsluttes med "og N mere"', () => {
  const many = Array.from({ length: MAX_ITEMS_PER_SECTION + 3 }, (_, i) => match(i));
  const mail = buildDigestEmail(many, opts);
  assert.match(mail.text, /og 3 mere/);
  assert.match(mail.html, /og 3 kampe mere/);
});

test('kort med detaljer: dato, tid, bane, niveau, ledige pladser og opretter', () => {
  const details = {
    recipientName: 'Kevin',
    todayLabel: 'Torsdag 24. september',
    matches: {
      m1: { id: 'm1', date: '2026-09-28', time: '21:00', time_end: '23:30', court_name: '', court_id: null, level_range: 'elo:933-1000|booked:no', current_players: 1, max_players: 4, price_per_person: 0, creator_id: 'c1' },
      m2: { id: 'm2', date: '2026-09-30', time: '18:00:00', time_end: '19:30', court_name: 'Skansen Padel', court_id: 'k1', level_range: 'elo:913-980|booked:yes', current_players: 3, max_players: 4, price_per_person: 60, creator_id: 'c2' },
    },
    players: {
      c1: { id: 'c1', full_name: 'Mike Pedersen', name: null, level: 3.5, area: 'Region Hovedstaden', court_side: null },
      c2: { id: 'c2', full_name: 'Anna Hansen', name: null, level: 3.2, area: 'Nordjylland', court_side: null },
      p1: { id: 'p1', full_name: 'Mia Mogensen', name: null, level: 3.3, area: 'Nordjylland', court_side: 'Venstre side' },
    },
  };
  const mail = buildDigestEmail([match(1, 'm1'), match(2, 'm2'), makker(1, 'p1')], opts, details);
  assert.match(mail.html, /Hej Kevin/);
  assert.match(mail.html, /Torsdag 24\. september/);
  assert.match(mail.html, />MAN</);
  assert.match(mail.html, /kl\. 21:00–23:30/);
  assert.match(mail.html, /Bane ikke valgt endnu · Hovedstaden/);
  assert.match(mail.html, /Niveau 3\.0–4\.0/);
  assert.match(mail.html, /3 pladser tilbage/);
  assert.match(mail.html, /Oprettet af Mike · gratis/);
  assert.match(mail.html, /Skansen Padel · bane booket/);
  assert.match(mail.html, /1 plads tilbage/);
  assert.match(mail.html, /60 kr\. pr\. person/);
  assert.match(mail.html, /Mia Mogensen/);
  assert.match(mail.html, /Niveau 3\.3 · Nordjylland · spiller venstre/);
  assert.match(mail.html, /Meld dig til/);
  assert.match(mail.html, /icon-192-v2\.png/);
  assert.equal(mail.preheader, 'Man 28. sep kl. 21:00–23:30: en kamp på dit niveau mangler 3 spillere.');
  assert.match(mail.text, /MAN 28\. sep kl\. 21:00–23:30 · Bane ikke valgt endnu · Hovedstaden · Niveau 3\.0–4\.0 · 3 pladser tilbage/);
});

test('uden detaljer bruges beskedens tekst, og mailen virker stadig', () => {
  const mail = buildDigestEmail([match(1), makker(1)], opts);
  assert.match(mail.html, /Åben kamp 1/);
  assert.match(mail.html, /Spiller 1 søger makker/);
  assert.match(mail.html, />Hej 👋</);
});

test('mailfunktionen henter kampe og profiler til kortene', () => {
  assert.match(digestFn, /\.from\("matches"\)[\s\S]{0,200}current_players, max_players, price_per_person, creator_id/);
  assert.match(digestFn, /\.from\("profiles"\)[\s\S]{0,120}full_name, name, level, area, court_side/);
  assert.match(digestFn, /recipientName: firstNameOf\(userId\)/);
});

test('ingen nyheder, ingen mail', () => {
  assert.equal(buildDigestEmail([], opts), null);
  assert.equal(buildDigestEmail([{ id: 'z', type: 'match_chat', body: 'x' }], opts), null);
});

test('tekst fra brugere escapes i html', () => {
  const mail = buildDigestEmail([{ ...makker(1), body: '<script>alert(1)</script> søger makker' }], opts);
  assert.doesNotMatch(mail.html, /<script>/);
  assert.match(mail.html, /&lt;script&gt;/);
});

test('mailen kan afmeldes med ét klik og oplyser afsenderen', () => {
  const mail = buildDigestEmail([match(1)], opts);
  for (const body of [mail.text, mail.html]) {
    assert.match(body, /unsub\?t=abc/);
    assert.match(body, /CVR 46403193/);
    assert.match(body, /privatlivspolitik/);
  }
  assert.doesNotMatch(mail.text + mail.html, /har slået e-mail til/);
  assert.match(digestFn, /"List-Unsubscribe": `<\$\{oneClickLink\}>`/);
  assert.match(digestFn, /"List-Unsubscribe-Post": "List-Unsubscribe=One-Click"/);
  assert.match(digestFn, /const CVR = "46403193"/);
});

// --- Tidspunkt og spærrer -----------------------------------------------

test('kl. 17 dansk tid både sommer og vinter', () => {
  assert.equal(copenhagenHour(new Date('2026-07-01T15:00:00Z')), 17);
  assert.equal(copenhagenHour(new Date('2026-01-15T16:00:00Z')), 17);
  assert.match(migration, /'0 15,16 \* \* \*'/, 'cron skal køre kl. 15 og 16 UTC');
  assert.match(digestFn, /hour !== DIGEST_LOCAL_HOUR/);
});

test('opsummeringen deler den daglige spærre med alle andre mails', () => {
  const m = /claim_email_send_slot[\s\S]{0,160}?p_kind:\s*"([a-z_]+)"/.exec(digestFn);
  assert.ok(m);
  assert.equal(m[1], 'discovery');
  assert.match(digestFn, /release_email_send_slot/, 'en fejlet mail må ikke koste dagens plads');
  assert.match(digestFn, /x-cron-secret/, 'kun det planlagte job må starte masseudsendelse');
});

test('det mailede markeres, så det ikke kommer igen', () => {
  assert.match(digestFn, /update\(\{ emailed_at: new Date\(\)\.toISOString\(\) \}\)/);
  assert.match(discoveryFn, /update\(\{ emailed_at: new Date\(\)\.toISOString\(\) \}\)/);
  assert.match(migration, /ADD COLUMN IF NOT EXISTS emailed_at timestamptz/);
  assert.match(migration, /n\.emailed_at IS NULL/);
});

test('kun kampe i dag eller i morgen mailes med det samme', () => {
  assert.match(discoveryFn, /function sendsImmediately\(type: string, matchDate: string \| null\)/);
  assert.match(discoveryFn, /type !== "match_watch_match"/);
  assert.match(discoveryFn, /copenhagenDate\(0\) \|\| d === copenhagenDate\(1\)/);
  assert.match(discoveryFn, /skipped: "digest"/);
});

test('databasefunktionen er kun for serveren, og cron er bag kontrollen', () => {
  assert.match(migration, /REVOKE ALL ON FUNCTION public\.get_discovery_digest_candidates\(\) FROM anon/);
  assert.match(migration, /REVOKE ALL ON FUNCTION public\.get_discovery_digest_candidates\(\) FROM authenticated/);
  assert.match(migration, /app_config/);
  assert.match(migration, /cron\.unschedule\('send-discovery-digest'\)/);
  assert.match(migration, /RAISE WARNING/);
  assert.match(migration, /notification_prefs -> 'email' ->> 'opdagelse'/, 'kun dem der vil have mail');
});

// --- Stille om natten -----------------------------------------------------

test('stille om natten er slået til som standard, kl. 22-07', () => {
  assert.deepEqual(normalizeNotificationPrefs(null).quietHours, { enabled: true, start: 22, end: 7 });
  assert.deepEqual(normalizeNotificationPrefs({ quietHours: { enabled: false } }).quietHours, { enabled: false, start: 22, end: 7 });
  assert.deepEqual(normalizeNotificationPrefs({ quietHours: { start: 99, end: -1 } }).quietHours, { enabled: true, start: 22, end: 7 });
});

test('tidsrummet må gå over midnat', () => {
  const quiet = (start, end, utc) => Boolean(quietUntil({ quietHours: { enabled: true, start, end } }, Date.parse(`2026-12-20T${utc}:00:00Z`)));
  // Om vinteren er klokken i Danmark én time foran.
  assert.equal(quiet(22, 7, '22'), true, 'kl. 23');
  assert.equal(quiet(22, 7, '02'), true, 'kl. 3');
  assert.equal(quiet(22, 7, '06'), false, 'kl. 7');
  assert.equal(quiet(22, 7, '11'), false, 'kl. 12');
  assert.equal(quiet(12, 14, '12'), true, 'kl. 13');
  assert.equal(quiet(10, 10, '09'), false);
});

test('andre indstillinger mister ikke valget', () => {
  // Siden gemmer altid hele sættet, så et nyt valg lægges oven i de andre.
  const before = normalizeNotificationPrefs({ quietHours: { enabled: true, start: 23, end: 6 } });
  const after = normalizeNotificationPrefs({ ...before, pushLevel: 'important', email: { ...before.email, opdagelse: false } });
  assert.deepEqual(after.quietHours, { enabled: true, start: 23, end: 6 });
  assert.match(read('src/lib/useSavedChoices.js'), /\{ \.\.\./);
});

test('om natten venter det, der ikke haster, til om morgenen', () => {
  const night = Date.parse('2026-12-20T23:00:00Z');
  const verdict = decidePush({ id: 'n', type: 'match_watch_match', match_id: 'm' }, night);
  assert.equal(verdict.action, 'wait');
  assert.equal(verdict.reason, 'quiet_hours');
  assert.equal(new Date(verdict.until).toISOString(), '2026-12-21T06:00:00.000Z');
});

test('indstillingerne kan findes både på telefon og computer', () => {
  const page = read('src/pages/NotificationSettingsPage.jsx');
  // En liste med ens egne svar (ejeren 24. dec. 2026): ingen side med alle valg fremme på én gang.
  assert.match(page, /<AnswerRow label="Stille om natten" value=\{quietHoursLabel\(prefs\.quietHours\)\}/);
  assert.match(page, /<AnswerRow label="Hvad du får"/);
  assert.doesNotMatch(page, /type="checkbox"|<select|hint=/);
  const path = '/dashboard/notifikationer/indstillinger';
  assert.ok(read('src/components/NotificationBell.jsx').includes(path));
  assert.ok(read('src/pages/NotifikationerPage.jsx').includes(path));
  assert.match(read('src/dashboard/MereTab.jsx'), /label="Indstillinger for notifikationer" onClick=\{\(\) => setTab\('notifikationer\/indstillinger'\)\}/);
});
