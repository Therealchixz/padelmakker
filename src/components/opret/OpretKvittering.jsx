import { useState } from 'react';
import { CalendarPlus, Link2, Share2 } from 'lucide-react';
import { AppModal } from '../AppModal';
import { KvitteringTop } from '../KvitteringTop';

/**
 * Kvitteringen, når en kamp, turnering eller liga er oprettet (ejeren 23. dec. 2026: den gamle
 * "passer ikke så meget ind i temaet"). Den fortsætter trinnene: samme mørke top, nu med et lime
 * flueben, og samme kort, som de andre ser på Kampe. Det næste, der hjælper, er at sende den til
 * makkerne, så det er den lime knap.
 *
 * Fylder hele skærmen på telefonen og er et vindue på en computer. "Færdig", telefonens tilbage og
 * Escape lukker den.
 *
 * @param {{
 *   title: string,
 *   when: string,
 *   news: string,
 *   inviteTitle?: string,
 *   invite?: string,
 *   url: string,
 *   onShare: () => void,
 *   onOpen?: () => void,
 *   onAddToCalendar?: () => void,
 *   onClose: () => void,
 *   showToast: (message: string, type?: 'error' | 'success' | 'info') => void,
 *   children: import('react').ReactNode,
 * }} props
 *   onOpen: er der ikke flere, der skal inviteres, åbner den lime knap det, man har oprettet.
 *   news: hvad der sker nu, fx hvem der har fået besked. children: kortet fra Kampe, som åbner det, man lige har oprettet.
 */
export function OpretKvittering({
  title, when, news, inviteTitle = '', invite = '', url, onShare, onOpen = undefined, onAddToCalendar = undefined, onClose, showToast, children,
}) {
  const [copied, setCopied] = useState(false);

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      showToast('Linket kunne ikke kopieres. Brug "Send til makkere".', 'error');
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
        <KvitteringTop title={title} text={when} />

        <div className="pm-kvit-body">
          {children}
          <p className="pm-kvit-news">{news}</p>
          <section className="pm-kvit-card">
            {inviteTitle ? <h2>{inviteTitle}</h2> : null}
            {invite ? <p>{invite}</p> : null}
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
          {onOpen ? (
            <button type="button" className="pm-kvit-share" onClick={onOpen}>Se turneringen</button>
          ) : (
            <button type="button" className="pm-kvit-share" onClick={onShare}>
              <Share2 size={20} aria-hidden />
              Send til makkere
            </button>
          )}
          <button type="button" className="pm-kvit-done" onClick={onClose}>Færdig</button>
        </footer>
      </div>
    </AppModal>
  );
}
