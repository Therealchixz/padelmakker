// Lægger de tre login-mails fra docs/login-mails ind i Supabase (ejeren 29. dec. 2026: ja).
// Kører fra .github/workflows/deploy-login-mails.yml, når filerne er ændret på main.
//
// Repoet er offentligt, og svaret fra Supabase indeholder også hemmelige login-indstillinger.
// Derfor bliver kun emne og tekst for de tre mails læst ud, vist, gemt og ændret.
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const LOGIN_MAILS = [
  { file: 'ny-adgangskode', key: 'recovery', subject: 'Vælg en ny adgangskode' },
  { file: 'skift-email', key: 'email_change', subject: 'Bekræft din e-mail' },
  { file: 'bekraeft-email', key: 'confirmation', subject: 'Bekræft din e-mail' },
];

const subjectOf = (key) => `mailer_subjects_${key}`;
const bodyOf = (key) => `mailer_templates_${key}_content`;
const FIELDS = LOGIN_MAILS.flatMap(({ key }) => [subjectOf(key), bodyOf(key)]);

const clean = (value) => String(value ?? '').replace(/\r\n/g, '\n').trim();
const pick = (config) => Object.fromEntries(FIELDS.map((field) => [field, config?.[field] ?? null]));
const differs = (a, b) => FIELDS.filter((field) => clean(a[field]) !== clean(b[field]));
const variables = (html) => new Set([...clean(html).matchAll(/\{\{\s*\.(\w+)/g)].map((m) => m[1]));

export function readLoginMails(dir = new URL('../docs/login-mails/', import.meta.url)) {
  return Object.fromEntries(LOGIN_MAILS.flatMap(({ file, key, subject }) => [
    [subjectOf(key), subject],
    [bodyOf(key), readFileSync(new URL(`${file}.html`, dir), 'utf8')],
  ]));
}

/** Bruger mailen i dag en kode eller et eget link, som den nye ikke har, kunne folk ikke komme ind. */
export function missingLoginParts(current, next) {
  return LOGIN_MAILS.flatMap(({ file, key }) => {
    const has = variables(next[bodyOf(key)]);
    return ['Token', 'TokenHash', 'RedirectTo']
      .filter((name) => variables(current[bodyOf(key)]).has(name) && !has.has(name))
      .map((name) => `${file}: ${name}`);
  });
}

export async function pushLoginMails({ token, ref, next = readLoginMails(), saveOld = () => {}, log = console.log, fetchFn = fetch }) {
  const call = async (method, body) => {
    const res = await fetchFn(`https://api.supabase.com/v1/projects/${ref}/config/auth`, {
      method,
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(30_000),
    });
    if (res.ok) return pick(await res.json());
    const { message } = await res.json().catch(() => ({}));
    throw new Error(`Supabase svarede ${res.status}: ${String(message ?? 'ingen forklaring').slice(0, 300)}`);
  };

  const old = await call('GET');
  saveOld(old);
  const changed = differs(old, next);
  if (!changed.length) {
    log('Login-mailene er allerede de nyeste.');
    return 'uændret';
  }
  const missing = missingLoginParts(old, next);
  if (missing.length) throw new Error(`Intet er ændret. De nye mails mangler noget, de gamle bruger: ${missing.join(', ')}`);

  await call('PATCH', next);
  const wrong = differs(await call('GET'), next);
  if (wrong.length) {
    await call('PATCH', old);
    throw new Error(`De gamle mails er sat tilbage. Supabase gemte ikke disse rigtigt: ${wrong.join(', ')}`);
  }
  log(`Skiftet og læst igen: ${changed.join(', ')}`);
  return 'skiftet';
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { SUPABASE_ACCESS_TOKEN: token, SUPABASE_PROJECT_REF: ref } = process.env;
  try {
    if (!token) throw new Error('Mangler GitHub-secret SUPABASE_ACCESS_TOKEN');
    await pushLoginMails({
      token,
      ref: ref || 'hzmrsqrerkoftcppfklu',
      saveOld: (old) => {
        writeFileSync('login-mails-foer.json', `${JSON.stringify(old, null, 2)}\n`);
        for (const { key } of LOGIN_MAILS) console.log(`Før, ${key}: "${old[subjectOf(key)]}", ${clean(old[bodyOf(key)]).length} tegn`);
      },
    });
  } catch (error) {
    console.log(`::error::${error.message}`);
    process.exitCode = 1;
  }
}
