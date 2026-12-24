import React from 'react'
import ReactDOM from 'react-dom/client'
import './index.css'
import './styles/variables.css'
import './responsive.css'
import './styles/app-v4.css'
import { AuthProvider } from './lib/AuthContext'
import { initSentry } from './lib/sentry'
import { ErrorBoundary } from './ErrorBoundary'
import { AppRouter } from './components/AppRouter'
import { DocumentHead } from './components/DocumentHead'
import { ScrollToTop } from './components/ScrollToTop'
import PadelMakker from './padelmakker-platform'
import { captureVisitSource } from './lib/visitSource.js'
import { reloadOnceForStaleChunk } from './lib/staleChunkReload.js'
import { isOnlyPreloadingQuietly } from './lib/quietPreload.js'
import { startWebAnalytics } from './lib/webAnalytics.js'
import { startIosAppViewport } from './lib/iosAppViewport.js'
import { isInStandalone } from './lib/iosInstallPrompt.js'
import { backStack, seedBackStack } from './lib/backStack.js'
import { startAutoUpdate } from './lib/autoUpdate.js'
import { carryScroll, pickUpScroll } from './lib/scrollMemory.js'

initSentry()

// ?kilde=... fra et link i en mail eller en delt kamp: husk det, og fjern det
// fra adressen.
try {
  captureVisitSource(window.location, window.localStorage, window.history)
} catch {
  /* lageret kan være blokeret */
}

startWebAnalytics()

// En ny version er lagt ud, mens appen var åben: hent den nye version i stedet
// for at vise "Noget gik galt" (Vite sender vite:preloadError, når en kodefil mangler).
window.addEventListener('vite:preloadError', (event) => {
  // En side, der kun blev hentet på forhånd, må ikke få appen til at genindlæse sig selv.
  if (isOnlyPreloadingQuietly()) return
  let storage = null
  try {
    storage = window.sessionStorage
  } catch {
    /* lageret kan være blokeret */
  }
  if (reloadOnceForStaleChunk(event?.payload ?? 'Failed to fetch dynamically imported module', { storage, reload: () => window.location.reload() })) {
    event.preventDefault()
  }
})

// iPhone fra hjemmeskærmen: ingen tom stribe under bundmenuen og chatten.
try {
  startIosAppViewport()
} catch {
  /* appen virker uden */
}

// Appen er åbnet direkte på en underside (en notifikation): læg listen og Hjem bag den, så
// telefonens tilbage ikke lukker appen.
try {
  if (isInStandalone()) seedBackStack(window)
} catch {
  /* så lukker tilbage bare appen som før */
}

// Vender man tilbage til appen, og er der lagt noget nyt ud, starter den selv på den nye udgave.
pickUpScroll(window)
try {
  startAutoUpdate({
    win: window,
    isClear: () => backStack().isClear(),
    beforeReload: () => carryScroll(window),
  })
} catch {
  /* så hentes den nye udgave, næste gang appen lukkes og åbnes */
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ErrorBoundary>
      <AppRouter>
        <ScrollToTop />
        <DocumentHead />
        <AuthProvider>
          <PadelMakker />
        </AuthProvider>
      </AppRouter>
    </ErrorBoundary>
  </React.StrictMode>
)
