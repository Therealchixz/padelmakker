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
 * @param {{ start?: number, editing?: boolean }} [begin] hvor man begynder, når man var i gang (opret profil)
 */
export function useOpretTrin(total, { start = 1, editing: ret = false } = {}) {
  const [at, setAt] = useState({ step: start, editing: ret, back: false });
  useStepsOnBack(at.editing ? total + 1 : at.step, (to) => {
    setAt({ step: Math.min(to, total), editing: false, back: true });
  });
  const next = useCallback(() => setAt((c) => ({
    step: c.editing ? total : Math.min(total, c.step + 1),
    editing: false,
    back: c.editing,
  })), [total]);
  const edit = useCallback((step) => setAt({ step, editing: true, back: true }), []);
  const goTo = useCallback((step) => setAt((c) => ({ step, editing: false, back: step < c.step })), []);
  return { ...at, total, next, edit, goTo };
}

/**
 * Den mørke top: tilbage, trin-streger og spørgsmålet.
 *
 * @param {{ back: import('react').ReactNode, step: number, total: number, count?: string, title: string, sub?: import('react').ReactNode, headingRef?: import('react').Ref<HTMLHeadingElement> }} props
 *   count: teksten efter stregerne, når det ikke er "2 af 5".
 */
export function TrinTop({ back, step, total, count = `${step} af ${total}`, title, sub = null, headingRef = undefined }) {
  return (
    <header className="pm-trin-top">
      <div className="pm-trin-bar">
        {back}
        <span className="pm-trin-steps" role="img" aria-label={`Trin ${step} af ${total}`}>
          {Array.from({ length: total }, (_, i) => <span key={i} data-done={i < step ? 'true' : 'false'} />)}
        </span>
        <span className="pm-trin-count" aria-hidden>{count}</span>
      </div>
      <h1 ref={headingRef} tabIndex={-1}>{title}</h1>
      {sub ? <p aria-live="polite">{sub}</p> : null}
    </header>
  );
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
 *   error?: import('react').ReactNode,
 *   onClose?: () => void,
 *   scrollOnError?: boolean,
 *   children: import('react').ReactNode,
 * }} props
 *   name: hvad der oprettes ("Opret kamp"), til skærmlæsere. finish: knappens tekst på sidste trin.
 *   busy: knappens tekst, mens der ventes. error: hvad der mangler, før man kan komme videre.
 *   onClose: hvad krydset på det første trin gør. scrollOnError: siden finder selv hen til feltet, når den er falsk.
 */
export function OpretTrin({ name, trin, title, sub, finish, onNext, busy = '', error = '', onClose = undefined, scrollOnError = true, children }) {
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
    if (error && scrollOnError) window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [error, scrollOnError]);

  // Når tastaturet kommer op på Android, bliver skærmen lavere, og feltet, man skriver i, kan ende
  // bag den faste knap. Telefonen kender ikke knappen, så feltet rulles selv frem.
  const sectionRef = useRef(null);
  useEffect(() => {
    let timer = 0;
    const showField = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        const field = document.activeElement;
        const foot = sectionRef.current?.querySelector('.pm-trin-foot');
        if (!foot || !field?.matches('input, textarea') || !sectionRef.current.contains(field)) return;
        if (field.getBoundingClientRect().bottom > foot.getBoundingClientRect().top) field.scrollIntoView({ block: 'center' });
      }, 120);
    };
    window.addEventListener('resize', showField);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('resize', showField);
    };
  }, []);

  const first = step === 1 && !editing;
  const label = editing ? 'Færdig' : step < total ? 'Næste' : finish;

  return (
    <section ref={sectionRef} className="pm-trin" aria-label={name}>
      <TrinTop
        back={(
          <BackButton
            onBack={first ? onClose : undefined}
            fallback="/dashboard/kampe"
            label={first ? 'Luk' : 'Tilbage'}
            className="pm-trin-back"
            icon={first ? <X size={20} aria-hidden /> : <ChevronLeft size={20} aria-hidden />}
          />
        )}
        step={step}
        total={total}
        title={title}
        sub={sub}
        headingRef={headingRef}
      />
      <div key={step} className="pm-trin-body" data-back={back ? 'true' : 'false'}>{children}</div>
      <footer className="pm-trin-foot">
        {error ? <p role="alert">{error}</p> : null}
        <button type="button" className="pm-trin-next" onClick={onNext} disabled={Boolean(busy)}>{busy || label}</button>
      </footer>
    </section>
  );
}
