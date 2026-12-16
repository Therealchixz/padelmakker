/**
 * Fælles kort til listerne på Kampe, så 2v2-kampe, Americano/Mexicano og ligaer ser
 * ens ud (ejeren 16. dec. 2026: "Americano og Liga bruger en anden slags kort end 2v2").
 *
 * Opbygning, den samme for alle tre:
 *   dato til venstre · titel, tid/sted og små mærker i midten · status til højre
 *   (evt. en note) · pladser og antal · én knap.
 *
 * Kortet åbner detaljen ved tryk. Knappen i bunden gør det, den siger (fx "Tilmeld mig").
 */

const DA_MONTHS_SHORT = ['jan', 'feb', 'mar', 'apr', 'maj', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];
const MIDDOT = '·';

/** "2026-12-25" → { day: 25, mon: 'dec' } til datofeltet i venstre side. */
export function listDateParts(dateVal) {
  if (!dateVal) return null;
  const d = new Date(`${String(dateVal).slice(0, 10)}T00:00:00`);
  if (Number.isNaN(d.getTime())) return null;
  return { day: d.getDate(), mon: DA_MONTHS_SHORT[d.getMonth()] };
}

export function listBadgeToneClass(tone) {
  if (tone === 'live') return 'pm-kampe-v2-badge--live';
  if (tone === 'open') return 'pm-kampe-v2-badge--open';
  if (tone === 'full') return 'pm-kampe-v2-badge--full';
  if (tone === 'closed') return 'pm-kampe-v2-badge--closed';
  if (tone === 'warm') return 'pm-kampe-v2-badge--warm';
  if (tone === 'green') return 'pm-kampe-v2-badge--green';
  if (tone === 'danger') return 'pm-kampe-v2-badge--danger';
  if (tone === 'lost') return 'pm-kampe-v2-badge--lost';
  return 'pm-kampe-v2-badge--neutral';
}

/**
 * Pladser som en række små felter (Americano-spillere og liga-hold). Dine egne
 * pladser er lime ("det er dit"), de optagne mørke og de ledige lyse.
 */
/** @param {{ taken: number, max: number, mine?: number, label: string }} props */
export function ListSlots({ taken, max, mine = 0, label }) {
  const total = Number(max) || 0;
  if (total <= 0 || total > 32) return null;
  const filled = Math.min(total, Math.max(0, Number(taken) || 0));
  const own = Math.min(filled, Math.max(0, Number(mine) || 0));
  return (
    <div className="pm-list-slots" style={{ '--pm-slots': total }} role="img" aria-label={label}>
      {Array.from({ length: total }, (_, i) => (
        <span key={i} className={i < own ? 'is-mine' : i < filled ? 'is-taken' : undefined} />
      ))}
    </div>
  );
}

/**
 * "3/12 spillere · 9 pladser ledige" — samme ordlyd som på 2v2-kortene.
 * @param {{ filled: number, max: number, unit?: string, full?: boolean }} props
 */
export function ListRosterCount({ filled, max, unit = 'spillere', full = false }) {
  const left = max > 0 ? Math.max(0, max - filled) : 0;
  return (
    <div className="pm-kampe-v2-list-roster-meta">
      <span className="pm-kampe-v2-list-roster-count">
        {max > 0 ? `${filled}/${max} ${unit}` : `${filled} ${unit}`}
      </span>
      {left > 0 ? (
        <span className="pm-kampe-v2-list-roster-open">
          {MIDDOT} {left} {left === 1 ? 'plads' : 'pladser'} ledig{left === 1 ? '' : 'e'}
        </span>
      ) : null}
      {full ? <span className="pm-kampe-v2-list-roster-full">{MIDDOT} Fuldt</span> : null}
    </div>
  );
}

/**
 * Knappen nederst. Med `onClick` er det en rigtig knap; uden er det kun en etiket,
 * og et tryk åbner kortet (som før på Americano: "Tilmeld" åbner turneringen).
 *
 * @param {{
 *   label: string,
 *   onClick?: () => void,
 *   disabled?: boolean,
 *   secondary?: boolean,
 *   icon?: import('react').ReactNode,
 * }} props
 */
export function ListCardCta({ label, onClick, disabled = false, secondary = false, icon = null }) {
  const cls = `pm-kampe-v2-list-cta pm-kampe-v2-list-cta--block${secondary ? ' pm-kampe-v2-list-cta--secondary' : ''}`;
  return (
    <div className="pm-kampe-v2-list-card-cta-row">
      {onClick ? (
        <button
          type="button"
          className={cls}
          onClick={(e) => { e.stopPropagation(); onClick(); }}
          disabled={disabled}
        >
          {icon}
          {label}
        </button>
      ) : (
        <span className={cls}>
          {icon}
          {label}
        </span>
      )}
    </div>
  );
}

/**
 * @param {{
 *   id?: string,
 *   date?: string | null,
 *   title: import('react').ReactNode,
 *   meta?: import('react').ReactNode,
 *   chips?: { label: string, tone?: string }[],
 *   badge?: { label: string, tone?: string } | null,
 *   unreadCount?: number,
 *   note?: import('react').ReactNode,
 *   noteDanger?: boolean,
 *   dull?: boolean,
 *   ariaLabel: string,
 *   onClick?: () => void,
 *   style?: import('react').CSSProperties,
 *   children?: import('react').ReactNode,
 * }} props
 */
export function EventListCard({
  id,
  date = null,
  title,
  meta = null,
  chips = [],
  badge = null,
  unreadCount = 0,
  note = null,
  noteDanger = false,
  dull = false,
  ariaLabel,
  onClick,
  style,
  children,
}) {
  const parts = listDateParts(date);
  const visibleChips = (chips || []).filter((c) => c && c.label);
  return (
    <div
      role="button"
      tabIndex={0}
      id={id}
      className={`pm-kampe-v2-list-card${dull ? ' pm-kampe-v2-list-card--dull' : ''}${unreadCount ? ' pm-kampe-v2-list-card--unread' : ''}`}
      onClick={onClick}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return;
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick?.(); }
      }}
      aria-label={ariaLabel}
      style={style}
    >
      <div className="pm-kampe-v2-list-card-top">
        {parts ? (
          <div className="pm-kampe-v2-list-date-badge">
            <b>{parts.day}</b>
            <span>{parts.mon}</span>
          </div>
        ) : null}
        <div className="pm-kampe-v2-list-card-main">
          <div className="pm-kampe-v2-list-datetime pm-kampe-v2-list-datetime--primary">{title}</div>
          <div className="pm-kampe-v2-list-meta">
            {meta ? <div className="pm-kampe-v2-list-meta-time">{meta}</div> : null}
            {visibleChips.length > 0 ? (
              <div className="pm-kampe-v2-list-meta-levels">
                {visibleChips.map((c) => (
                  <span key={c.label} className={`pm-kampe-v2-list-meta-chip pm-kampe-v2-list-meta-chip--${c.tone || 'neutral'}`}>
                    {c.label}
                  </span>
                ))}
              </div>
            ) : null}
          </div>
        </div>
        {badge || unreadCount > 0 ? (
          <div className="pm-kampe-v2-list-badges">
            {badge ? (
              <span className={`pm-kampe-v2-badge ${listBadgeToneClass(badge.tone)}`}>
                {badge.tone === 'live' ? <span className="pm-live-dot" /> : null}
                {badge.label}
              </span>
            ) : null}
            {unreadCount > 0 ? (
              <span className="pm-kampe-v2-list-unread">{unreadCount > 9 ? '9+' : unreadCount}</span>
            ) : null}
          </div>
        ) : null}
      </div>

      {note ? (
        <div className={`pm-kampe-v2-list-note${noteDanger ? ' pm-kampe-v2-list-note--danger' : ''}`}>
          <span className="pm-kampe-v2-list-note-dot" aria-hidden />
          {note}
        </div>
      ) : null}

      {children}
    </div>
  );
}
