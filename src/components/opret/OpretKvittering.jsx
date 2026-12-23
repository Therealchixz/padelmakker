import { useState } from 'react';
import { CalendarPlus, Link2, Share2 } from 'lucide-react';
import { AppModal } from '../AppModal';
import '../../styles/opret-kvittering.css';

/**
 * Kvitteringen, når en kamp, turnering eller liga er oprettet (ejeren 23. dec. 2026: den gamle
 * "passer ikke så meget ind i temaet"). Den fortsætter trinnene: samme mørke top, nu med et lime
 * flueben, og samme kort, som de andre ser på Kampe. Det næste, der hjælper, er at sende den til
 * vennerne, så det er den lime knap.
 *
 * Fylder hele skærmen på telefonen og er et vindue på en computer. "Færdig", telefonens tilbage og
 * Escape lukker den.
 *
 * @param {{
 *   title: string,
 *   when: string,
 *   news: string,
 *   inviteTitle: string,
 *   invite: string,
 *   url: string,
 *   onShare: () => void,
 *   onAddToCalendar?: () => void,
 *   onClose: () => void,
 *   showToast: (message: string, type?: 'error' | 'success' | 'info') => void,
 *   children: import('react').ReactNode,
 * }} props
 *   news: hvad der sker nu, fx hvem der har fået besked. children: kortet fra Kampe, som åbner det, man lige har oprettet.
 */
export function OpretKvittering({
  title, when, news, inviteTitle, invite, url, onShare, onAddToCalendar = undefined, onClose, showToast, children,
}) {
  const [copied, setCopied] = useState(false);

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      showToast('Linket kunne ikke kopieres. Brug "Send til venner".', 'error');
    }
  };

  return (
    <AppModal
      open
      onClose={onClose}
      ariaLabel={title}
      className="pm-kvit-bag"
      maxWidth="480px"
      zIndex={1200}
      closeOnBackdrop={false}
      contentStyle={{ border: 0, borderRadius: 'var(--pm-radius-lg)', background: 'var(--pm-bg)' }}
    >
      <div className="pm-kvit">
        <header className="pm-kvit-top">
          <span className="pm-kvit-mark" aria-hidden>
            <svg viewBox="0 0 24 24"><path pathLength="1" d="M5.5 12.6l4.3 4.3 8.7-9.4" /></svg>
          </span>
          <h1>{title}</h1>
          <p>{when}</p>
        </header>

        <div className="pm-kvit-body">
          {children}
          <p className="pm-kvit-news">{news}</p>
          <section className="pm-kvit-card">
            <h2>{inviteTitle}</h2>
            <p>{invite}</p>
            <button type="button" className="pm-kvit-row" onClick={() => void copyLink()}>
              <Link2 size={20} aria-hidden />
              <span aria-live="polite">{copied ? 'Linket er kopieret' : 'Kopiér link'}</span>
            </button>
            {onAddToCalendar ? (
              <button type="button" className="pm-kvit-row" onClick={onAddToCalendar}>
                <CalendarPlus size={20} aria-hidden />
                <span>Tilføj til kalender</span>
              </button>
            ) : null}
          </section>
        </div>

        <footer className="pm-kvit-foot">
          <button type="button" className="pm-kvit-share" onClick={onShare}>
            <Share2 size={20} aria-hidden />
            Send til venner
          </button>
          <button type="button" className="pm-kvit-done" onClick={onClose}>Færdig</button>
        </footer>
      </div>
    </AppModal>
  );
}
