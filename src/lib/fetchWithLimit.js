/**
 * Et kald til databasen, der aldrig får svar (dårligt net i hallen), skal ende i en fejl, så man kan
 * prøve igen. Ellers bliver knappen stående på "Gemmer…" for evigt.
 */
const MINUTE = 60000;

/** Billeder og de tunge funktioner må tage længere tid end et almindeligt kald. */
export function limitMsFor(url) {
  if (url.includes('/storage/v1/')) return 2 * MINUTE;
  if (url.includes('/functions/v1/')) return MINUTE;
  return MINUTE / 3;
}

/** @param {RequestInfo | URL} input @param {RequestInit} [init] @returns {Promise<Response>} */
export async function fetchWithLimit(input, init = {}) {
  const url = typeof input === 'object' && 'url' in input ? input.url : String(input);
  const outer = init.signal;
  const controller = new AbortController();
  const stop = () => controller.abort();
  if (outer?.aborted) stop();
  else outer?.addEventListener('abort', stop, { once: true });
  // Uret kører videre, efter at svaret er begyndt, så et svar, der stopper halvvejs, også slutter.
  let late = false;
  setTimeout(() => {
    late = true;
    stop();
  }, limitMsFor(url));
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } catch (error) {
    throw late ? new Error('timeout') : error;
  }
}
