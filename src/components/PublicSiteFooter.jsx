import { Link } from 'react-router-dom';
import { Mail } from 'lucide-react';
import { LEGAL_INFO, LEGAL_LINKS } from '../lib/legalInfo';
import '../styles/public-site.css';

const GROUPS = [
  ['pm-bund-spil', 'Spil', [
    ['/baner', 'Baner'],
    ['/events', 'Turneringer'],
    ['/elo', 'Sådan virker ELO'],
  ]],
  ['pm-bund-hjaelp', 'Hjælp', [
    ['/faq', 'Spørgsmål og svar'],
    ['/hjaelp', 'Hjælp og kontakt'],
    ['/app', 'Læg på telefonen'],
  ]],
];

/** Fælles bund for forsiden og alle offentlige undersider: mørk flade med logo, to grupper links og jura nederst. */
export function PublicSiteFooter() {
  return (
    <footer className="pm-pub-footer">
      <div className="pm-pub-inner">
        <div className="pm-pub-footer-top">
          <div className="pm-pub-footer-brand">
            <Link to="/" className="pm-pub-logo" aria-label="PadelMakker forsiden">
              <picture>
                <source srcSet="/logo-brand-dark-nav.webp" type="image/webp" />
                <img src="/logo-brand-dark.png" width={320} height={120} alt="PadelMakker" loading="lazy" />
              </picture>
            </Link>
            <a className="pm-pub-footer-mail" href={`mailto:${LEGAL_INFO.email}`}>
              <Mail size={17} aria-hidden />
              {LEGAL_INFO.email}
            </a>
          </div>
          {GROUPS.map(([id, title, links]) => (
            <nav key={id} aria-labelledby={id}>
              <p id={id} className="pm-pub-footer-title">{title}</p>
              {links.map(([to, label]) => <Link key={to} to={to}>{label}</Link>)}
            </nav>
          ))}
        </div>
        <div className="pm-pub-footer-base">
          <nav aria-label="Om os og jura">
            <Link to="/om">Om PadelMakker</Link>
            {LEGAL_LINKS.map(([to, label]) => <Link key={to} to={to}>{label}</Link>)}
          </nav>
          <p>© {new Date().getFullYear()} {LEGAL_INFO.legalName}, CVR {LEGAL_INFO.cvr}</p>
        </div>
      </div>
    </footer>
  );
}
