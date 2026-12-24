import { Link } from 'react-router-dom';
import { BookOpen, CircleHelp, Info, Mail, MapPin, Smartphone, Trophy } from 'lucide-react';
import { LegalPageLayout } from '../components/LegalPageLayout';
import { TekstGruppe, TekstKort, TekstLinks } from '../components/TekstKort';

const LINKS = [
  [CircleHelp, 'Ofte stillede spørgsmål', '/faq'],
  [BookOpen, 'Sådan virker ELO', '/elo'],
  [Smartphone, 'Læg PadelMakker på telefonen', '/app'],
  [MapPin, 'Ledige baner i din by', '/baner'],
  [Trophy, 'Kommende turneringer', '/events'],
  [Info, 'Om PadelMakker', '/om'],
];

export function HelpContactPage() {
  return (
    <LegalPageLayout
      title="Hjælp og kontakt"
      lead="Har du spørgsmål, problemer med login eller forslag til PadelMakker? Vi hjælper gerne."
    >
      <TekstKort title="Skriv til os">
        <p>
          Vi bestræber os på at svare inden for et par hverdage. Er der en fejl, så skriv gerne, hvad du gjorde, og hvilken
          telefon eller browser du bruger, og send et skærmbillede, hvis du kan.
        </p>
        <a className="pm-tk-knap" href="mailto:kontakt@padelmakker.dk"><Mail size={18} aria-hidden />kontakt@padelmakker.dk</a>
      </TekstKort>

      <TekstGruppe id="hjaelp-find-svar" title="Find svar selv">
        <TekstLinks links={LINKS} />
      </TekstGruppe>

      <TekstKort title="Baner og booking">
        <p>
          Priser, afbestilling og betaling aftaler du med centret. PadelMakker viser de{' '}
          <Link to="/baner">ledige tider</Link> og sender dig videre til centrets egen side.
        </p>
      </TekstKort>
    </LegalPageLayout>
  );
}
