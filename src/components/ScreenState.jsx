/**
 * De tre ting, en skærm kan sige i stedet for sit indhold, ens i hele appen (ejeren
 * 22. dec. 2026: "ting i appen som skal gøres universelt"):
 *
 * - EmptyState: der er ikke noget endnu, og hvad man kan gøre nu.
 * - ErrorState: det kunne ikke hentes. Altid med "Prøv igen", og aldrig med teknisk tekst.
 *   Var det nettet, der var væk, prøver den selv igen, så snart det er tilbage.
 * - HelpBox: "Sådan fungerer …", foldet sammen, så indholdet kommer først.
 *
 * Mens der hentes, bruges ScreenSkeleton/SkeletonRows eller KampeListSkeleton.
 */
import { useEffect, useId, useRef, useState } from 'react';
import { ChevronDown, CloudOff } from 'lucide-react';
import '../styles/screen-state.css';

/** @typedef {{ label: string, onClick: () => void }} StateAction */

/**
 * `primary` er skærmens hovedhandling og er derfor lime. Står overskriften allerede over
 * kortet, udelades `title`.
 *
 * @param {{ title?: string, copy: import('react').ReactNode, primary?: StateAction | null, secondary?: StateAction | null }} props
 */
export function EmptyState({ title = '', copy, primary = null, secondary = null }) {
  return (
    <div className="pm-state">
      {title ? <h3>{title}</h3> : null}
      <p>{copy}</p>
      {primary ? <button type="button" className="pm-state-main" onClick={primary.onClick}>{primary.label}</button> : null}
      {secondary ? <button type="button" className="pm-state-more" onClick={secondary.onClick}>{secondary.label}</button> : null}
    </div>
  );
}

/**
 * @param {{ title: string, copy?: string, onRetry?: (() => void) | null, secondary?: StateAction | null }} props
 */
export function ErrorState({ title, copy = 'Tjek din forbindelse, og prøv igen.', onRetry = null, secondary = null }) {
  const retryRef = useRef(onRetry);
  useEffect(() => {
    retryRef.current = onRetry;
  });
  useEffect(() => {
    const retry = () => retryRef.current?.();
    window.addEventListener('online', retry);
    return () => window.removeEventListener('online', retry);
  }, []);
  return (
    <div className="pm-state pm-state--error" role="alert">
      <h3><CloudOff size={20} strokeWidth={2.25} aria-hidden />{title}</h3>
      <p>{copy}</p>
      {onRetry ? <button type="button" className="pm-state-retry" onClick={() => onRetry()}>Prøv igen</button> : null}
      {secondary ? <button type="button" className="pm-state-more" onClick={secondary.onClick}>{secondary.label}</button> : null}
    </div>
  );
}

/**
 * @param {{ title: string, steps?: import('react').ReactNode[], children?: import('react').ReactNode }} props
 *   steps: korte trin med tal foran. children: fri tekst i stedet for trin.
 */
export function HelpBox({ title, steps = [], children = null }) {
  const [open, setOpen] = useState(false);
  const bodyId = useId();
  return (
    <div className="pm-help">
      <button type="button" className="pm-help-toggle" aria-expanded={open} aria-controls={bodyId} onClick={() => setOpen((v) => !v)}>
        <span>{title}</span>
        <ChevronDown size={18} strokeWidth={2.25} aria-hidden />
      </button>
      <div id={bodyId} className="pm-help-body" hidden={!open}>
        {steps.length > 0 ? (
          <ol>
            {steps.map((step, i) => <li key={i}><b aria-hidden>{i + 1}</b><span>{step}</span></li>)}
          </ol>
        ) : null}
        {children}
      </div>
    </div>
  );
}
