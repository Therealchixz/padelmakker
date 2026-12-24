import { Link } from 'react-router-dom';
import { LegalPageLayout } from '../components/LegalPageLayout';
import { TekstKort } from '../components/TekstKort';
import { LEGAL_INFO } from '../lib/legalInfo';

/** Det vi arbejder på nu. Ingen datoer: vi lover ikke tidspunkter, vi ikke kan holde. */
const ROADMAP_NEXT = [
  'Endnu bedre forslag til makkere ud fra niveau, område og aktivitet.',
  'Færre og mere relevante notifikationer.',
  'Flere centre og bookingsystemer i baneoversigten.',
  'Mere statistik om din form og udvikling over tid.',
];

const USES = [
  'Finde spillere på dit niveau i nærheden.',
  'Oprette en kamp eller melde dig på en, taste resultatet og følge din ELO.',
  'Spille Liga med et fast hold, stilling og kampprogram.',
  'Holde en Americano eller Mexicano. Vi laver rundeplanen og holder stillingen.',
  'Se dig selv på ranglisten i dit område.',
  'Skrive med de andre, privat eller i kampens chat.',
];

export function OmPage() {
  return (
    <LegalPageLayout
      title="Om PadelMakker"
      lead="PadelMakker hjælper dig med at finde nogen at spille padel med og en bane at spille på. Den er dansk, gratis og lavet til dem, der gerne vil spille mere, men tit mangler en fjerde."
      showSignupCta
    >
      <TekstKort title="Hvad kan du bruge det til?">
        <ul className="pm-tk-linjer">{USES.map((item) => <li key={item}>{item}</li>)}</ul>
      </TekstKort>

      <TekstKort title="Ledige baner">
        <p>
          Vi viser ledige tider fra over 140 centre i hele landet og har links til over 100 mere. Vælger du en tid, kommer du
          videre til centrets egen booking.
        </p>
        <p><Link to="/baner">Se ledige baner i din by</Link></p>
      </TekstKort>

      <TekstKort title="Det arbejder vi på">
        <ul className="pm-tk-linjer">{ROADMAP_NEXT.map((item) => <li key={item}>{item}</li>)}</ul>
        <p>
          Længere ude: flere turneringsformater, værktøjer til klubber og arrangører, og mulighed for at stemme på de
          forbedringer, der betyder mest for dig. Har du et ønske, så skriv til os.
        </p>
      </TekstKort>

      <TekstKort title="Kontakt og virksomhed">
        <p>{LEGAL_INFO.legalName}, CVR-nr. {LEGAL_INFO.cvr}</p>
        <p><a href={`mailto:${LEGAL_INFO.email}`}>{LEGAL_INFO.email}</a></p>
      </TekstKort>
    </LegalPageLayout>
  );
}
