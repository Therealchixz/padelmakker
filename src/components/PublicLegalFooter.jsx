import { Link } from 'react-router-dom';
import { LEGAL_INFO } from '../lib/legalInfo';
import '../styles/auth-sider.css';

const LINKS = [
  ['/hjaelp', 'Hjælp'],
  ['/om', 'Om PadelMakker'],
  ['/faq', 'FAQ'],
  ['/elo', 'ELO'],
  ['/events', 'Turneringer'],
  ['/app', 'Installér app'],
  ['/privatlivspolitik', 'Privatlivspolitik'],
  ['/handelsbetingelser', 'Handelsbetingelser'],
  ['/cookies', 'Cookies'],
];

/* Ingen '·'-skilletegn: på mobil endte de alene forrest på en linje (QA 14. okt. 2026). Afstanden (gap) skiller linkene. */
export function PublicLegalFooter() {
  return (
    <footer className="pm-public-legal-footer">
      <nav aria-label="Flere sider">
        {LINKS.map(([to, label]) => <Link key={to} to={to}>{label}</Link>)}
      </nav>
      <p>{LEGAL_INFO.legalName}, CVR {LEGAL_INFO.cvr}</p>
    </footer>
  );
}
