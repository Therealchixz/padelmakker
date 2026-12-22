if ('serviceWorker' in navigator) {
  // Når en ny service worker overtager (efter et deploy), genindlæs siden
  // én gang så de friske bundles hentes. Guarden forhindrer reload-loop.
  // Ved det allerførste besøg er der ingen gammel version at skifte ud. Før
  // genindlæste siden sig selv midt i det hele for alle nye besøgende
  // (22. dec. 2026), og det, de var ved at skrive, forsvandt.
  const hadController = Boolean(navigator.serviceWorker.controller);
  let refreshing = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || refreshing) return;
    refreshing = true;
    window.location.reload();
  });

  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').then((reg) => {
      // Tjek aktivt efter en nyere service worker ved hver app-start.
      reg.update?.().catch(() => {});
    }).catch(() => {});
  });
}
