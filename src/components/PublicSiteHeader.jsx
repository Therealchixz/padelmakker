import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/AuthContext';
import { backStack } from '../lib/backStack';
import { useDarkMode } from '../lib/useDarkMode';
import { useGoBack } from '../lib/useCloseOnBack';
import { BackButton } from './BackButton';
import '../styles/public-site.css';

function Logo({ to, label }) {
  const [dark] = useDarkMode();
  return (
    <Link to={to} className="pm-pub-logo" aria-label={label}>
      <picture>
        <source srcSet={dark ? '/logo-brand-dark-nav.webp' : '/logo-brand-nav.webp'} type="image/webp" />
        <img src={dark ? '/logo-brand-dark.png' : '/logo-brand.png'} width={320} height={120} alt="PadelMakker" />
      </picture>
    </Link>
  );
}

/**
 * Fælles top for de offentlige undersider (samme punkter som forsidens menu).
 *
 * Kommer man inde fra appen (fx Profil → FAQ), er det en underside som alle andre: en tilbage-pil
 * og logoet. "Gå til appen" gav ingen mening for en, der stod i den.
 */
export function PublicSiteHeader() {
  const navigate = useNavigate();
  const goBack = useGoBack();
  const { session } = useAuth();

  if (session && backStack().cameFromApp()) {
    return (
      <header className="pm-pub-header pm-pub-header--app">
        <div className="pm-pub-inner pm-pub-header-row">
          <BackButton onBack={() => goBack('/dashboard/mere', { outside: true })} />
          <Logo to="/dashboard/hjem" label="Til appens forside" />
        </div>
      </header>
    );
  }
  return (
    <header className="pm-pub-header">
      <div className="pm-pub-inner pm-pub-header-row">
        <Logo to="/" label="PadelMakker forsiden" />
        <nav className="pm-pub-nav" aria-label="Hovedmenu">
          <NavLink to="/baner">Baner</NavLink>
          <NavLink to="/faq">FAQ</NavLink>
          <NavLink to="/hjaelp">Hjælp</NavLink>
        </nav>
        <div className="pm-pub-actions">
          {session ? (
            <button type="button" className="pm-pub-btn pm-pub-btn--solid" onClick={() => navigate('/dashboard/hjem')}>
              Gå til appen
            </button>
          ) : (
            <>
              <button type="button" className="pm-pub-btn" onClick={() => navigate('/login')}>Log ind</button>
              <button type="button" className="pm-pub-btn pm-pub-btn--solid pm-pub-signup" onClick={() => navigate('/opret')}>
                Opret profil
              </button>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
