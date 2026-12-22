/**
 * Besøgstal (Vercel Web Analytics): hvor mange besøger hvilke sider, uden cookies og
 * uden at følge den enkelte. Slået til af ejeren 22. dec. 2026.
 *
 * Kun sidens navn sendes: id'er (en kamp, en spiller) og alt efter "?" og "#" skæres
 * væk, så afmeldingslinks, login-koder og kampe aldrig havner i statistikken.
 */
const HOSTS = new Set(['www.padelmakker.dk', 'padelmakker.dk']);
const ID_PART = /^(?:[0-9a-f]{8}-[0-9a-f-]{27,}|\d{4,}|[0-9a-f]{16,})$/i;

export function anonymousUrl(raw) {
  const url = new URL(raw);
  const path = url.pathname.split('/').map((part) => (ID_PART.test(part) ? '[id]' : part)).join('/');
  return `${url.origin}${path}`;
}

export function beforeSendVisit(event) {
  try {
    return { ...event, url: anonymousUrl(event.url) };
  } catch {
    return null;
  }
}

export function startWebAnalytics(win = window) {
  if (!HOSTS.has(win.location.hostname)) return;
  win.va = win.va || function va(...args) {
    (win.vaq = win.vaq || []).push(args);
  };
  win.va('beforeSend', beforeSendVisit);
  const script = win.document.createElement('script');
  script.defer = true;
  script.src = '/_vercel/insights/script.js';
  win.document.head.appendChild(script);
}
