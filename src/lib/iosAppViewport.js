/**
 * iPhone, når appen ligger på hjemmeskærmen: ingen tom stribe nederst.
 *
 * iOS har en fejl (WebKit 313800, 254868): er siden kortere end skærmen, eller har tastaturet
 * været fremme, bliver appens højde præcis én statuslinje for lille (59 punkter på en iPhone
 * 15/16). Bundmenuen og chattens skrivefelt svævede derfor over en tom stribe, og kun på korte
 * sider som Beskeder (ejeren 22. dec. 2026). Appen kan ikke selv tegne i striben. Derfor:
 *
 * 1. Siden er altid en anelse højere end skærmen, så iOS bruger hele skærmen.
 * 2. Er højden alligevel for lille, efter tastaturet er lukket, beder vi iOS måle igen.
 * 3. Hjælper det ikke, får bundmenuen samme farve som striben og mindre luft forneden
 *    (`pm-app-short` i responsive.css), så den ligner en menu, der går helt ned.
 *
 * Kun iPhone/iPad fra hjemmeskærmen. Alle andre er uberørte.
 */
const MIN_GAP = 20;
const MAX_GAP = 100; // mere end det er tastaturet, ikke fejlen
const MAX_FAILED_HEALS = 2;

/** Hvor mange punkter mangler der af skærmens højde? 0, når alt er, som det skal være. */
export function missingAppHeight({ screenWidth, screenHeight, innerWidth, innerHeight, topInset }) {
  // Uden en top-kant starter siden under statuslinjen, og så er den lave højde rigtig.
  if (!(topInset > 0)) return 0;
  // iOS bytter ikke om på screen.width/height, når telefonen vendes.
  if (Math.abs(innerWidth - screenWidth) > 1) return 0;
  const gap = Math.round(screenHeight - innerHeight);
  return gap >= MIN_GAP && gap <= MAX_GAP ? gap : 0;
}

export function isTextField(el) {
  if (!el) return false;
  const tag = String(el.tagName || '').toUpperCase();
  if (tag === 'TEXTAREA' || el.isContentEditable) return true;
  if (tag !== 'INPUT') return false;
  return !['button', 'submit', 'checkbox', 'radio', 'range', 'file', 'color', 'reset'].includes(el.type);
}

function readTopInset() {
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;top:0;visibility:hidden;pointer-events:none;padding-top:env(safe-area-inset-top,0px)';
  document.body.appendChild(probe);
  const inset = parseFloat(window.getComputedStyle(probe).paddingTop) || 0;
  probe.remove();
  return inset;
}

/** Tag siden ud og ind i samme øjeblik (intet når at blive tegnet), så iOS måler højden igen. */
function remeasure() {
  const app = document.getElementById('root');
  if (!app) return;
  const y = window.scrollY;
  const scrolled = [...app.querySelectorAll('*')]
    .filter((el) => el.scrollTop > 0 || el.scrollLeft > 0)
    .map((el) => [el, el.scrollTop, el.scrollLeft]);
  app.style.display = 'none';
  void app.offsetHeight;
  app.style.display = '';
  scrolled.forEach(([el, top, left]) => {
    el.scrollTop = top;
    el.scrollLeft = left;
  });
  window.scrollTo(0, y);
}

export function startIosAppViewport() {
  if (typeof window === 'undefined' || window.navigator?.standalone !== true) return;
  const root = document.documentElement;
  let failedHeals = 0;
  let healTimer = 0;

  const check = () => {
    const topInset = readTopInset();
    const portrait = Math.abs(window.innerWidth - window.screen.width) <= 1;
    root.style.setProperty('--pm-screen-h', `${window.screen.height}px`);
    root.classList.toggle('pm-ios-app', topInset > 0 && portrait);
    const gap = missingAppHeight({
      screenWidth: window.screen.width,
      screenHeight: window.screen.height,
      innerWidth: window.innerWidth,
      innerHeight: window.innerHeight,
      topInset,
    });
    root.classList.toggle('pm-app-short', gap > 0);
    if (!gap) failedHeals = 0;
    return gap;
  };

  const healSoon = () => {
    window.clearTimeout(healTimer);
    // Vent til tastaturet er væk, og til siden selv har haft chancen for at rette sig.
    healTimer = window.setTimeout(() => {
      if (isTextField(document.activeElement) || !check() || failedHeals >= MAX_FAILED_HEALS) return;
      failedHeals += 1;
      remeasure();
      window.setTimeout(check, 120);
    }, 320);
  };

  const onChange = () => {
    if (check()) healSoon();
  };

  check();
  window.addEventListener('resize', onChange);
  window.addEventListener('pageshow', onChange);
  document.addEventListener('focusout', healSoon);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') onChange();
  });
}
