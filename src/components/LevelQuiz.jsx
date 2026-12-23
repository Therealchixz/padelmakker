import { useState } from 'react';
import { formatPlaytomicLevel } from '../lib/padelLevelUtils';
import { LEVEL_QUIZ, suggestLevelFromQuiz } from '../lib/levelQuiz.js';
import '../styles/vindue.css';

/**
 * "Ikke sikker? Svar på 4 hurtige spørgsmål" under niveau-kortene ved
 * oprettelse. Viser ét spørgsmål ad gangen og til sidst et forslag.
 */
export function LevelQuiz({ onUse, onManual, onClose }) {
  const [answers, setAnswers] = useState({});
  const [index, setIndex] = useState(0);
  const suggestion = suggestLevelFromQuiz(answers);
  const done = index >= LEVEL_QUIZ.length;
  const q = LEVEL_QUIZ[Math.min(index, LEVEL_QUIZ.length - 1)];

  const choose = (i) => {
    setAnswers((a) => ({ ...a, [q.id]: i }));
    setIndex((n) => n + 1);
  };

  return (
    <div className="pm-spoerg pm-quiz" role="group" aria-label="Find dit niveau">
      <div className="pm-quiz-top">
        <span>{done ? 'Dit forslag' : `Spørgsmål ${index + 1} af ${LEVEL_QUIZ.length}`}</span>
        <button type="button" className="pm-knap pm-knap--tekst pm-knap--lille" onClick={onClose}>Luk</button>
      </div>
      <div className="pm-quiz-streger" aria-hidden>
        {LEVEL_QUIZ.map((question, i) => <i key={question.id} className={i < index || done ? 'er-faerdig' : i === index ? 'er-her' : undefined} />)}
      </div>

      {!done ? (
        <>
          <h3>{q.question}</h3>
          <div className="pm-vindue-choices">
            {q.options.map((label, i) => (
              <button key={label} type="button" className="pm-vindue-choice" onClick={() => choose(i)} aria-pressed={answers[q.id] === i}>
                <span><b>{label}</b></span>
              </button>
            ))}
          </div>
          {index > 0 ? (
            <button type="button" className="pm-knap pm-knap--tekst pm-knap--lille" onClick={() => setIndex((n) => n - 1)}>Forrige spørgsmål</button>
          ) : null}
        </>
      ) : (
        <>
          <div className="pm-quiz-svar">
            <span>Vores bud på dit niveau</span>
            <b>ca. {formatPlaytomicLevel(suggestion)}</b>
            <p>Det er kun et forslag, og vi runder lidt ned, for de fleste gætter for højt. Ved du, hvad du spiller på, så skriv det selv.</p>
          </div>
          <div className="pm-vindue-actions">
            <button type="button" className="pm-knap" onClick={() => onUse(suggestion)}>Brug {formatPlaytomicLevel(suggestion)}</button>
            {onManual ? (
              <button type="button" className="pm-knap pm-knap--kant" onClick={onManual}>Jeg kender mit niveau – skriv det selv</button>
            ) : null}
            <button type="button" className="pm-knap pm-knap--tekst" onClick={() => { setAnswers({}); setIndex(0); }}>Svar igen</button>
          </div>
        </>
      )}
    </div>
  );
}
