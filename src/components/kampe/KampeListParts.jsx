/**
 * Byggeklodserne til listerne på Kampe, så 2v2, Americano, Liga og Mine kampe er bygget ens:
 * overskrift med Filter · kampene delt op efter dag · stille genveje nederst · tom-tilstand.
 */
import { ChevronLeft, ChevronRight, SlidersHorizontal } from 'lucide-react';
import { groupByDay } from '../../lib/kampeDayGroups.js';
import '../../styles/kampe-liste.css';

/**
 * "5 åbne kampe" til venstre og Filter til højre. Aktive filtre står nedenunder og fjernes med ét tryk.
 *
 * @param {{
 *   title: string,
 *   onBack?: () => void,
 *   onFilterOpen?: () => void,
 *   filterCount?: number,
 *   filterChips?: { id: string, label: string, ariaLabel?: string, onClick: () => void }[],
 * }} props
 */
export function KampeListHead({ title, onBack = undefined, onFilterOpen = undefined, filterCount = 0, filterChips = [] }) {
  return (
    <div className="pm-kl-head">
      <div className="pm-kl-head-row">
        {onBack ? (
          <button type="button" className="pm-kl-back" onClick={onBack} aria-label="Tilbage til de åbne kampe">
            <ChevronLeft size={20} aria-hidden />
          </button>
        ) : null}
        <h2>{title}</h2>
        {onFilterOpen ? (
          <button
            type="button"
            className="pm-kl-filter"
            onClick={onFilterOpen}
            aria-haspopup="dialog"
            aria-label={filterCount > 0
              ? `Filter og søgning, ${filterCount === 1 ? '1 aktivt filter' : `${filterCount} aktive filtre`}`
              : 'Filter og søgning'}
          >
            <SlidersHorizontal size={16} strokeWidth={2.25} aria-hidden />
            <span>Filter</span>
            {filterCount > 0 ? <b aria-hidden>{filterCount}</b> : null}
          </button>
        ) : null}
      </div>
      {filterChips.length > 0 ? (
        <div className="pm-kl-chips">
          {filterChips.map((chip) => (
            <button key={chip.id} type="button" className="pm-kl-chip pm-hit-44" onClick={chip.onClick} aria-label={chip.ariaLabel}>
              {chip.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/**
 * Kampene delt op efter dag. Listen skal være sorteret i forvejen.
 *
 * @template T
 * @param {{ items: T[], getDate: (item: T) => unknown, renderItem: (item: T) => import('react').ReactNode, showDistance?: boolean }} props
 */
export function KampeDayList({ items, getDate, renderItem, showDistance = false }) {
  return (
    <div className="pm-kl-days">
      {groupByDay(items, getDate).map((g) => (
        <section key={g.key} className="pm-kl-day">
          <h3>{g.label}{showDistance && g.note ? <small>{g.note}</small> : null}</h3>
          <div className="pm-kl-cards">{g.items.map(renderItem)}</div>
        </section>
      ))}
    </div>
  );
}

/** En gruppe uden dag, fx "Ligaer med åben tilmelding". */
export function KampeSection({ title, note = '', children }) {
  return (
    <div className="pm-kl-days">
      <section className="pm-kl-day">
        <h3>{title}{note ? <small>{note}</small> : null}</h3>
        <div className="pm-kl-cards">{children}</div>
      </section>
    </div>
  );
}

/**
 * Stille rækker nederst: "Kampe i gang · 2", "Find en makker".
 *
 * @param {{ links: ({ id: string, label: string, copy?: string, count?: number, onClick: () => void } | null | false | undefined)[] }} props
 */
export function KampeLinks({ links }) {
  const shown = (links || []).flatMap((l) => (l ? [l] : []));
  if (shown.length === 0) return null;
  return (
    <div className="pm-kl-links">
      {shown.map((l) => (
        <button key={l.id} type="button" onClick={l.onClick}>
          <span className="pm-kl-links-copy">
            <b>{l.label}</b>
            {l.copy ? <small>{l.copy}</small> : null}
          </span>
          {l.count != null ? <span className="pm-kl-links-count">{l.count}</span> : null}
          <ChevronRight size={18} aria-hidden />
        </button>
      ))}
    </div>
  );
}

/** "Passer ingen af dem?" under listen, så der altid er en vej videre. */
export function KampeOwn({ copy, label, onClick }) {
  return (
    <div className="pm-kl-own">
      <p>{copy}</p>
      <button type="button" onClick={onClick}>{label}</button>
    </div>
  );
}

/**
 * Tom-tilstand: hvad kan man gøre nu. Overskriften står normalt i KampeListHead; `title` er til
 * steder uden den.
 * `primary` er skærmens hovedhandling og er derfor lime.
 *
 * @param {{ title?: string, copy: string, primary?: { label: string, onClick: () => void }, secondary?: { label: string, onClick: () => void } | null }} props
 */
export function KampeEmpty({ title = '', copy, primary = undefined, secondary = null }) {
  return (
    <div className="pm-kl-empty">
      {title ? <h3>{title}</h3> : null}
      <p>{copy}</p>
      {primary ? <button type="button" className="pm-kl-empty-main" onClick={primary.onClick}>{primary.label}</button> : null}
      {secondary ? <button type="button" className="pm-kl-empty-more" onClick={secondary.onClick}>{secondary.label}</button> : null}
    </div>
  );
}

/** Filteret skjuler alt: samme tekst og knap på 2v2, Americano og Liga. */
export function KampeFilterEmpty({ onReset }) {
  return (
    <KampeEmpty
      copy="Dit filter skjuler det, der er. Nulstil det for at se det hele."
      primary={{ label: 'Nulstil filter', onClick: onReset }}
    />
  );
}

/** Rolige pladsholdere i samme størrelse som kortene, mens listen hentes første gang. */
export function KampeListSkeleton({ label = 'Henter kampe' }) {
  return (
    <div className="pm-kl-days pm-kl-ghost" role="status" aria-label={label}>
      <div className="pm-kl-day">
        <span className="pm-kl-ghost-line" />
        <div className="pm-kl-cards"><span className="pm-kl-ghost-card" /><span className="pm-kl-ghost-card" /></div>
      </div>
    </div>
  );
}
