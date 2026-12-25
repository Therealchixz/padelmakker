import { parentPath } from './backStack.js';
import { isKampeDetailRoute } from './kampeDetailRoutes.js';

/**
 * Bevægelsen mellem to sider på telefonen (ejeren 23. dec. 2026): en side med tilbage-pil glider
 * ind fra højre, og ud mod højre igen, når man går tilbage. Så passer den med trækket mod højre.
 * Fanerne i bundmenuen skifter med det samme: dem bruger man hele tiden.
 *
 * Browseren tager et billede af den gamle og den nye side og flytter dem (View Transitions), så
 * siderne selv ikke ved noget om det. Kan browseren ikke det, skifter siden bare som før.
 */

/** Kun telefonbredde: på en computer ville en hel skærm, der glider, være for meget. */
const PHONE = '(max-width: 768px)';
const LESS_MOTION = '(prefers-reduced-motion: reduce)';
/** Så længe er appens eget "gå tilbage" om at lande. */
const OWN_BACK_MS = 1000;
/** Når browseren ikke at tage billederne inden da, skifter siden uden bevægelse. */
const GIVE_UP_MS = 500;

/** Det seneste sideskift, der gled. */
let lastSlide = Promise.resolve(true);

/**
 * Når siden er gledet på plads. Et vindue, der åbner af sig selv på den nye side, venter på det:
 * kommer det op, mens siden glider, ser man to bevægelser oven i hinanden (ejeren 25. dec. 2026).
 *
 * @returns {Promise<boolean>} false: man er allerede på vej videre (fx tilbage), så åbn ingenting
 */
export const afterSlide = () => lastSlide;

const CLASSES = ['pm-skift-ind', 'pm-skift-ud', 'pm-skift-menu'];

/** Opret-formularen, "Kampe i gang" og "Rediger profil" deler adresse med en anden side. */
function innerScreen({ search, state }) {
  if (state?.skaerm) return state.skaerm;
  if (state?.edit) return 'rediger';
  // Et link til formularen (?create=1) når lige at være listen, før det bliver formularen.
  return new URLSearchParams(search || '').get('create') === '1' ? 'opret' : '';
}

/** Hvor mange tilbage-pile man er inde: 0 er en af bundmenuens sider. Ukendt uden for appen: -1. */
export function pageDepth(location) {
  const path = String(location.pathname || '').replace(/\/+$/, '');
  if (path !== '/dashboard' && !path.startsWith('/dashboard/')) return -1;
  let depth = innerScreen(location) ? 1 : 0;
  for (let p = path; p && !/^\/dashboard(\/(hjem|kampe|makkere|mere))?$/.test(p); p = parentPath(p)) depth += 1;
  return depth;
}

const sameScreen = (a, b) => {
  const [x, y] = [innerScreen(a), innerScreen(b)];
  // "opret" (linket) og "opret-padel" (formularen) er den samme skærm.
  return a.pathname === b.pathname && (x === y || (x.startsWith('opret') && y.startsWith('opret')));
};

/**
 * Hvilken vej skal siden glide? `ind`: man går ind på en underside. `ud`: man går tilbage fra den.
 * Tom: skift med det samme.
 *
 * @param {{ pathname: string, search?: string, state?: any }} from
 * @param {{ pathname: string, search?: string, state?: any }} to
 * @param {{ action: string, delta?: number | null }} how routerens PUSH, REPLACE eller POP
 * @returns {'ind' | 'ud' | ''}
 */
export function slideDirection(from, to, { action, delta = null }) {
  const [was, now] = [pageDepth(from), pageDepth(to)];
  if (was < 0 || now < 0 || sameScreen(from, to)) return '';
  if (action === 'POP') {
    if (delta != null && delta > 0) return now > 0 ? 'ind' : '';
    return was > 0 ? 'ud' : '';
  }
  // Tilbage-pilen på en side, der er åbnet fra et link: den erstatter siden med listen.
  if (action === 'REPLACE' && now < was) return to.state?.keepScroll ? 'ud' : '';
  return now > 0 ? 'ind' : '';
}

/** På en kamp, i en opret-formular og i en samtale er bundmenuen væk. */
const hasBottomMenu = (location) => !isKampeDetailRoute(location.pathname)
  && !innerScreen(location).startsWith('opret')
  && !location.state?.pmThread && !/[?&](med|hold)=/.test(location.search || '');

/** Findes bundmenuen begge steder, bliver den stående, mens siden glider. */
export const keepsBottomMenu = (from, to) => hasBottomMenu(from) && hasBottomMenu(to);

/**
 * @param {Window} win
 * @param {{ ios?: boolean }} [options]
 */
export function createPageSlide(win, { ios = false } = {}) {
  const doc = win.document;
  let phoneMoved = false;
  let ownBackAt = 0;
  let running = null;

  const onPop = (e) => { phoneMoved = e.hasUAVisualTransition === true; };

  const matches = (query) => Boolean(win.matchMedia?.(query).matches);

  const clear = () => doc.documentElement.classList.remove(...CLASSES);

  return {
    /**
     * Trækker man fra kanten på en iPhone, har telefonen selv vist bevægelsen. Uden dette ser man
     * den to gange. Lytter før routeren (`capture`). Giver en oprydning tilbage.
     */
    listen() {
      win.addEventListener('popstate', onPop, true);
      return () => win.removeEventListener('popstate', onPop, true);
    },

    /** Appen går selv tilbage (pilen eller et træk midt på skærmen). */
    noteOwnBack() { ownBackAt = Date.now(); },

    direction(from, to, how) {
      const way = slideDirection(from, to, how);
      const byPhone = phoneMoved;
      phoneMoved = false;
      if (!way) return '';
      const own = Date.now() - ownBackAt < OWN_BACK_MS;
      ownBackAt = 0;
      // En iPhone har ingen tilbage-knap: er det ikke appen selv, var det et træk fra kanten.
      if (how.action === 'POP' && (byPhone || (ios && !own))) return '';
      if (typeof doc.startViewTransition !== 'function' || doc.visibilityState === 'hidden') return '';
      return matches(PHONE) && !matches(LESS_MOTION) ? way : '';
    },

    /** Kører `show`, der viser den nye side, og lader den glide. */
    run(way, show, { menu = false } = {}) {
      this.stop();
      const root = doc.documentElement;
      root.classList.add(`pm-skift-${way}`);
      if (menu) root.classList.add('pm-skift-menu');
      let shown = false;
      const showOnce = () => {
        if (shown) return;
        shown = true;
        // Pilen fra trækket hører til den gamle side.
        doc.querySelectorAll('.pm-swipe-back').forEach((el) => el.remove());
        show();
      };
      const slide = doc.startViewTransition(showOnce);
      running = slide;
      const giveUp = win.setTimeout(() => {
        if (shown) return;
        slide.skipTransition();
        showOnce();
      }, GIVE_UP_MS);
      // Sprunget over (et nyt skift, eller appen er i baggrunden): siden er skiftet alligevel.
      slide.ready.catch(() => {});
      slide.updateCallbackDone.catch(() => {});
      const done = () => {
        win.clearTimeout(giveUp);
        if (running !== slide) return false;
        running = null;
        clear();
        return true;
      };
      lastSlide = slide.finished.then(done, done);
    },

    /** Et nyt sideskift er på vej: afslut det, der er i gang. */
    stop() {
      if (!running) return;
      const slide = running;
      running = null;
      clear();
      slide.skipTransition();
    },
  };
}
