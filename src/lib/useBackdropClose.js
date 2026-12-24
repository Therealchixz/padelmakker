import { useEffect, useRef } from 'react';

/**
 * Så længe er bagtæppet i ro, efter at et vindue er åbnet. Trykker man to gange hurtigt på fx
 * "Tilmeld mig", lander det andet tryk oven på det vindue, det første åbnede. Før lukkede det
 * vinduet igen, så det så ud, som om knappen ikke virkede.
 */
export const DOUBLE_TAP_MS = 350;

/** @param {number} openedAt @param {number} now */
export function isSecondTap(openedAt, now) {
  return now - openedAt < DOUBLE_TAP_MS;
}

/**
 * Et tryk uden for vinduet lukker det, men ikke det andet tryk i et dobbelttryk.
 * @param {boolean} open
 * @param {(() => void) | undefined} onClose
 */
export function useBackdropClose(open, onClose) {
  const openedAt = useRef(0);
  useEffect(() => {
    if (open) openedAt.current = performance.now();
  }, [open]);
  return (event) => {
    if (event.target !== event.currentTarget || isSecondTap(openedAt.current, performance.now())) return;
    onClose?.();
  };
}
