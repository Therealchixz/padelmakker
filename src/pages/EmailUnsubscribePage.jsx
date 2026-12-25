/**
 * Afmeld mails med ét klik, uden login (padelmakker.dk/afmeld?t=<token>).
 *
 * Linket i mailene peger på email-unsubscribe-funktionen, som sender videre
 * hertil. Siden lå før på supabase.co, men Supabase viser ikke HTML derfra som
 * en side, så en bruger så rå kode i stedet for knappen (ejeren 7. okt. 2026).
 *
 * Siden afmelder ALDRIG af sig selv — mailscannere åbner links automatisk.
 * Først når brugeren trykker på knappen, sendes POST til funktionen.
 */
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AuthShell } from '../components/AuthShell';
import { btnGhost, btnNavy } from '../lib/onboardingStyles';
import { isValidUnsubscribeToken, normalizeUnsubscribeKind, postEmailUnsubscribe } from '../lib/emailUnsubscribe.js';

export function EmailUnsubscribePage() {
  const [params] = useSearchParams();
  const token = String(params.get('t') || params.get('token') || '').trim();
  const kind = normalizeUnsubscribeKind(params.get('k'));
  const omKampe = kind === 'kampe';
  const validToken = isValidUnsubscribeToken(token);
  const [state, setState] = useState(validToken ? 'confirm' : 'invalid');

  const unsubscribe = async () => {
    setState('busy');
    setState(await postEmailUnsubscribe(token, { kind }));
  };

  if (state === 'done') {
    return (
      <AuthShell title="Du er afmeldt">
        <p className="pm-auth-afmeld">
          {omKampe
            ? 'Du får ikke flere mails om dine egne kampe og beskeder. Husk selv at kigge i appen, når du er med i en kamp.'
            : 'Du får ikke flere mails fra os om nye kampe og makkere. Der kan nå at være én undervejs, som allerede var sendt.'}
        </p>
        <p className="pm-auth-afmeld">Fortrudt? Du kan slå det til igen under Notifikationer i appen.</p>
        <a href="/" style={{ ...btnNavy, boxSizing: 'border-box', marginTop: 24, textDecoration: 'none' }}>Til PadelMakker</a>
      </AuthShell>
    );
  }
  if (state === 'invalid') {
    return (
      <AuthShell title="Linket virker ikke">
        <p className="pm-auth-afmeld">
          Linket er ufuldstændigt eller hører ikke til en konto. Prøv at åbne det fra mailen igen — nogle
          mailprogrammer klipper lange links over.
        </p>
        <p className="pm-auth-afmeld">
          Du kan også slå mails fra under Notifikationer i appen, eller skrive til{' '}
          <a href="mailto:kontakt@padelmakker.dk">kontakt@padelmakker.dk</a>.
        </p>
      </AuthShell>
    );
  }
  return (
    <AuthShell title="Vil du afmelde?">
      <p className="pm-auth-afmeld">
        {omKampe
          ? 'Så får du ikke mail, når en af dine kampe bliver aflyst eller ændret, dagen før du skal spille, når en kamp venter på dit svar, eller når en spiller inviterer dig eller skriver til dig for første gang. Du kan altid slå det til igen inde i PadelMakker.'
          : 'Så holder vi op med at sende dig mail om nye kampe og makkere i dit område. Du kan stadig bruge appen som før, og du kan altid slå det til igen inde i PadelMakker.'}
      </p>
      {state === 'error' ? (
        <p role="alert" className="pm-auth-fejl">
          Vi kunne ikke afmelde dig lige nu. Prøv igen om lidt, eller skriv til kontakt@padelmakker.dk, så gør vi
          det manuelt.
        </p>
      ) : null}
      <button
        type="button"
        onClick={() => { void unsubscribe(); }}
        disabled={state === 'busy'}
        style={{ ...btnNavy, marginTop: 24, opacity: state === 'busy' ? 0.6 : 1 }}
      >
        {state === 'busy' ? 'Afmelder…' : 'Ja, afmeld mig'}
      </button>
      <a href="/" style={{ ...btnGhost, boxSizing: 'border-box', marginTop: 10, textDecoration: 'none' }}>Nej, behold mails</a>
      </AuthShell>
  );
}
