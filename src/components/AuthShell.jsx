import { ChevronLeft } from 'lucide-react';
import { useDarkMode } from '../lib/useDarkMode';
import { font, theme } from '../lib/platformTheme';
import { circleBtn, screenHeading, screenSub } from '../lib/onboardingStyles';
import { PublicLegalFooter } from './PublicLegalFooter';
import '../styles/auth-sider.css';

/**
 * Rammen om de små sider omkring log ind og oprettelse (SMS-kode, bekræft e-mail, ny adgangskode,
 * færdiggør profil, afmeld mails). Samme udseende som /login: logo øverst, stor overskrift, felter på bunden.
 */
export function AuthShell({ title, text = null, onBack, backLabel = 'Tilbage', children }) {
  const [dark] = useDarkMode();
  return (
    <main className="pm-root pm-brand" style={{ fontFamily: font, background: theme.bg, minHeight: '100dvh', color: theme.text, paddingBottom: 'max(40px, env(safe-area-inset-bottom))' }}>
      <div className="pm-auth-narrow">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', minHeight: 44, marginBottom: 28 }}>
          {onBack ? (
            <button type="button" onClick={onBack} aria-label={backLabel} style={circleBtn}><ChevronLeft size={22} aria-hidden /></button>
          ) : null}
          <picture>
            <source srcSet={dark ? '/logo-brand-dark-nav.webp' : '/logo-brand-nav.webp'} type="image/webp" />
            <img src={dark ? '/logo-brand-dark.png' : '/logo-brand.png'} alt="PadelMakker" style={{ height: 32, display: 'block' }} />
          </picture>
        </div>
        <h1 style={{ ...screenHeading, margin: 0 }}>{title}</h1>
        {text ? <p style={{ ...screenSub, marginBottom: 0 }}>{text}</p> : null}
        <div style={{ marginTop: 24 }}>{children}</div>
        <PublicLegalFooter />
      </div>
    </main>
  );
}
