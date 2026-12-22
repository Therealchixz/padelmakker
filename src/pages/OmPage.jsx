import { Link } from 'react-router-dom';
import { LegalPageLayout } from '../components/LegalPageLayout';
import { LEGAL_INFO } from '../lib/legalInfo';
import { theme } from '../lib/platformTheme';

/** Det vi arbejder på nu. Ingen datoer: vi lover ikke tidspunkter, vi ikke kan holde. */
const ROADMAP_NEXT = [
  'Endnu bedre forslag til makkere ud fra niveau, region og hvor aktiv du er.',
  'Færre og mere relevante notifikationer.',
  'Flere centre og bookingsystemer i baneoversigten.',
  'Mere statistik om din form og udvikling over tid.',
];

export function OmPage() {
  return (
    <LegalPageLayout title="Om PadelMakker" showUpdated={false} showSignupCta>
      <p style={{ marginTop: 0, color: theme.textMid }}>
        PadelMakker hjælper dig med at finde nogen at spille padel med og en bane at spille på. Den er dansk, gratis og
        lavet til dem, der gerne vil spille mere, men tit mangler en fjerde.
      </p>
      <h2 style={{ fontSize: '17px', fontWeight: 700, color: theme.text, margin: '28px 0 12px' }}>Hvad kan du bruge det til?</h2>
      <ul style={{ margin: 0, paddingLeft: '1.25rem' }}>
        <li style={{ marginBottom: '8px' }}>Finde spillere på dit niveau i nærheden.</li>
        <li style={{ marginBottom: '8px' }}>Oprette en kamp eller melde dig på en, taste resultatet og følge din ELO.</li>
        <li style={{ marginBottom: '8px' }}>Spille Liga med et fast hold, stilling og kampprogram.</li>
        <li style={{ marginBottom: '8px' }}>Holde en Americano eller Mexicano. Vi laver rundeplanen og holder stillingen.</li>
        <li style={{ marginBottom: '8px' }}>Se dig selv på ranglisten i dit område.</li>
        <li style={{ marginBottom: '8px' }}>Skrive med de andre, privat eller i kampens chat.</li>
        <li style={{ marginBottom: '8px' }}>Se ledige baner i din by og gå videre til centrets booking.</li>
      </ul>
      <h2 style={{ fontSize: '17px', fontWeight: 700, color: theme.text, margin: '28px 0 12px' }}>Ledige baner</h2>
      <p style={{ color: theme.textMid }}>
        Vi viser ledige tider fra over 140 centre i hele landet og har links til over 100 mere. Vælger du en tid, kommer du
        videre til centrets egen booking.{' '}
        <Link to="/baner" style={{ color: theme.accent, fontWeight: 600 }}>Se ledige baner i din by</Link>.
      </p>
      <h2 style={{ fontSize: '17px', fontWeight: 700, color: theme.text, margin: '28px 0 12px' }}>Det arbejder vi på</h2>
      <p style={{ color: theme.textMid }}>Vi bygger PadelMakker sammen med spillerne. Lige nu arbejder vi på:</p>
      <ul style={{ margin: 0, paddingLeft: '1.25rem' }}>
        {ROADMAP_NEXT.map((item) => (
          <li key={item} style={{ marginBottom: '8px' }}>{item}</li>
        ))}
      </ul>
      <p style={{ color: theme.textMid }}>
        Længere ude: flere turneringsformater, værktøjer til klubber og arrangører, og mulighed for at stemme på de
        forbedringer, der betyder mest for dig. Har du et ønske, så skriv til os.
      </p>
      <h2 style={{ fontSize: '17px', fontWeight: 700, color: theme.text, margin: '28px 0 12px' }}>Kontakt og virksomhed</h2>
      <p style={{ color: theme.textMid }}>
        {LEGAL_INFO.legalName} · CVR-nr. {LEGAL_INFO.cvr}
      </p>
      <p style={{ marginBottom: 0, color: theme.textMid }}>
        Spørgsmål eller feedback:{' '}
        <a href={`mailto:${LEGAL_INFO.email}`} style={{ color: theme.accent, fontWeight: 600 }}>
          {LEGAL_INFO.email}
        </a>
      </p>
    </LegalPageLayout>
  );
}
