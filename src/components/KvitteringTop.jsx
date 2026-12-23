import '../styles/opret-kvittering.css';

/** Den mørke top med lime flueben: "Kampen er oprettet", "Resultatet er sendt", "Velkommen". */
export function KvitteringTop({ title, text = '' }) {
  return (
    <header className="pm-kvit-top">
      <span className="pm-kvit-mark" aria-hidden>
        <svg viewBox="0 0 24 24"><path pathLength="1" d="M5.5 12.6l4.3 4.3 8.7-9.4" /></svg>
      </span>
      <h1>{title}</h1>
      {text ? <p>{text}</p> : null}
    </header>
  );
}
