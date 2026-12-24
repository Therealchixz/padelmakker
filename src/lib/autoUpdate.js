/**
 * Appen henter selv den nyeste udgave, når man vender tilbage til den (ejeren 24. dec. 2026:
 * "Kan man det uden det bliver for meget?").
 *
 * Før kørte en åben app videre på den gamle udgave, til man lukkede den helt. Nu spørger den stille
 * serveren, når den har ligget i baggrunden lidt, og starter forfra, hvis der er noget nyt. Ingen
 * besked og ingen knap. Den gør det kun, når intet kan gå tabt: intet åbent vindue, ingen formular i
 * gang, intet skrevet, og kun hvis man ikke allerede er begyndt at bruge appen. Ellers prøver den
 * næste gang, man vender tilbage.
 *
 * Ren logik uden supabase, så den kan testes fra node.
 */

/** Så længe skal appen have ligget i baggrunden, før den spørger. */
export const AWAY_MS = 30_000;
/** Kommer svaret senere end dette, er man i gang med at læse, og så får siden lov at blive. */
export const ANSWER_MS = 3_000;
/**
 * Et tryk på en notifikation kan være ved at åbne en kamp. Den får lige tid til det, så appen ikke
 * starter forfra på den gamle side i stedet.
 */
export const PAUSE_MS = 500;
const TRIED_KEY = 'pm_opdateret_til';

/** Login, oprettelse og afmelding: her er man midt i noget, også når felterne er tomme. */
const BUSY_PATHS = /^\/(login|opret|profil|afmeld)(\/|$)/;
const NO_TEXT_TYPES = new Set(['hidden', 'checkbox', 'radio', 'button', 'submit', 'range', 'file']);

/** De kodefiler, siden starter med. Navnene skifter, hver gang der lægges noget nyt ud. */
export function versionOf(html) {
  const files = String(html || '').match(/\/assets\/[\w.-]+\.(?:js|css)/g) || [];
  return [...new Set(files)].sort().join(' ');
}

/** Er der skrevet noget, eller står markøren i et felt? */
export function isWriting(doc) {
  const active = doc.activeElement;
  if (active && /^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName)) return true;
  return [...doc.querySelectorAll('input, textarea')].some(
    (field) => !NO_TEXT_TYPES.has(field.type) && String(field.value || '').trim() !== '',
  );
}

/**
 * @param {{
 *   win: Window & typeof globalThis,
 *   isClear: () => boolean,
 *   beforeReload?: () => void,
 *   now?: () => number,
 * }} args
 *   isClear: intet vindue, ark eller trin er åbent (backStack).
 */
export function startAutoUpdate({ win, isClear, beforeReload = undefined, now = Date.now }) {
  const doc = win.document;
  // Læses ved opstart, før andre sider har lagt deres egne filer ind i siden.
  const running = versionOf(doc.documentElement.outerHTML);
  if (!running) return undefined; // udvikling: ingen byggede filer at sammenligne med

  let hiddenAt = doc.visibilityState === 'hidden' ? now() : 0;
  let pickingFile = false;
  let leaving = false;
  let touched = false;
  let visit = 0;

  const canReload = () => !leaving
    && !touched
    && doc.visibilityState === 'visible'
    && !BUSY_PATHS.test(win.location.pathname)
    && isClear()
    && !doc.querySelector('[role="dialog"], [aria-modal="true"]')
    && !isWriting(doc);

  const check = async () => {
    const mine = visit;
    const since = now();
    let latest = '';
    try {
      const res = await win.fetch('/', { cache: 'no-store', credentials: 'omit' });
      if (res.ok) latest = versionOf(await res.text());
    } catch {
      return; // intet net: den gamle udgave virker stadig
    }
    if (!latest || latest === running || now() - since > ANSWER_MS) return;
    await new Promise((resolve) => { win.setTimeout(resolve, PAUSE_MS); });
    if (mine !== visit || !canReload()) return;
    try {
      // Kun ét forsøg pr. ny udgave, så appen aldrig kan starte forfra igen og igen.
      if (win.sessionStorage.getItem(TRIED_KEY) === latest) return;
      win.sessionStorage.setItem(TRIED_KEY, latest);
    } catch {
      return;
    }
    beforeReload?.();
    win.location.reload();
  };

  const onVisibility = () => {
    visit += 1;
    if (doc.visibilityState === 'hidden') {
      hiddenAt = now();
      return;
    }
    const away = hiddenAt ? now() - hiddenAt : 0;
    hiddenAt = 0;
    touched = false;
    // Telefonens kamera eller billeder var fremme: billedet er på vej ind i appen.
    const wasPicking = pickingFile;
    pickingFile = false;
    if (away >= AWAY_MS && !wasPicking) void check();
  };
  const onTouch = () => { touched = true; };
  const onClick = (e) => {
    if (e.target?.type === 'file') pickingFile = true;
  };
  // Et tryk på en notifikation skifter selv side (public/sw.js) og må ikke blive afbrudt.
  const onMessage = (e) => {
    if (e.data?.type === 'pm-skifter-side') leaving = true;
  };

  doc.addEventListener('visibilitychange', onVisibility);
  doc.addEventListener('click', onClick, true);
  const touches = ['pointerdown', 'touchstart', 'wheel', 'keydown'];
  touches.forEach((name) => win.addEventListener(name, onTouch, { capture: true, passive: true }));
  win.navigator.serviceWorker?.addEventListener?.('message', onMessage);

  return () => {
    doc.removeEventListener('visibilitychange', onVisibility);
    doc.removeEventListener('click', onClick, true);
    touches.forEach((name) => win.removeEventListener(name, onTouch, { capture: true }));
    win.navigator.serviceWorker?.removeEventListener?.('message', onMessage);
  };
}
