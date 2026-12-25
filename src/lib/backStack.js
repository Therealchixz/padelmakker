/**
 * Styrer, hvad "tilbage" gør, ét sted for hele appen: telefonens tilbage-knap, et træk med
 * fingeren, browserens pil og sidens egen tilbage-pil.
 *
 * Et åbent vindue, ark eller trin er et "lag". For hvert lag ligger der ét skridt i
 * historikken (samme adresse, mærket `pmOverlay: 1, 2 …`). Går man tilbage, lukker det
 * øverste lag i stedet for siden under det. Lukkes laget med en knap, fjernes skridtet igen.
 *
 * Før passede hvert vindue sig selv, og kun to af dem gjorde det. Med ét fælles regnskab kan
 * et vindue afløse et andet, eller to lukke på én gang, uden at "tilbage" skal trykkes ekstra.
 *
 * Vi arbejder direkte på window.history, fordi routeren kan opdatere sin adresse en
 * gengivelse senere end vinduet lukker.
 */

/** Bagerst først: "er du sikker?" for en formular, så sider og trin, så vinduer og ark. */
const ORDER = { guard: 0, page: 1, window: 2 };

/** Så længe får et lag til at lukke (eller blive), før skridtene gøres op igen. */
const AFTER_BACK_MS = 120;
/** Kommer der intet svar fra browseren på et hop, venter vi ikke længere end dette. */
const GIVE_UP_MS = 800;
/** Så længe venter en side på, at dens vinduer er lukket, før den går videre alligevel. */
const WAIT_FOR_WINDOWS_MS = 400;

export function createBackStack(win) {
  /** @type {{ kind: string, close?: () => void, leaveTo?: (go: () => void) => void }[]} */
  const layers = [];
  /** Hvilken side der ligger på hvert skridt (routerens `idx`). */
  const trail = new Map();
  /** @type {{ fn: () => void, until: number }[]} */
  let settled = [];
  let timer = 0;
  let moving = false;
  let movingTimer = 0;
  /** Hvor vi stod sidst: på hvilken side, og hvor mange lag der lå ovenpå. */
  let lastDepth = 0;
  let lastIndex = 0;

  const state = () => win.history.state || {};
  const depth = () => Number(state().pmOverlay) || 0;
  const index = () => (typeof state().idx === 'number' ? state().idx : 0);
  const remember = () => {
    lastDepth = depth();
    lastIndex = index();
  };

  /**
   * Routeren har overskrevet et lags skridt (`replace`), så mærket er væk. Er laget stadig åbent,
   * rettede siden bare sin egen adresse, og skridtet får mærket igen. Er det lukket, førte vinduet
   * videre til en ny side, og så skal skridtet tælle som en side for sig, oven på den gamle.
   */
  const noticeReplace = () => {
    if (lastDepth === 0 || depth() > 0 || index() !== lastIndex) return;
    const mark = layers.length > 0 ? { pmOverlay: lastDepth } : { idx: lastIndex + 1 };
    win.history.replaceState({ ...state(), ...mark }, '', win.location.href);
    remember();
  };

  const schedule = (ms = 0) => {
    win.clearTimeout(timer);
    timer = win.setTimeout(sync, ms);
  };

  /** Et hop i historikken er på vej: vent med alt andet, til vi er landet. */
  const startMoving = () => {
    moving = true;
    win.clearTimeout(movingTimer);
    movingTimer = win.setTimeout(() => {
      moving = false;
      schedule();
    }, GIVE_UP_MS);
  };

  function sync() {
    if (moving) return;
    noticeReplace();
    const have = depth();
    const want = layers.length;
    if (want > have) {
      for (let d = have + 1; d <= want; d += 1) {
        win.history.pushState({ ...state(), pmOverlay: d }, '', win.location.href);
      }
    } else if (want < have) {
      startMoving();
      win.history.go(want - have);
      return;
    }
    remember();
    const now = Date.now();
    const ready = settled.filter((w) => want === 0 || now >= w.until);
    settled = settled.filter((w) => !ready.includes(w));
    if (settled.length > 0) schedule(50);
    ready.forEach((w) => w.fn());
  }

  const onPop = () => {
    const have = depth();
    // Et lag, der åbner i samme øjeblik, har måske ikke fået sit skridt endnu. Så lukkes der lige så
    // mange lag, som der er gået skridt tilbage, regnet fra det øverste. Før røg man to trin tilbage.
    const samePage = index() === lastIndex;
    const hadStep = samePage ? Math.min(layers.length, lastDepth) : layers.length;
    remember();
    if (moving) {
      moving = false;
      win.clearTimeout(movingTimer);
      schedule();
      return;
    }
    // Brugeren gik tilbage: luk de lag, hvis skridt er væk. Siger et lag nej (fx fordi det er ved
    // at gemme), er det her stadig bagefter og får sit skridt igen.
    const back = Math.max(0, hadStep - have);
    layers.slice(layers.length - back).reverse().forEach((layer) => layer.close?.());
    schedule(AFTER_BACK_MS);
  };
  win.addEventListener('popstate', onPop);

  return {
    /** Et vindue, ark eller trin er åbnet. Giver funktionen, der melder det lukket igen. */
    add(layer) {
      const at = layers.findIndex((l) => ORDER[l.kind] > ORDER[layer.kind]);
      layers.splice(at === -1 ? layers.length : at, 0, layer);
      schedule();
      // Skridtet skal ligge der, før det nye kan ses. Ellers går et hurtigt "tilbage" for langt. Vi
      // venter kun, til de vinduer, der åbner og lukker sammen, har meldt sig.
      queueMicrotask(() => {
        if (layers.length > depth()) sync();
      });
      return () => {
        const i = layers.indexOf(layer);
        if (i === -1) return;
        layers.splice(i, 1);
        schedule();
      };
    },
    /** Lukker det øverste lag. Falsk, hvis intet er åbent. */
    closeTop() {
      const top = layers[layers.length - 1];
      if (!top) return false;
      top.close?.();
      return true;
    },
    /**
     * Menuen vil skifte side. Er der en formular med noget, der ikke er gemt, spørger den først og
     * kører selv `go`, hvis man siger ja. Falsk, hvis der ikke er noget at spørge om.
     */
    askBeforeLeaving(go) {
      const guard = layers.find((l) => l.kind === 'guard' && l.leaveTo);
      if (!guard) return false;
      guard.leaveTo(go);
      return true;
    },
    /** Intet vindue, ark, trin eller udfyldt formular er åbent. */
    isClear: () => layers.length === 0 && depth() === 0 && !moving,
    hasWindow: () => layers.some((l) => l.kind === 'window'),
    isOnLayerEntry: () => depth() > 0,
    isMoving: () => moving,
    /** Kører `fn`, når alle lag er lukket, og deres skridt er ude af historikken. */
    whenSettled(fn) {
      settled.push({ fn, until: Date.now() + WAIT_FOR_WINDOWS_MS });
      schedule();
    },
    /** Hele formularen forlades: dens trin og "er du sikker?" gælder ikke længere. */
    dropPages() {
      for (let i = layers.length - 1; i >= 0; i -= 1) {
        if (layers[i].kind !== 'window') layers.splice(i, 1);
      }
      schedule();
    },
    /**
     * Hvor mange skridt tilbage der er til den forrige side. 0, hvis der ingen er i appen.
     * `outside: true` på de offentlige sider: dér må den forrige side også være en af dem (FAQ → ELO).
     */
    stepsToPreviousPage({ outside = false } = {}) {
      const idx = index();
      if (idx <= 0) return 0;
      const before = trail.get(idx - 1);
      // Login og oprettelse ligger uden for appen: dem går pilen ikke tilbage til.
      if (!outside && before != null && !before.startsWith('/dashboard')) return 0;
      return 1 + depth();
    },
    /** Er man kommet hertil inde fra appen, fx fra Profil til FAQ? */
    cameFromApp: () => [...trail].some(([i, path]) => i < index() && path.startsWith('/dashboard')),
    previousPath: () => trail.get(index() - 1) ?? null,
    startMoving,
    /** Kaldes, når routeren har skiftet side. */
    noteLocation(pathname, navigationType) {
      if (!moving) noticeReplace();
      const idx = index();
      trail.set(idx, pathname);
      if (navigationType === 'PUSH') {
        [...trail.keys()].forEach((i) => { if (i > idx) trail.delete(i); });
      }
    },
    destroy() {
      win.clearTimeout(timer);
      win.clearTimeout(movingTimer);
      win.removeEventListener('popstate', onPop);
    },
  };
}

let shared = null;

/** Den ene, hele appen deler. */
export function backStack() {
  if (!shared) shared = createBackStack(window);
  return shared;
}

/** Undersider og den side, man forventer at lande på, når man går tilbage fra dem. */
export function parentPath(pathname) {
  const path = String(pathname || '').replace(/\/+$/, '');
  if (!path.startsWith('/dashboard/') || path === '/dashboard/hjem') return null;
  const team = /^(\/dashboard\/kampe\/liga\/[^/]+)\/.+/.exec(path);
  if (team) return team[1];
  if (/^\/dashboard\/kampe\/.+/.test(path) || path === '/dashboard/baner') return '/dashboard/kampe';
  if (/^\/dashboard\/(ranking|profil|admin)$/.test(path)) return '/dashboard/mere';
  if (path.startsWith('/dashboard/notifikationer/')) return '/dashboard/notifikationer';
  return '/dashboard/hjem';
}

/**
 * Åbnes appen direkte på en underside (en notifikation eller et link), er der ingen side bag
 * den, så telefonens tilbage lukkede appen. Her lægges de sider ind bagved, som man ville være
 * kommet igennem, hvis man selv havde trykket sig frem. Køres, før routeren starter.
 */
export function seedBackStack(win) {
  const { history, location } = win;
  if (history.length !== 1 || history.state?.idx != null) return false;
  const parents = [];
  for (let p = parentPath(location.pathname); p; p = parentPath(p)) parents.unshift(p);
  if (parents.length === 0) return false;
  const here = `${location.pathname}${location.search}${location.hash}`;
  [...parents, here].forEach((url, idx) => {
    const entry = { usr: null, key: `start${idx}`, idx };
    if (idx === 0) history.replaceState(entry, '', url);
    else history.pushState(entry, '', url);
  });
  return true;
}
