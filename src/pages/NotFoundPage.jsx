import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../lib/AuthContext';
import { PadelRacketIcon } from '../components/PadelRacketIcon';
import { PublicSiteFooter } from '../components/PublicSiteFooter';
import { PublicSiteHeader } from '../components/PublicSiteHeader';

/**
 * 404: samme top og bund som de andre offentlige sider. Sider, der ikke findes, skal ikke i
 * Googles indeks (serveren svarer 200 til alle stier, så det klares med robots-meta).
 */
export function NotFoundPage() {
  const { session } = useAuth();

  useEffect(() => {
    if (typeof document === 'undefined') return undefined;
    const meta = document.createElement('meta');
    meta.name = 'robots';
    meta.content = 'noindex';
    document.head.appendChild(meta);
    return () => meta.remove();
  }, []);

  return (
    <div className="pm-root pm-brand pm-pub pm-pub-page">
      <PublicSiteHeader />
      <main className="pm-pub-inner pm-pub-main pm-pub-404">
        <PadelRacketIcon size={72} />
        <h1 className="pm-pub-h1">Siden findes ikke</h1>
        <p className="pm-pub-lead">
          {session ? 'Linket virker ikke længere.' : 'Det ser ud til, at bolden er landet uden for banen.'}
        </p>
        <Link className="pm-tk-knap" to={session ? '/dashboard/hjem' : '/'}>{session ? 'Gå til Hjem' : 'Gå til forsiden'}</Link>
      </main>
      <PublicSiteFooter />
    </div>
  );
}
