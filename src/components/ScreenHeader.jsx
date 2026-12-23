import { useContext, useEffect, useState } from 'react';
import { MessageCircle } from 'lucide-react';
import { BackButton } from './BackButton';
import { NotificationBell } from './NotificationBell';
import { MessagesShortcutContext } from '../lib/messagesShortcut';

const MOBILE_QUERY = '(max-width: 768px)';

function useIsMobileView() {
  const [mobile, setMobile] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia(MOBILE_QUERY).matches
      : false,
  );
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined;
    const mq = window.matchMedia(MOBILE_QUERY);
    const onChange = () => setMobile(mq.matches);
    onChange();
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);
  return mobile;
}

/**
 * Fælles toplinje for appens hovedsider (Hjem, Makkere, Baner, Kampe, Rangliste,
 * Beskeder, Min profil). Ejeren 4. nov. 2026: "Én fælles toplinje" — før havde
 * hver fane sin egen titel med forskellig størrelse, afstand og placering.
 *
 * - Titlen er sidens <h1>, så skærmlæsere kan hoppe til den.
 * - Sidens egne knapper står til højre (`actions`).
 * - På mobil står notifikationsklokken altid yderst til højre. På computer ligger
 *   den i den øverste bjælke ved navnet, så den vises ikke her.
 * - Besked-knappen staar paa alle hovedsider (H-designet), saa Beskeder altid er eet
 *   tryk vaek, selv om den ikke har sin egen plads i bundmenuen. Slaas fra med
 *   `showMessages={false}` (fx paa selve Beskeder-siden).
 * - Beskeder, klokken og sidens egne ikonknapper er ens hvide cirkler paa 44 px
 *   (`pm-header-icon-btn`), med det samme blaa tal for ulaeste (ejeren 16. dec. 2026).
 * - `back` giver en tilbage-pil foran titlen (BackButton; `backTo` bruges, når siden er åbnet direkte): `back` (altid) eller `back="mobile"` (kun
 *   paa telefon, hvor siden naas fra Profil; paa computer staar den i menuen).
 * - Undersider med tilbage-pil (Notifikationer, filtre, opret kamp) har deres
 *   egen `pm-subpage-head` og bruger ikke denne.
 */
export function ScreenHeader({ title, back = false, backTo = '/dashboard/mere', leading = null, actions = null, showBell = true, showMessages = true, bellTourForceOpen = false, className = '' }) {
  const isMobile = useIsMobileView();
  // Klokken staar i toplinjen paa baade telefon og computer (paa computer laa den foer gemt i konto-menuen).
  const bell = showBell;
  const messages = useContext(MessagesShortcutContext);
  const chat = showMessages && messages ? messages : null;
  const unread = chat ? Number(chat.unread) || 0 : 0;
  return (
    <header className={`pm-screen-header${className ? ` ${className}` : ''}`}>
      {back === true || (back === 'mobile' && isMobile) ? <BackButton fallback={backTo} className="pm-subpage-head-back pm-screen-header-back" /> : null}
      {leading ? <div className="pm-screen-header-leading">{leading}</div> : null}
      <h1 className="pm-screen-header-title">{title}</h1>
      {actions || bell || chat ? (
        <div className="pm-screen-header-actions">
          {actions}
          {chat ? (
            <button
              type="button"
              className="pm-header-icon-btn pm-header-chat-btn"
              onClick={chat.open}
              aria-label={unread > 0 ? `Beskeder, ${unread} ulæste` : 'Beskeder'}
            >
              <MessageCircle size={20} strokeWidth={2} aria-hidden />
              {unread > 0 ? <span className="pm-header-icon-badge" aria-hidden>{unread > 9 ? '9+' : unread}</span> : null}
            </button>
          ) : null}
          {bell ? <NotificationBell tourForceOpen={bellTourForceOpen} /> : null}
        </div>
      ) : null}
    </header>
  );
}
