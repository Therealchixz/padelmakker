import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ChevronLeft, X } from 'lucide-react';
import { BackButton } from '../BackButton';
import { useStepsOnBack } from '../../lib/useCloseOnBack';
import '../../styles/opret-trin.css';

/**
 * Trinnene i en opret-formular (forslag B, ejeren 23. dec. 2026: ét spørgsmål ad gangen).
 *
 * "Ret" på det sidste trin åbner et tidligere trin oven på overblikket. Både "Færdig" og tilbage
 * fører derfor til overblikket igen, så man ikke skal igennem de andre trin en gang til.
 *
 * @param {number} total
 */
export function useOpretTrin(total) {
  const [at, setAt] = useState({ step: 1, editing: false, back: false });
  useStepsOnBack(at.editing ? total + 1 : at.step, (to) => {
    setAt({ step: Math.min(to, total), editing: false, back: true });
  });
  const next = useCallback(() => setAt((c) => ({
    step: c.editing ? total : Math.min(total, c.step + 1),
    editing: false,
    back: c.editing,
  })), [total]);
  const edit = useCallback((step) => setAt({ step, editing: true, back: true }), []);
  return { ...at, total, next, edit };
}

/**
 * Rammen om hvert trin: spørgsmålet i toppen, indholdet i midten og én lime knap, der altid kan ses.
 *
 * @param {{
 *   name: string,
 *   trin: ReturnType<typeof useOpretTrin>,
 *   title: string,
 *   sub: string,
 *   finish: string,
 *   onNext: () => void,
 *   busy?: string,
 *   error?: string,
 *   children: import('react').ReactNode,
 * }} props
 *   name: hvad der oprettes ("Opret kamp"), til skærmlæsere. finish: knappens tekst på sidste trin.
 *   busy: knappens tekst, mens der ventes. error: hvad der mangler, før man kan komme videre.
 */
export function OpretTrin({ name, trin, title, sub, finish, onNext, busy = '', error = '', children }) {
  const { step, total, editing, back } = trin;
  const headingRef = useRef(null);
  const shownStep = useRef(step);

  useLayoutEffect(() => {
    window.scrollTo(0, 0);
  }, [step]);

  // Skærmlæsere hører det nye spørgsmål. Ikke når formularen åbner: dér læses hele siden op.
  useEffect(() => {
    if (shownStep.current === step) return;
    shownStep.current = step;
    headingRef.current?.focus({ preventScroll: true });
  }, [step]);

  // Det, der mangler, står altid øverst på trinnet.
  useEffect(() => {
    if (error) window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [error]);

  const first = step === 1 && !editing;
  const label = editing ? 'Færdig' : step < total ? 'Næste' : finish;

  return (
    <section className="pm-trin" aria-label={name}>
      <header className="pm-trin-top">
        <div className="pm-trin-bar">
          <BackButton
            fallback="/dashboard/kampe"
            label={first ? 'Luk' : 'Tilbage'}
            className="pm-trin-back"
            icon={first ? <X size={20} aria-hidden /> : <ChevronLeft size={20} aria-hidden />}
          />
          <span className="pm-trin-steps" role="img" aria-label={`Trin ${step} af ${total}`}>
            {Array.from({ length: total }, (_, i) => <span key={i} data-done={i < step ? 'true' : 'false'} />)}
          </span>
          <span className="pm-trin-count" aria-hidden>{step} af {total}</span>
        </div>
        <h1 ref={headingRef} tabIndex={-1}>{title}</h1>
        <p aria-live="polite">{sub}</p>
      </header>
      <div key={step} className="pm-trin-body" data-back={back ? 'true' : 'false'}>{children}</div>
      <footer className="pm-trin-foot">
        {error ? <p role="alert">{error}</p> : null}
        <button type="button" className="pm-trin-next" onClick={onNext} disabled={Boolean(busy)}>{busy || label}</button>
      </footer>
    </section>
  );
}
