import { ChevronLeft } from 'lucide-react';
import { ScreenHeader } from './ScreenHeader';
import '../styles/screen-state.css';

/**
 * Rolige grå flader, hvor indholdet kommer. Bruges overalt i stedet for "Henter…" og snurrende
 * hjul, så en side ikke springer, når tallene er her (ejeren 22. dec. 2026).
 *
 * @param {{ label?: string, rows?: number, tall?: boolean, low?: boolean, onCard?: boolean }} props
 *   tall: den første flade er høj (et kort). low: lave rækker, fx til en liste med navne.
 *   onCard: de står inde i et hvidt kort og skal derfor være grå.
 */
export function SkeletonRows({ label = 'Henter…', rows = 4, tall = false, low = false, onCard = false }) {
  return (
    <div className={`pm-screen-skeleton${low ? ' is-low' : ''}${onCard ? ' is-on-card' : ''}`} role="status">
      <span className="pm-screen-skeleton-label">{label}</span>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className={`pm-screen-skeleton-row${tall && i === 0 ? ' is-tall' : ''}`} aria-hidden />
      ))}
    </div>
  );
}

/**
 * Det, man ser, mens en side hentes første gang: sidens rigtige toplinje og rolige grå
 * flader, hvor indholdet kommer. Den samme bruges, både mens koden og mens tallene hentes,
 * så man kun ser ét skift i stedet for to (ejeren 22. dec. 2026: "blinker 2 gange").
 */
export function ScreenSkeleton({ title = '', back = false, backTo = undefined, subpage = false, showMessages = true, rows = 4 }) {
  if (subpage) {
    return (
      <div aria-busy="true">
        <div className="pm-subpage-head">
          <span className="pm-subpage-head-back" aria-hidden><ChevronLeft size={20} /></span>
          <h1 className="pm-subpage-head-title">{title}</h1>
        </div>
        <div className="pm-detail-state"><SkeletonRows rows={rows} /></div>
      </div>
    );
  }
  return (
    <div aria-busy="true">
      {title ? <ScreenHeader title={title} back={back} showMessages={showMessages} {...(backTo ? { backTo } : {})} /> : null}
      <SkeletonRows rows={rows} tall />
    </div>
  );
}
