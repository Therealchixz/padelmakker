if ('serviceWorker' in navigator) {
  // Bytter service worker ikke siden ud: den henter altid selv de nyeste filer, når den starter, og
  // en åben app opdaterer sig, når man vender tilbage (src/lib/autoUpdate.js). Før startede siden
  // forfra her, også mens man var ved at skrive.
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').then((reg) => {
      // Tjek aktivt efter en nyere service worker ved hver app-start.
      reg.update?.().catch(() => {});
    }).catch(() => {});
  });
}
