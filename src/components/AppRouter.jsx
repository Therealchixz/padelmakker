import { startTransition, useLayoutEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import { Router, UNSAFE_createBrowserHistory as createBrowserHistory } from 'react-router-dom';
import { createPageSlide, keepsBottomMenu } from '../lib/pageSlide.js';
import { isIosDevice } from '../lib/iosInstallPrompt.js';
import '../styles/sideskift.css';

/**
 * Som BrowserRouter, men undersider glider ind og ud på telefonen (se pageSlide.js). Routerens egen
 * `viewTransition` virker kun med dens "data router", som appen ikke bruger.
 */
export function AppRouter({ children }) {
  const [{ history, navigator, slide }] = useState(() => {
    const base = createBrowserHistory({ window, v5Compat: true });
    const pageSlide = createPageSlide(window, { ios: isIosDevice() });
    return {
      history: base,
      slide: pageSlide,
      navigator: {
        createHref: base.createHref,
        encodeLocation: base.encodeLocation,
        push: base.push,
        replace: base.replace,
        go: (n) => {
          pageSlide.noteOwnBack();
          base.go(n);
        },
      },
    };
  });
  const [shown, setShown] = useState({ action: history.action, location: history.location });

  useLayoutEffect(() => {
    let latest = { action: history.action, location: history.location };
    const stopSlide = slide.listen();
    const stopHistory = history.listen(({ action, location, delta }) => {
      const from = latest.location;
      latest = { action, location };
      const way = slide.direction(from, location, { action, delta });
      // Altid den nyeste side: skifter man to gange hurtigt, må den første ikke komme bagefter.
      if (way) slide.run(way, () => flushSync(() => setShown(latest)), { menu: keepsBottomMenu(from, location) });
      else {
        if (from.pathname !== location.pathname) slide.stop();
        startTransition(() => setShown(latest));
      }
    });
    return () => {
      stopHistory();
      stopSlide();
    };
  }, [history, slide]);

  return (
    <Router location={shown.location} navigationType={shown.action} navigator={navigator}>
      {children}
    </Router>
  );
}
