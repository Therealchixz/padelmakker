import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useDialogFocus } from '../lib/useDialogFocus';
import '../styles/vindue.css';

const EDGE = 12;
const GAP = 16;
const PADDING = 8;

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

/** Det sted på skærmen, trinnet peger på. Følger med, når siden ruller eller bliver hentet færdig. */
function useTargetRect(open, selector) {
  const [rect, setRect] = useState(null);
  useEffect(() => {
    if (!open || !selector) {
      setRect(null);
      return undefined;
    }
    let raf = 0;
    const update = () => {
      const r = document.querySelector(selector)?.getBoundingClientRect();
      const next = r?.height ? { left: r.left, top: r.top, width: r.width, height: r.height } : null;
      setRect((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
    };
    const schedule = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(update);
    };
    schedule();
    window.addEventListener('resize', schedule);
    window.addEventListener('scroll', schedule, true);
    const timer = window.setInterval(schedule, 400);
    return () => {
      cancelAnimationFrame(raf);
      window.clearInterval(timer);
      window.removeEventListener('resize', schedule);
      window.removeEventListener('scroll', schedule, true);
    };
  }, [open, selector]);
  return rect;
}

/** Kortet står lige under stedet, eller over, når der ikke er plads. Uden et sted: midt på skærmen. */
function cardPosition(rect, card) {
  if (!rect) return { left: (window.innerWidth - card.width) / 2, top: (window.innerHeight - card.height) / 2 };
  const below = rect.top + rect.height + GAP;
  const fitsBelow = below + card.height + EDGE <= window.innerHeight;
  return {
    left: clamp(rect.left + rect.width / 2 - card.width / 2, EDGE, window.innerWidth - card.width - EDGE),
    top: fitsBelow ? below : Math.max(EDGE, Math.min(rect.top - GAP, window.innerHeight - EDGE) - card.height),
  };
}

/**
 * Rundturen: peger på ét sted i appen ad gangen (trinnene står i tourSteps.js).
 *
 * @param {{
 *   open: boolean, steps: any[], stepIndex: number,
 *   onBack: () => void, onNext: () => void, onSkip: () => void, onFinish: () => void,
 * }} props
 */
export function GuidedTourOverlay({ open, steps, stepIndex, onBack, onNext, onSkip, onFinish }) {
  const step = steps[stepIndex] || null;
  const showing = Boolean(open && step);
  const rootRef = useRef(null);
  const cardRef = useRef(null);
  const [card, setCard] = useState({ width: 330, height: 170 });
  const rect = useTargetRect(showing, step?.selector);
  useDialogFocus(showing, rootRef, onSkip);

  useLayoutEffect(() => {
    const el = cardRef.current;
    if (el) setCard((prev) => (prev.width === el.offsetWidth && prev.height === el.offsetHeight ? prev : { width: el.offsetWidth, height: el.offsetHeight }));
  }, [showing, stepIndex]);

  if (!showing) return null;
  const isLast = stepIndex >= steps.length - 1;

  return createPortal(
    <div ref={rootRef} className="pm-guide-lag" role="dialog" aria-modal="true" aria-label={step.title}>
      {rect ? (
        <div
          aria-hidden
          className="pm-guide-hul"
          style={{ left: rect.left - PADDING, top: rect.top - PADDING, width: rect.width + PADDING * 2, height: rect.height + PADDING * 2 }}
        />
      ) : <div aria-hidden className="pm-guide-moerk" />}
      <div ref={cardRef} className="pm-guide" style={cardPosition(rect, card)} aria-live="polite">
        <div className="pm-guide-top">
          <h2>{step.title}</h2>
          <span>{stepIndex + 1} af {steps.length}</span>
        </div>
        <p>{step.description}</p>
        <div className="pm-guide-actions">
          <button type="button" className="pm-knap pm-knap--tekst pm-knap--lille" onClick={onSkip}>{step.next ? 'Nej tak' : 'Luk'}</button>
          {stepIndex > 0 ? (
            <button type="button" className="pm-knap pm-knap--kant pm-knap--lille" onClick={onBack}>Tilbage</button>
          ) : null}
          <button type="button" className="pm-knap pm-knap--lille" onClick={isLast ? onFinish : onNext}>{step.next || (isLast ? 'Færdig' : 'Næste')}</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
