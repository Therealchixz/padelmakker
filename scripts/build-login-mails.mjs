// Skriver de tre login-mails, som Supabase selv sender (bekræft e-mail, skift e-mail og ny
// adgangskode), med samme ramme som appens andre mails: `npm run mails:login`.
// De kan ikke lægges ud herfra. Ejeren sætter dem ind i Supabase, se docs/supabase-email-templates.md.
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { emailShellHtml, legalLineHtml, mailButtonHtml } from '../supabase/functions/send-discovery-digest/content.ts';

const SITE = 'https://www.padelmakker.dk';

const MAILS = {
  'bekraeft-email': {
    title: 'Bekræft din e-mail',
    summary: 'Så er din profil på PadelMakker klar.',
    button: 'Bekræft e-mail',
    why: 'Du får denne mail, fordi e-mailen blev brugt til at oprette en profil på PadelMakker. Var det ikke dig, kan du se bort fra den.',
  },
  'skift-email': {
    title: 'Bekræft din e-mail',
    summary: 'Så skriver vi til {{ .NewEmail }}.',
    button: 'Bekræft e-mail',
    why: 'Du får denne mail, fordi e-mailen blev skrevet på en profil på PadelMakker. Var det ikke dig, kan du se bort fra den.',
  },
  'ny-adgangskode': {
    title: 'Vælg en ny adgangskode',
    summary: 'Linket virker kun én gang.',
    button: 'Vælg ny adgangskode',
    why: 'Du får denne mail, fordi der er bedt om en ny adgangskode til din profil på PadelMakker. Var det ikke dig, kan du se bort fra den. Så er din adgangskode den samme som før.',
  },
};

export function buildLoginMails() {
  return Object.fromEntries(Object.entries(MAILS).map(([name, m]) => [name, `${emailShellHtml({
    preheader: m.summary,
    logo: `${SITE}/icon-192-v2.png`,
    todayLabel: '',
    greeting: m.title,
    summaryHtml: m.summary,
    bodyHtml: `<div style="padding-top:8px">${mailButtonHtml('{{ .ConfirmationURL }}', m.button, 'lime', true)}</div>`,
    footerHtml: `${m.why}\n    ${legalLineHtml({ cvr: '46403193' }, SITE)}`,
  }).trim()}\n`]));
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const [name, html] of Object.entries(buildLoginMails())) {
    writeFileSync(new URL(`../docs/login-mails/${name}.html`, import.meta.url), html);
  }
}
