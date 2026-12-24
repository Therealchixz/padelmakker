import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { backStack } from './backStack';
import { useConfirm } from './ConfirmDialogProvider';

/**
 * Telefonens tilbage (Android-knappen, swipe i iOS-appen, browserens pil) lukker et vindue,
 * et ark eller et trin i stedet for at forlade siden under det. Se backStack.js.
 *
 * Er `onClose` tom, mens vinduet gemmer noget, bliver det stående.
 *
 * @param {boolean} open
 * @param {(() => void) | undefined} onClose
 * @param {'window' | 'page' | 'guard'} [kind] vindue/ark oven på siden, eller noget, der fylder
 *   hele skærmen som en side (dér virker et træk med fingeren også)
 */
export function useCloseOnBack(open, onClose, kind = 'window') {
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });
  useEffect(() => {
    if (!open) return undefined;
    return backStack().add({ kind, close: () => onCloseRef.current?.() });
  }, [open, kind]);
}

/**
 * En formular i flere trin: tilbage går ét trin tilbage, ikke helt ud af formularen.
 *
 * @param {number} step
 * @param {(step: number) => void} goTo
 * @param {number} [first] nummeret på det første trin
 */
export function useStepsOnBack(step, goTo, first = 1) {
  const goToRef = useRef(goTo);
  const releases = useRef([]);
  useEffect(() => {
    goToRef.current = goTo;
  });
  // Før skærmen tegnes: kan man se det nye trin, skal tilbage også kende det.
  useLayoutEffect(() => {
    const open = releases.current;
    while (open.length < step - first) {
      const target = first + open.length;
      open.push(backStack().add({ kind: 'page', close: () => goToRef.current(target) }));
    }
    while (open.length > Math.max(0, step - first)) open.pop()();
  }, [step, first]);
  useEffect(() => () => {
    releases.current.forEach((release) => release());
    releases.current = [];
  }, []);
}

/**
 * Går til den forrige side: samme sted, som telefonens tilbage fører hen. Er siden åbnet
 * direkte (et link), går den til `fallback`. Er der et vindue eller et trin åbent, lukker det.
 *
 * Før åbnede tilbage-pilene listen som en ny side. Så førte telefonens tilbage bagefter ind på
 * den kamp, man lige var gået ud af.
 *
 * `leavePage: true`: siden er færdig (gemt, afmeldt, slettet), så forlad den, når de vinduer, der
 * er ved at lukke, er væk. `outside: true`: siden er en af de offentlige (FAQ, Om …).
 */
export function useGoBack() {
  const navigate = useNavigate();
  return useCallback((fallback = '/dashboard/hjem', { leavePage = false, outside = false } = {}) => {
    const stack = backStack();
    const go = () => {
      const steps = stack.stepsToPreviousPage({ outside });
      if (steps > 0) {
        stack.startMoving();
        navigate(-steps);
      } else {
        navigate(fallback, { replace: true, state: { keepScroll: true } });
      }
    };
    if (leavePage) stack.whenSettled(go);
    else if (!stack.isMoving() && !stack.closeTop()) go();
  }, [navigate]);
}

/** En formular er sendt: glem dens trin, og kør `go` (skift side), når de er ude af historikken. */
export function leaveForm(go) {
  backStack().dropPages();
  backStack().whenSettled(go);
}

const CHOICE = '[aria-pressed], [aria-checked], [role="option"], .pm-trin-round';

/**
 * Har man udfyldt noget, spørger tilbage og menuen først, så det ikke går tabt ved et uheld.
 * Formularens egen "Annullér" spørger ikke.
 *
 * @param {() => void} leave går ud af formularen
 * @param {{ on?: boolean, dirty?: boolean }} [options] on: formularen er åben. dirty: formularen ved
 *   selv, om noget er ændret. Udelades den, regnes alt, hvad man skriver eller vælger inde i
 *   `guardProps`, med.
 * @returns {{ guardProps: object, leaveNow: (go?: () => void) => void }}
 */
export function useLeaveGuard(leave, { on = true, dirty = undefined } = {}) {
  const ask = useConfirm();
  const [touched, setTouched] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const active = on && (dirty ?? touched);
  const askingRef = useRef(false);
  const latest = useRef({ ask, leave });
  useEffect(() => {
    latest.current = { ask, leave };
  });

  const leaveNow = useCallback((go) => {
    setLeaving(true);
    setTouched(false);
    leaveForm(() => (go || latest.current.leave)?.());
  }, []);

  useEffect(() => {
    if (!active) setLeaving(false);
    if (!on) setTouched(false);
  }, [active, on]);

  useEffect(() => {
    if (!active || leaving) return undefined;
    const askThen = async (title, confirmLabel, go) => {
      if (askingRef.current) return;
      askingRef.current = true;
      const ok = await latest.current.ask({
        title,
        description: 'Det, du har udfyldt, bliver ikke gemt.',
        confirmLabel,
        cancelLabel: 'Bliv her',
        danger: true,
      });
      askingRef.current = false;
      if (ok) leaveNow(go);
    };
    return backStack().add({
      kind: 'guard',
      close: () => askThen('Vil du gå tilbage?', 'Ja, gå tilbage'),
      leaveTo: (go) => askThen('Vil du forlade siden?', 'Ja, forlad siden', go),
    });
  }, [active, leaving, leaveNow]);

  // Ikke i "capture": så gengives formularen, før feltet selv har set tegnet, og React sætter feltet
  // tilbage til det gamle. Det første bogstav forsvandt.
  const guardProps = {
    onInput: () => setTouched(true),
    onClick: (e) => {
      if (e.target instanceof Element && e.target.closest(CHOICE)) setTouched(true);
    },
  };
  return { guardProps, leaveNow };
}

/** Står vi lige nu på et skridt, som et åbent vindue har lagt i historikken? */
export function isOnOverlayHistoryEntry() {
  return typeof window !== 'undefined' && backStack().isOnLayerEntry();
}
