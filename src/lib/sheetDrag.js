/**
 * Et ark fra bunden, der føles som i telefonens egne apps (ejeren 24. dec. 2026): det glider op,
 * følger fingeren og lukker, når man trækker det ned. Her er selve reglerne; useSheet.js bruger dem.
 */

/** Et langsomt træk lukker, når arket er halvt nede, og på høje ark efter så mange pixels. */
const CLOSE_PART = 0.5;
const CLOSE_MAX_PX = 250;
/** Et hurtigt svirp må være kortere, men ikke så kort, at arket lukker ved et uheld. */
const FLICK_PART = 0.15;
const FLICK_SPEED = 0.4; // px pr. ms
/** Fingeren skal flytte sig så meget, før det er et træk og ikke et tryk. */
const DECIDE_PX = 10;
/** Øverst på arket er der kun arket at trække i. */
const DECIDE_TOP_PX = 4;

const FRAME_MS = 1000 / 60;
const MAX_FRAMES = 90;

export const dragStartsAt = (fromTop) => (fromTop ? DECIDE_TOP_PX : DECIDE_PX);

/**
 * @param {number} dx
 * @param {number} dy
 * @param {boolean} fromTop trækket begyndte i toppen af arket (stregen og overskriften)
 * @returns {'wait' | 'drag' | 'no'}
 */
export function sheetIntent(dx, dy, fromTop = false) {
  const far = Math.max(Math.abs(dx), Math.abs(dy));
  if (far < dragStartsAt(fromTop)) return 'wait';
  return Math.abs(dy) > Math.abs(dx) ? 'drag' : 'no';
}

/** Skal slippet lukke arket? `speed` er farten til sidst, så man kan fortryde ved at trække op igen. */
export function sheetCloses({ dy, height, speed }) {
  if (dy <= 0 || speed < -0.1) return false;
  if (dy >= Math.min(height * CLOSE_PART, CLOSE_MAX_PX)) return true;
  return speed > FLICK_SPEED && dy >= height * FLICK_PART;
}

/** Modstand, når der ikke er mere at trække i: jo længere, jo tungere. */
export function rubberBand(px, size) {
  return (px * size * 0.55) / (size + 0.55 * Math.abs(px));
}

/**
 * En fjeder uden hop, der begynder med fingerens fart, så man ikke ser, hvor fingeren slap.
 * Giver arkets plads for hvert billede på skærmen.
 *
 * @param {number} from
 * @param {number} to
 * @param {{ speed?: number, response?: number, near?: number }} [options] speed: px pr. ms.
 *   response: hvor hurtig fjederen er (ms). near: så tæt på målet er den fremme.
 */
export function springPath(from, to, { speed = 0, response = 350, near = 0.5 } = {}) {
  const pull = (2 * Math.PI) / response;
  const start = from - to;
  const path = [from];
  for (let i = 1; i < MAX_FRAMES; i += 1) {
    const t = i * FRAME_MS;
    const left = (start + (speed + pull * start) * t) * Math.exp(-pull * t);
    if (Math.abs(left) <= near && t > response / 4) break;
    path.push(to + left);
  }
  path.push(to);
  return path;
}

export const pathDuration = (path) => (path.length - 1) * FRAME_MS;

/** Kan noget mellem fingeren og arket selv rulle den vej, er det en almindelig rulning. */
export function scrollsInside(target, sheet, dy) {
  for (let el = target; el; el = el.parentElement) {
    if (el.scrollHeight > el.clientHeight + 1) {
      const { overflowY } = window.getComputedStyle(el);
      if (overflowY === 'auto' || overflowY === 'scroll') {
        const room = dy > 0 ? el.scrollTop : el.scrollHeight - el.clientHeight - el.scrollTop;
        if (room > 1) return true;
      }
    }
    if (el === sheet) return false;
  }
  return false;
}
