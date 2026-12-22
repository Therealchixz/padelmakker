import { Link } from 'react-router-dom';
import { LEGAL_INFO } from '../lib/legalInfo';
import '../styles/public-site.css';

const LINKS = [
  ['/baner', 'Baner'],
  ['/hjaelp', 'Hjælp og kontakt'],
  ['/om', 'Om PadelMakker'],
  ['/app', 'Læg på telefonen'],
  ['/faq', 'Spørgsmål og svar'],
  ['/events', 'Turneringer'],
  ['/elo', 'Sådan virker ELO'],
];

const LEGAL_LINKS = [
  ['/privatlivspolitik', 'Privatlivspolitik'],
  ['/handelsbetingelser', 'Handelsbetingelser'],
  ['/cookies', 'Cookies'],
];

/** Fælles bund for forsiden og alle offentlige undersider. */
export function PublicSiteFooter() {
  return (
    <footer className="pm-pub-footer">
      <div className="pm-pub-inner">
        <nav className="pm-pub-footer-links" aria-label="Flere sider">
          {LINKS.map(([to, label]) => <Link key={to} to={to}>{label}</Link>)}
        </nav>
        <div className="pm-pub-footer-base">
          <span>
            © 2026 PadelMakker, CVR {LEGAL_INFO.cvr}. Skriv til{' '}
            <a href={`mailto:${LEGAL_INFO.email}`}>{LEGAL_INFO.email}</a>
          </span>
          <nav aria-label="Juridisk">
            {LEGAL_LINKS.map(([to, label]) => <Link key={to} to={to}>{label}</Link>)}
          </nav>
        </div>
      </div>
    </footer>
  );
}
