import { Link } from 'react-router-dom';
import { LegalPageLayout } from '../components/LegalPageLayout';
import { theme } from '../lib/platformTheme';

export function HelpContactPage() {
  return (
    <LegalPageLayout title="Hjælp og kontakt" showUpdated={false}>
      <p style={{ marginTop: 0, color: theme.textMid }}>
        Har du spørgsmål, problemer med login eller forslag til PadelMakker? Vi hjælper gerne.
      </p>

      <h2 style={{ fontSize: '17px', fontWeight: 700, color: theme.text, margin: '28px 0 12px' }}>Skriv til os</h2>
      <p style={{ color: theme.textMid }}>
        Email:{' '}
        <a href="mailto:kontakt@padelmakker.dk" style={{ color: theme.accent, fontWeight: 600 }}>
          kontakt@padelmakker.dk
        </a>
      </p>
      <p style={{ color: theme.textMid }}>
        Vi bestræber os på at svare inden for et par hverdage. Ved tekniske fejl: beskriv gerne hvad du gjorde, hvilken
        browser/telefon du bruger, og om muligt et skærmbillede.
      </p>

      <h2 style={{ fontSize: '17px', fontWeight: 700, color: theme.text, margin: '28px 0 12px' }}>Find svar selv</h2>
      <ul style={{ margin: 0, paddingLeft: '1.25rem', color: theme.textMid }}>
        <li style={{ marginBottom: '10px' }}>
          <Link to="/faq" style={{ color: theme.accent, fontWeight: 600 }}>
            Ofte stillede spørgsmål (FAQ)
          </Link>{' '}
          om pris, login, kampe, ELO, baner og din konto.
        </li>
        <li style={{ marginBottom: '10px' }}>
          <Link to="/elo" style={{ color: theme.accent, fontWeight: 600 }}>
            Sådan virker ELO
          </Link>{' '}
          med et eksempel og hele udregningen.
        </li>
        <li style={{ marginBottom: '10px' }}>
          <Link to="/app" style={{ color: theme.accent, fontWeight: 600 }}>
            Læg PadelMakker på telefonen
          </Link>{' '}
          på iPhone og Android.
        </li>
        <li style={{ marginBottom: '10px' }}>
          <Link to="/events" style={{ color: theme.accent, fontWeight: 600 }}>
            Kommende turneringer
          </Link>
        </li>
        <li style={{ marginBottom: '10px' }}>
          <Link to="/om" style={{ color: theme.accent, fontWeight: 600 }}>
            Om PadelMakker
          </Link>
        </li>
      </ul>

      <h2 style={{ fontSize: '17px', fontWeight: 700, color: theme.text, margin: '28px 0 12px' }}>Baner og booking</h2>
      <p style={{ color: theme.textMid }}>
        Se <Link to="/baner" style={{ color: theme.accent, fontWeight: 600 }}>ledige baner i din by</Link>.
      </p>
      <p style={{ marginBottom: 0, color: theme.textMid }}>
        Priser, afbestilling og betaling aftaler du med centret. PadelMakker viser de ledige tider og sender dig videre til
        centrets egen side.
      </p>
    </LegalPageLayout>
  );
}
