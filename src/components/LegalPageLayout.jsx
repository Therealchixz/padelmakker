import { useAuth } from '../lib/AuthContext';
import { LEGAL_INFO } from '../lib/legalInfo';
import { PublicPanel } from './PublicPanel';
import { PublicSiteHeader } from './PublicSiteHeader';
import { PublicSiteFooter } from './PublicSiteFooter';
import '../styles/public-site.css';

/**
 * Rammen om de offentlige tekstsider: fælles top og bund, titel og hvide kort.
 * På computer står titlen til venstre og kortene til højre.
 * @param {{
 *   title: string;
 *   lead?: import('react').ReactNode;  // kort tekst under titlen
 *   nav?: import('react').ReactNode;   // genveje på siden
 *   children: import('react').ReactNode;
 *   legal?: boolean;         // ét langt dokument (jura og regler) i ét kort, med dato
 *   showSignupCta?: boolean; // "Opret gratis profil" nederst for besøgende, der ikke er logget ind
 * }} props
 */
export function LegalPageLayout({ title, lead = null, nav = null, children, legal = false, showSignupCta = false }) {
  const { session } = useAuth();

  return (
    <div className="pm-legal-page pm-brand pm-pub pm-pub-page">
      <PublicSiteHeader />
      <main className="pm-pub-inner pm-pub-main pm-tekst">
        <div className="pm-tekst-top">
          <h1 className="pm-pub-h1">{title}</h1>
          {legal ? <p className="pm-pub-updated">Senest opdateret: {LEGAL_INFO.lastUpdated}</p> : null}
          {lead ? <p className="pm-pub-lead">{lead}</p> : null}
          {nav}
        </div>
        <div className="pm-legal-prose pm-tekst-krop">
          {legal ? <div className="pm-tk pm-tk--dokument">{children}</div> : children}
          {showSignupCta && !session ? (
            <PublicPanel title="Klar til at finde din næste makker?" label="Opret gratis profil" to="/opret" />
          ) : null}
        </div>
      </main>
      <PublicSiteFooter />
    </div>
  );
}
