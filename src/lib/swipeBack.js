/**
 * Træk fingeren mod højre for at gå tilbage, som i iPhones egne apps (fra iOS 26 virker det
 * fra hele skærmen, ikke kun kanten). Her er selve reglerne; lytteren står i useSwipeBack.js.
 */

/** De yderste pixels hører til telefonens egen tilbage-bevægelse. Ellers gik man to sider tilbage. */
export const SWIPE_EDGE_PX = 32;
/** Så langt skal cirklen trækkes frem, før slippet tæller. */
export const SWIPE_TRIGGER_PX = 76;
/** Et hurtigt svirp må være kortere. */
const FLICK_MIN_PX = 44;
const FLICK_SPEED = 0.5; // px pr. ms
/** Fingeren skal flytte sig så meget, før vi afgør, om det er et træk eller almindelig rulning. */
const DECIDE_PX = 10;
/** Trækket skal være tydeligt vandret. */
const SLOPE = 1.6;

/** @returns {'wait' | 'swipe' | 'no'} */
export function swipeIntent(dx, dy) {
  if (Math.abs(dx) < DECIDE_PX && Math.abs(dy) < DECIDE_PX) return 'wait';
  return dx > 0 && dx > Math.abs(dy) * SLOPE ? 'swipe' : 'no';
}

/** Skal slippet føre tilbage? `speed` er farten til sidst, så man kan fortryde ved at trække retur. */
export function swipeGoesBack({ dx, speed, trigger = SWIPE_TRIGGER_PX }) {
  if (speed < -0.15) return false;
  return dx >= trigger || (dx >= FLICK_MIN_PX && speed >= FLICK_SPEED);
}

/** Felter, kort og grafer, hvor et vandret træk allerede betyder noget andet. */
const TAKEN = 'input, textarea, select, [contenteditable="true"], [data-no-swipe-back], .leaflet-grab, .leaflet-touch-drag';

function scrollsSideways(el) {
  if (el.scrollWidth <= el.clientWidth + 1) return false;
  const { overflowX } = window.getComputedStyle(el);
  return overflowX === 'auto' || overflowX === 'scroll';
}

/** Kan et træk, der starter her, bruges til at gå tilbage? */
export function canSwipeFrom(target, layer) {
  if (!(target instanceof Element) || target.closest(TAKEN)) return false;
  for (let el = target; el && el !== layer && el !== document.body; el = el.parentElement) {
    if (scrollsSideways(el)) return false;
  }
  return true;
}
