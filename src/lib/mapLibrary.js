/**
 * Kortmotoren (MapLibre) hentes først, når et kort skal vises: den fylder mere end resten af siden.
 */
let loading = null;

/*
 * `?url` og ikke `?worker&url`, som MapLibre foreslår: når Vite pakker filen om, går den i stykker
 * ("e is not defined"), og kortet bliver tomt. Filen er færdig, som den er.
 */

export function loadMapLibrary() {
  loading ||= Promise.all([
    import('maplibre-gl'),
    import('maplibre-gl/dist/maplibre-gl-worker.mjs?url'),
    import('maplibre-gl/dist/maplibre-gl.css'),
  ]).then(([ml, worker]) => {
    ml.setWorkerUrl(worker.default);
    return ml;
  }).catch((error) => {
    loading = null;
    throw error;
  });
  return loading;
}

/** Henter kortmotoren på forhånd og holder den klar, så kortet er der med det samme. */
export async function warmMap() {
  (await loadMapLibrary()).prewarm();
}

const SLIDE_MAX_MS = 700;

/** At tegne et kort er tungt. Glider siden ind, venter kortet, så bevægelsen ikke hakker. */
export function afterPageSlide() {
  const root = document.documentElement;
  const sliding = () => /\bpm-skift-/.test(root.className);
  if (!sliding()) return Promise.resolve();
  return new Promise((resolve) => {
    let timer = 0;
    const watch = new MutationObserver(() => { if (!sliding()) done(); });
    const done = () => {
      watch.disconnect();
      window.clearTimeout(timer);
      resolve(undefined);
    };
    timer = window.setTimeout(done, SLIDE_MAX_MS);
    watch.observe(root, { attributes: true, attributeFilter: ['class'] });
  });
}

export const currentTheme = () => (document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light');
