import { useLayoutEffect, useRef } from 'react';
import { dragStartsAt, pathDuration, rubberBand, scrollsInside, sheetCloses, sheetIntent, springPath } from './sheetDrag';
import { dimStatusBar } from './themeColor';

const LESS_MOTION = '(prefers-reduced-motion: reduce)';
const FADE_MS = 140;
/** Skyggen over arket skal også ud af skærmen. */
const SHADOW_PX = 40;
/** Så langt giver arket efter opad, og så langt nedad, når det ikke må lukkes lige nu. */
const GIVE_UP_PX = 40;
const GIVE_DOWN_PX = 120;
/** Lukkede siden ikke arket alligevel, kommer det op igen. */
const COME_BACK_MS = 150;
/** Skydere har selv brug for fingeren. */
const TAKEN = 'input[type="range"], [data-no-sheet-drag]';

/**
 * Bevægelsen i et ark fra bunden, som i telefonens egne apps: det glider op, følger fingeren, når
 * man trækker det ned, og glider ud igen, uanset hvordan det bliver lukket (træk, "Luk", et tryk
 * udenfor, et valg eller telefonens tilbage). Man kan trække alle steder på arket. Er der en liste,
 * der er rullet ned, ruller den først op.
 *
 * Arket skal ligge på siden, når `open` er sand, og være væk, når den er falsk. Toppen (stregen og
 * overskriften) mærkes med `data-sheet-top`.
 *
 * Er `onClose` tom, mens arket gemmer noget, giver det kun lidt efter. `asks`: `onClose` spørger
 * først ("Vil du lukke uden at gemme?"), så arket går på plads igen bag spørgsmålet.
 *
 * @param {boolean} open
 * @param {(() => void) | undefined} onClose
 * @param {{ asks?: boolean, id?: string | number }} [options] id: hvad arket viser. Skifter det, er
 *   det et nyt ark.
 */
export function useSheet(open, onClose, { asks = false, id = '' } = {}) {
  /** @type {import('react').MutableRefObject<HTMLDivElement | null>} */
  const sheetRef = useRef(null);
  /** @type {import('react').MutableRefObject<any>} */
  const backdropRef = useRef(null);
  const latest = useRef({ onClose, asks });
  useLayoutEffect(() => {
    latest.current = { onClose, asks };
  });

  useLayoutEffect(() => {
    if (!open || !sheetRef.current) return undefined;
    return moveSheet(sheetRef.current, backdropRef.current, () => latest.current);
  }, [open, id]);

  return { sheetRef, backdropRef };
}

/** Sætter arket i bevægelse og giver oprydningen, der lader det glide ud. */
function moveSheet(sheet, backdrop, latest) {
  const less = Boolean(window.matchMedia?.(LESS_MOTION).matches);
  const home = sheet.parentNode;
  const undim = dimStatusBar();
  /** Hvor langt hver liste er rullet: det glemmer browseren, når arket tages af siden. */
  const scrolled = new Map();
  let y = 0;
  /** @type {null | { path: number[], animations: Animation[] }} */
  let glide = null;
  /** @type {null | { x: number, y: number, from: number, top: boolean, target: Element, on: boolean, lastY: number, lastT: number, speed: number }} */
  let drag = null;
  let gone = false;
  let timer = 0;

  const height = () => sheet.offsetHeight || 1;
  const shade = (at) => String(Math.min(1, Math.max(0, 1 - at / height())));

  const place = (at) => {
    y = at;
    sheet.style.transform = at ? `translate3d(0, ${at}px, 0)` : '';
    if (backdrop) backdrop.style.opacity = at > 0 ? shade(at) : '';
  };

  /** Hvor arket er lige nu, også midt i en bevægelse. */
  const whereNow = () => {
    if (!glide) return y;
    const at = Number(glide.animations[0].currentTime) || 0;
    const { path } = glide;
    return path[Math.min(path.length - 1, Math.round((at / pathDuration(path)) * (path.length - 1)))];
  };

  /** Stop bevægelsen dér, hvor arket er, så fingeren kan tage over. */
  const hold = () => {
    if (!glide) return;
    const at = whereNow();
    glide.animations.forEach((a) => a.cancel());
    glide = null;
    place(at);
  };

  const glideTo = (to, { speed = 0, response = 350, near = 0.5, then = undefined } = {}) => {
    hold();
    const path = springPath(y, to, { speed, response, near });
    const timing = { duration: pathDuration(path), easing: 'linear' };
    const animations = [sheet.animate(path.map((at) => ({ transform: `translate3d(0, ${at}px, 0)` })), timing)];
    if (backdrop) animations.push(backdrop.animate(path.map((at) => ({ opacity: shade(at) })), timing));
    const mine = { path, animations };
    glide = mine;
    place(to);
    animations[0].onfinish = () => {
      if (glide !== mine) return;
      glide = null;
      then?.();
    };
  };

  const fade = (from, to, then) => {
    const timing = { duration: FADE_MS, easing: 'ease-out', fill: /** @type {const} */ ('forwards') };
    const animations = [sheet, backdrop].filter(Boolean).map((el) => el.animate({ opacity: [from, to] }, timing));
    animations[0].onfinish = () => {
      if (to === 1) animations.forEach((a) => a.cancel());
      then?.();
    };
  };

  const slideOut = (speed, then) => {
    if (less) fade(1, 0, then);
    else glideTo(height() + SHADOW_PX, { speed, response: 300, near: 6, then });
  };

  const letGo = (speed) => {
    drag = null;
    const { onClose, asks } = latest();
    if (!onClose || !sheetCloses({ dy: y, height: height(), speed })) {
      glideTo(0, { speed });
      return;
    }
    if (asks) {
      glideTo(0, { speed });
      onClose();
      return;
    }
    slideOut(speed, () => {
      gone = true;
      drag = null;
      onClose();
      timer = window.setTimeout(() => {
        gone = false;
        if (less) fade(0, 1);
        glideTo(0);
      }, COME_BACK_MS);
    });
  };

  const begin = (target, x, clientY, t) => {
    drag = null;
    if (gone || !(target instanceof Element) || target.closest(TAKEN)) return;
    const top = Boolean(target.closest('[data-sheet-top]'));
    drag = { x, y: clientY, from: 0, top, target, on: false, lastY: clientY, lastT: t, speed: 0 };
  };

  /** Sand, når bevægelsen er arkets, og browseren ikke selv må rulle. */
  const move = (x, clientY, t) => {
    if (!drag) return false;
    if (!drag.on) {
      const dx = x - drag.x;
      const dy = clientY - drag.y;
      const mine = Math.abs(dy) > Math.abs(dx) && (drag.top || !scrollsInside(drag.target, sheet, dy));
      const intent = sheetIntent(dx, dy, drag.top);
      if (intent === 'wait') return mine;
      if (intent === 'no' || !mine) {
        drag = null;
        return false;
      }
      hold();
      drag.on = true;
      // Arket følger fra det punkt, hvor trækket tæller, så et hurtigt svirp ikke mister sin start.
      drag.from = drag.y + Math.sign(dy) * dragStartsAt(drag.top) - y;
    }
    drag.speed = drag.speed * 0.4 + ((clientY - drag.lastY) / Math.max(1, t - drag.lastT)) * 0.6;
    drag.lastY = clientY;
    drag.lastT = t;
    const pulled = clientY - drag.from;
    if (pulled < 0) place(rubberBand(pulled, GIVE_UP_PX));
    else place(latest().onClose ? pulled : rubberBand(pulled, GIVE_DOWN_PX));
    return true;
  };

  const end = (t) => {
    if (!drag) return;
    const { on, speed, lastT } = drag;
    drag = null;
    // Holder man fingeren stille før slippet, er det ikke et svirp.
    if (on) letGo(t - lastT > 100 ? 0 : speed);
  };

  const onTouchStart = (e) => {
    if (e.touches.length === 1) begin(e.target, e.touches[0].clientX, e.touches[0].clientY, e.timeStamp);
    else end(e.timeStamp);
  };
  const onTouchMove = (e) => {
    // En anden har taget trækket (fx "Slet" på en række), eller browseren ruller allerede listen.
    // I toppen er der intet at rulle, heller ikke mens listen stadig glider efter et svirp.
    if (drag && !drag.on && (e.defaultPrevented || (!e.cancelable && !drag.top))) drag = null;
    if (move(e.touches[0].clientX, e.touches[0].clientY, e.timeStamp) && e.cancelable) e.preventDefault();
  };
  const onTouchEnd = (e) => end(e.timeStamp);
  const onTouchCancel = () => {
    const wasOn = drag?.on;
    drag = null;
    if (wasOn) glideTo(0);
  };

  // Med en mus trækker man i toppen; ellers kunne man ikke markere tekst i arket.
  const onMouseMove = (e) => { if (move(e.clientX, e.clientY, e.timeStamp)) e.preventDefault(); };
  const onMouseUp = (e) => {
    window.removeEventListener('pointermove', onMouseMove);
    window.removeEventListener('pointerup', onMouseUp);
    end(e.timeStamp);
  };
  const onPointerDown = (e) => {
    if (e.pointerType !== 'mouse' || e.button !== 0 || !(e.target instanceof Element)) return;
    if (!e.target.closest('[data-sheet-top]') || e.target.closest('button, a, input')) return;
    begin(e.target, e.clientX, e.clientY, e.timeStamp);
    window.addEventListener('pointermove', onMouseMove);
    window.addEventListener('pointerup', onMouseUp);
  };

  const onScroll = (e) => { if (e.target instanceof Element) scrolled.set(e.target, e.target.scrollTop); };
  // Siden bag arket ruller ikke med, når man trækker i det mørke.
  const holdPage = (e) => { if (e.cancelable) e.preventDefault(); };

  sheet.addEventListener('touchstart', onTouchStart, { passive: true });
  sheet.addEventListener('touchmove', onTouchMove, { passive: false });
  sheet.addEventListener('touchend', onTouchEnd);
  sheet.addEventListener('touchcancel', onTouchCancel);
  sheet.addEventListener('pointerdown', onPointerDown);
  sheet.addEventListener('scroll', onScroll, { capture: true, passive: true });
  backdrop?.addEventListener('touchmove', holdPage, { passive: false });

  if (less) {
    fade(0, 1);
  } else {
    place(height() + SHADOW_PX);
    glideTo(0);
  }

  return () => {
    drag = null;
    window.clearTimeout(timer);
    sheet.removeEventListener('touchstart', onTouchStart);
    sheet.removeEventListener('touchmove', onTouchMove);
    sheet.removeEventListener('touchend', onTouchEnd);
    sheet.removeEventListener('touchcancel', onTouchCancel);
    sheet.removeEventListener('pointerdown', onPointerDown);
    sheet.removeEventListener('scroll', onScroll, { capture: true });
    backdrop?.removeEventListener('touchmove', holdPage);
    window.removeEventListener('pointermove', onMouseMove);
    window.removeEventListener('pointerup', onMouseUp);
    undim();
    const at = whereNow();
    glide?.animations.forEach((a) => a.cancel());
    glide = null;
    if (gone) return;
    // React har lige taget arket af siden. Vi lægger det tilbage et kort øjeblik, så det kan glide ud.
    queueMicrotask(() => {
      if (sheet.isConnected || !home) return;
      // Glider hele siden væk samtidig, er én bevægelse nok.
      if (/\bpm-skift-/.test(document.documentElement.className)) return;
      const nodes = [backdrop, sheet].filter(Boolean);
      nodes.forEach((el) => {
        ['role', 'aria-modal', 'aria-label', 'data-tour'].forEach((name) => el.removeAttribute(name));
        el.setAttribute('aria-hidden', 'true');
      });
      sheet.inert = true;
      (home.isConnected ? home : document.body).append(...nodes);
      scrolled.forEach((top, el) => { el.scrollTop = top; });
      place(at);
      const remove = () => nodes.forEach((el) => el.remove());
      slideOut(0, remove);
      window.setTimeout(remove, 600);
    });
  };
}
