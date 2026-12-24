import { Link } from 'react-router-dom';
import { LEGAL_INFO, LEGAL_LINKS } from '../lib/legalInfo';
import '../styles/auth-sider.css';

/** Den lille bund på log ind og oprettelse: kun hjælp og jura, på én linje. Resten står på de offentlige sider. */
export function PublicLegalFooter() {
  return (
    <footer className="pm-public-legal-footer">
      <nav aria-label="Hjælp og jura">
        <Link to="/hjaelp">Hjælp</Link>
        {LEGAL_LINKS.map(([to, label, short]) => <Link key={to} to={to} aria-label={label}>{short}</Link>)}
      </nav>
      <p>© {new Date().getFullYear()} {LEGAL_INFO.legalName}, CVR {LEGAL_INFO.cvr}</p>
    </footer>
  );
}
