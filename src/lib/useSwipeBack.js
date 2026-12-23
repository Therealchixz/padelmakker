import { useEffect, useRef } from 'react';
import { backStack } from './backStack';
import { canSwipeFrom, swipeGoesBack, swipeIntent, SWIPE_EDGE_PX, SWIPE_TRIGGER_PX } from './swipeBack';

const LAYER = '[role="dialog"], [role="alertdialog"]';
const SETTLE_MS = 220;

/** Cirklen med pilen, der følger fingeren ind fra venstre. */
function createBubble(y) {
  const el = document.createElement('div');
  el.className = 'pm-swipe-back';
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg>';
  el.style.top = `${Math.round(y)}px`;
  document.body.appendChild(el);
  return el;
}

/**
 * Et træk mod højre gør det samme som sidens tilbage-pil. Virker, så længe pilen er på skærmbilledet
 * (også rullet ud af syne), og ikke når et vindue eller ark ligger ovenpå: dem trækker man ned.
 *
 * Ligger siden oven på den forrige (en samtale på telefonen), følger den fingeren. Ellers kommer
 * der en cirkel med en pil ind fra siden, som bliver blå, når man kan slippe.
 *
 * @param {{ current: HTMLElement | null }} buttonRef sidens tilbage-pil
 * @param {() => void} onBack
 */
export function useSwipeBack(buttonRef, onBack) {
  const onBackRef = useRef(onBack);
  useEffect(() => {
    onBackRef.current = onBack;
  });

  useEffect(() => {
    /** @type {null | { x: number, y: number, lastX: number, lastT: number, speed: number, swiping: boolean, bubble: HTMLElement | null, page: HTMLElement | null }} */
    let drag = null;

    const drop = () => {
      const { bubble, page } = drag || {};
      drag = null;
      if (bubble) {
        bubble.classList.add('is-leaving');
        window.setTimeout(() => bubble.remove(), SETTLE_MS);
      }
      if (page) {
        page.classList.add('is-settling');
        page.style.transform = '';
        window.setTimeout(() => page.classList.remove('is-settling', 'is-dragging'), SETTLE_MS);
      }
    };

    const onStart = (e) => {
      if (drag) drop();
      const button = buttonRef.current;
      const touch = e.touches[0];
      if (e.touches.length !== 1 || touch.clientX < SWIPE_EDGE_PX) return;
      if (!button || button.getClientRects().length === 0 || backStack().hasWindow()) return;
      const layer = button.closest(LAYER);
      const target = e.target instanceof Element ? e.target : null;
      if (!target || target.closest(LAYER) !== layer || !canSwipeFrom(target, layer)) return;
      drag = {
        x: touch.clientX,
        y: touch.clientY,
        lastX: touch.clientX,
        lastT: e.timeStamp,
        speed: 0,
        swiping: false,
        bubble: null,
        page: layer instanceof HTMLElement && layer.hasAttribute('data-swipe-page') ? layer : null,
      };
    };

    const onMove = (e) => {
      if (!drag) return;
      const touch = e.touches[0];
      const dx = touch.clientX - drag.x;
      if (!drag.swiping) {
        const intent = e.defaultPrevented || e.touches.length !== 1 ? 'no' : swipeIntent(dx, touch.clientY - drag.y);
        if (intent === 'wait') return;
        if (intent === 'no') { drag = null; return; }
        drag.swiping = true;
        if (drag.page) drag.page.classList.add('is-dragging');
        else drag.bubble = createBubble(drag.y);
      }
      if (e.cancelable) e.preventDefault();
      const ms = Math.max(1, e.timeStamp - drag.lastT);
      drag.speed = drag.speed * 0.4 + ((touch.clientX - drag.lastX) / ms) * 0.6;
      drag.lastX = touch.clientX;
      drag.lastT = e.timeStamp;
      const shown = Math.max(0, dx);
      if (drag.page) {
        drag.page.style.transform = `translate3d(${shown}px, 0, 0)`;
      } else {
        const p = Math.min(1, shown / SWIPE_TRIGGER_PX);
        drag.bubble.style.setProperty('--p', p.toFixed(3));
        drag.bubble.classList.toggle('is-ready', p >= 1);
      }
    };

    const onEnd = (e) => {
      if (!drag) return;
      const { swiping, page, bubble, x, lastX, lastT } = drag;
      if (!swiping) { drag = null; return; }
      // Holder man fingeren stille før slippet, er det ikke et svirp.
      const speed = e.timeStamp - lastT > 100 ? 0 : drag.speed;
      const trigger = page ? page.offsetWidth * 0.33 : SWIPE_TRIGGER_PX;
      if (!swipeGoesBack({ dx: lastX - x, speed, trigger })) { drop(); return; }
      drag = null;
      if (bubble) {
        bubble.classList.add('is-ready', 'is-going');
        window.setTimeout(() => bubble.remove(), SETTLE_MS);
      }
      // Samtalen bliver, hvor fingeren slap den; derfra glider den selv ud.
      onBackRef.current?.();
    };

    const onCancel = () => { if (drag) drop(); };

    document.addEventListener('touchstart', onStart, { passive: true });
    document.addEventListener('touchmove', onMove, { passive: false });
    document.addEventListener('touchend', onEnd);
    document.addEventListener('touchcancel', onCancel);
    return () => {
      document.removeEventListener('touchstart', onStart);
      document.removeEventListener('touchmove', onMove);
      document.removeEventListener('touchend', onEnd);
      document.removeEventListener('touchcancel', onCancel);
      if (drag) drop();
    };
  }, [buttonRef]);
}
