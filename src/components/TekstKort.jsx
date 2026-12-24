/**
 * Byggeklodser til de offentlige tekstsider (FAQ, Hjælp, Om, ELO, Læg på telefonen, regler
 * og jura), så de ligner Baner og resten af appen: hvide kort med runde hjørner på den lyse
 * bund (ejeren 24. dec. 2026: "er der nogle af de andre sider her, som skal opdateres?").
 */
import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';

/** Et hvidt kort med tekst. Uden `title` er det bare kortet. */
export function TekstKort({ title = '', children }) {
  return (
    <section className="pm-tk">
      {title ? <h2>{title}</h2> : null}
      {children}
    </section>
  );
}

/** En overskrift uden på kortene, når der hører flere ting til den. */
export function TekstGruppe({ id, title, children }) {
  return (
    <section className="pm-tk-gruppe" aria-labelledby={id}>
      <h2 id={id}>{title}</h2>
      {children}
    </section>
  );
}

/** Trin med tal i en cirkel. @param {{ steps: import('react').ReactNode[] }} props */
export function TekstTrin({ steps }) {
  return (
    <ol className="pm-tk-trin">
      {steps.map((step, i) => <li key={i}><b aria-hidden>{i + 1}</b><span>{step}</span></li>)}
    </ol>
  );
}

/** Navn til venstre, tal til højre. @param {{ rows: [string, string][] }} props */
export function TekstTal({ rows }) {
  return (
    <dl className="pm-tk-tal">
      {rows.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}
    </dl>
  );
}

/** Linjer, der fører videre. @param {{ links: [import('react').ElementType, string, string][] }} props */
export function TekstLinks({ links }) {
  return (
    <ul className="pm-tk pm-tk-links">
      {links.map(([Icon, label, to]) => (
        <li key={to}>
          <Link to={to}><Icon size={20} aria-hidden /><span>{label}</span><ChevronRight size={18} aria-hidden /></Link>
        </li>
      ))}
    </ul>
  );
}
