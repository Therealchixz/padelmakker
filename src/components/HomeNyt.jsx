import { useState } from 'react';
import { CalendarPlus, ChevronRight, Trophy } from 'lucide-react';
import { AvatarCircle } from './AvatarCircle';
import { NYT_MIN, nytLine } from '../lib/homeNyt';

// Seks fra starten, så appen ser levende ud (ejeren 25. dec. 2026: "mindst de sidste 5-7 ting").
const FIRST = NYT_MIN;
const MORE = 5;

function NytIcon({ faces, icon }) {
  if (faces.length > 1) {
    return (
      <span className="pm-nyt-par" aria-hidden>
        {faces.slice(0, 2).map((p, i) => <AvatarCircle key={i} avatar={p.avatar} name={p.name} size={28} emojiSize="13px" />)}
      </span>
    );
  }
  if (faces.length === 1) {
    return <span className="pm-nyt-ansigt" aria-hidden><AvatarCircle avatar={faces[0].avatar} name={faces[0].name} size={44} emojiSize="18px" /></span>;
  }
  const Icon = icon === 'kalender' ? CalendarPlus : Trophy;
  return <span className="pm-nyt-ikon" aria-hidden><Icon size={19} /></span>;
}

/** "Nyt på PadelMakker" på Hjem: kampe, resultater, turneringer, ligaer og nye spillere i ét hvidt kort. */
export function HomeNyt({ rows, onOpen }) {
  const [count, setCount] = useState(FIRST);
  if (rows.length === 0) return null;
  const shown = rows.slice(0, count);
  return (
    <section className="pm-home-section pm-tour-scroll-anchor" aria-labelledby="pm-home-nyt-title" data-tour="home-latest-activity">
      <div className="pm-home-section-head pm-home-section-head--ro">
        <h2 id="pm-home-nyt-title" className="pm-home-h">Nyt på PadelMakker</h2>
      </div>
      <div className="pm-nyt-kort">
        <ul>
          {shown.map((row, i) => {
            const line = nytLine(row);
            return (
              <li key={`${row.type}-${line.target?.id || i}-${row.created_at}`}>
                <button type="button" className="pm-nyt-linje" onClick={() => onOpen(line)}>
                  <NytIcon faces={line.faces} icon={line.icon} />
                  <span className="pm-nyt-tekst">
                    <span><b>{line.who}</b> {line.text}</span>
                    {line.sub ? <small>{line.sub}</small> : null}
                  </span>
                  <ChevronRight size={18} aria-hidden />
                </button>
              </li>
            );
          })}
        </ul>
        {rows.length > FIRST ? (
          <div className="pm-nyt-flere">
            {rows.length > shown.length ? <button type="button" onClick={() => setCount(shown.length + MORE)}>Vis flere</button> : null}
            {shown.length > FIRST ? <button type="button" onClick={() => setCount(FIRST)}>Vis færre</button> : null}
          </div>
        ) : null}
      </div>
    </section>
  );
}
