import { MapPin } from 'lucide-react';
import { PublicSiteHeader } from './PublicSiteHeader';
import { PublicSiteFooter } from './PublicSiteFooter';
import { font, theme } from '../lib/platformTheme';
import '../styles/public-site.css';
import '../styles/vindue.css';
import '../styles/delt-side.css';

/** Rammen om en delt kamp eller turnering: samme top og bund som resten af de offentlige sider. */
export function DeltSide({ children }) {
  return (
    <div className="pm-root pm-brand" style={{ fontFamily: font, background: theme.bg, minHeight: '100dvh', color: theme.text }}>
      <PublicSiteHeader />
      <main className="pm-pub-inner pm-pub-main pm-delt">{children}</main>
      <PublicSiteFooter />
    </div>
  );
}

/** "lørdag 26. dec" → "Lørdag 26. dec." */
function dayText(day) {
  if (!day) return '';
  return `${day.charAt(0).toUpperCase()}${day.slice(1)}${day.endsWith('maj') ? '' : '.'}`;
}

/** Kortet: hvornår, hvor og hvor mange der er med. Aldrig deltagernes navne. */
export function DeltKort({ time, day, place, tags = [], description = '', taken = 0, total = 0, seats, children }) {
  return (
    <div className="pm-delt-kort">
      <div className="pm-delt-tid">
        {time ? <b>{time}</b> : null}
        {day ? <span>{dayText(day)}</span> : null}
      </div>
      <p className="pm-delt-sted"><MapPin size={20} aria-hidden /> {place}</p>
      {tags.length > 0 ? <div className="pm-delt-maerker">{tags.map((t) => <span key={t}>{t}</span>)}</div> : null}
      {description ? <p className="pm-delt-tekst">{description}</p> : null}
      <div className="pm-delt-pladser">
        {total > 0 && total <= 8 ? (
          <i aria-hidden>{Array.from({ length: total }, (_, i) => <span key={i} className={i < taken ? 'er-taget' : undefined} />)}</i>
        ) : null}
        {seats}
      </div>
      <div className="pm-delt-knapper">{children}</div>
    </div>
  );
}

/** Mens siden henter, og når linket ikke virker længere. */
export function DeltVenter({ label }) {
  return <div className="pm-delt-venter" role="status" aria-label={label} />;
}
