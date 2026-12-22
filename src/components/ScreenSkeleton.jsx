import { ScreenHeader } from './ScreenHeader';

/**
 * Det, man ser, mens en side hentes første gang: sidens rigtige toplinje og rolige grå
 * flader, hvor indholdet kommer. Den samme bruges, både mens koden og mens tallene hentes,
 * så man kun ser ét skift i stedet for to (ejeren 22. dec. 2026: "blinker 2 gange").
 */
export function ScreenSkeleton({ title = '', back = false, backTo, rows = 4, header = true }) {
  return (
    <div aria-busy="true">
      {header && title ? <ScreenHeader title={title} back={back} {...(backTo ? { backTo } : {})} /> : null}
      <div className="pm-screen-skeleton" role="status">
        <span className="pm-screen-skeleton-label">Indlæser…</span>
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className={`pm-screen-skeleton-row${i === 0 ? ' is-tall' : ''}`} aria-hidden />
        ))}
      </div>
    </div>
  );
}
